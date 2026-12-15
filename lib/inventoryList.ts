import { Prisma } from "@prisma/client";
import { db } from "./db";
import { DEFAULT_LOW_STOCK, DEFAULT_LOW_STOCK_VIAL } from "./storeStock";
import { one, pageOf, str, type SP } from "./query";

export const inventoryTypes = ["all", "vial", "pen"] as const;
export const inventoryStatuses = ["all", "out", "low", "attention"] as const;

type Stats = { groups: number; skus: number; stores: number; onHand: number; reserved: number; value: number };
type Group = { key: string; name: string; strength: string; pen: boolean; skus: number; stores: number; onHand: number; reserved: number; rank: number };
type Row = { productId: string; storeId: string; storeName: string; name: string; strength: string; sku: string; pen: boolean; onHand: number; reserved: number; reorderLevel: number; rank: number };

export async function inventoryList(sp: SP, storeId?: string, noWarehouse?: boolean) {
  const type = one(sp, "type", inventoryTypes) ?? "all";
  const status = one(sp, "status", inventoryStatuses) ?? (str(sp, "stock") === "low" ? "attention" : "all");
  const group = str(sp, "group");
  const store = storeId ? undefined : str(sp, "store");
  const q = str(sp, "q")?.slice(0, 150);
  const listSize = 20;
  const { page: detailPage, take: detailSize, skip: detailSkip } = pageOf({ page: sp.detailPage }, 25);
  const like = q ? "%" + q.replace(/[!%_]/g, "!$&") + "%" : undefined;
  const where = storeId ? Prisma.sql`AND s."storeId" = ${storeId}` : store ? Prisma.sql`AND st.slug = ${store}` : noWarehouse ? Prisma.sql`AND NOT st."isWarehouse"` : Prisma.empty;
  const cte = Prisma.sql`
    WITH stock AS (
      SELECT s."productId", s."storeId", st.name AS "storeName", p.name, p.strength, p.sku,
        lower(btrim(p.name)) AS key, lower(p.name) ~ '(^|[[:space:]])(pen|kit)([[:space:]]|$)' AS pen,
        s."onHand", s.reserved, s."reorderLevel", p."basePriceCents",
        CASE WHEN s."onHand" <= s.reserved THEN 0
             WHEN s."onHand" - s.reserved <= COALESCE(NULLIF(s."reorderLevel", 0), CASE WHEN lower(btrim(p.name)) ~ '(^|[[:space:]])(pen|kit)([[:space:]]|$)' THEN ${DEFAULT_LOW_STOCK} ELSE ${DEFAULT_LOW_STOCK_VIAL} END) THEN 1
             ELSE 2 END AS rank
      FROM "StoreStock" s JOIN "Product" p ON p.id = s."productId" JOIN "Store" st ON st.id = s."storeId"
      WHERE st."inventoryMode" ${where}
        ${like ? Prisma.sql`AND (p.name ILIKE ${like} ESCAPE '!' OR p.strength ILIKE ${like} ESCAPE '!' OR p.sku ILIKE ${like} ESCAPE '!')` : Prisma.empty}
    ), filtered AS (
      SELECT * FROM stock WHERE (${type} = 'all' OR pen = (${type} = 'pen'))
        AND (${status} = 'all' OR (${status} = 'attention' AND rank < 2) OR (${status} = 'out' AND rank = 0) OR (${status} = 'low' AND rank = 1))
    )`;
  const [stats] = await db.$queryRaw<Stats[]>`${cte}
    SELECT COUNT(DISTINCT key)::int AS groups, COUNT(DISTINCT "productId")::int AS skus,
      COUNT(DISTINCT "storeId") FILTER (WHERE "onHand" > 0)::int AS stores,
      COALESCE(SUM("onHand"),0)::float8 AS "onHand", COALESCE(SUM(reserved),0)::float8 AS reserved,
      COALESCE(SUM("onHand"::bigint * "basePriceCents"),0)::float8 AS value FROM filtered`;
  // Direct links from notifications open the page containing the matching group.
  const groupPage = group && !sp.page && !sp.fromPage ? await db.$queryRaw<{ page: number }[]>`${cte}
    SELECT ((position - 1) / ${listSize} + 1)::int AS page FROM (
      SELECT key, ROW_NUMBER() OVER (ORDER BY MIN(rank), key) AS position FROM filtered GROUP BY key
    ) ordered WHERE key = ${group}` : [];
  const { page: requestedPage } = pageOf({ page: sp.fromPage ?? sp.page ?? String(groupPage[0]?.page ?? 1) }, listSize);
  const pages = Math.ceil(stats.groups / listSize);
  const page = Math.min(requestedPage, Math.max(1, pages));
  const [groups, detail] = await Promise.all([
    db.$queryRaw<Group[]>`${cte}
      SELECT key, MIN(name) AS name, MIN(strength) AS strength, BOOL_OR(pen) AS pen,
        COUNT(DISTINCT "productId")::int AS skus, COUNT(DISTINCT "storeId")::int AS stores,
        SUM("onHand")::float8 AS "onHand", SUM(reserved)::float8 AS reserved, MIN(rank) AS rank
      FROM filtered GROUP BY key ORDER BY MIN(rank), key LIMIT ${listSize} OFFSET ${(page - 1) * listSize}`,
    group ? db.$queryRaw<(Row & { total: number })[]>`${cte}
      SELECT "productId", "storeId", "storeName", name, strength, sku, pen, "onHand", reserved, "reorderLevel", rank,
        COUNT(*) OVER ()::int AS total
      FROM filtered WHERE key = ${group}
      ORDER BY rank, strength, sku, "storeName", "storeId" LIMIT ${detailSize} OFFSET ${detailSkip}` : [],
  ]);
  return { type, status, store, group, page, pages, stats, groups, detail, detailPage, detailPages: Math.ceil((detail[0]?.total ?? 0) / detailSize) };
}
