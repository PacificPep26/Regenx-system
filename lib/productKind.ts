import type { Prisma } from "@prisma/client";

/** The catalog has two kinds of product, told apart by name: "... Pen" / "... Kit" (pens and kits) and everything else (vials). */
export const isPen = (name: string) => /(^|\s)(pen|kit)(\s|$)/i.test(name);

const penName: Prisma.ProductWhereInput[] = ["pen", "kit"].flatMap((w) => [
  { name: { endsWith: ` ${w}`, mode: "insensitive" as const } },
  { name: { contains: ` ${w} `, mode: "insensitive" as const } },
]);
export const penWhere: Prisma.ProductWhereInput = { OR: penName };
export const vialWhere: Prisma.ProductWhereInput = { NOT: { OR: penName } };

export type Kind = "vial" | "pen";
export const kindWhere = (k: string | null | undefined): Prisma.ProductWhereInput => (k === "pen" ? penWhere : k === "vial" ? vialWhere : {});

/** A store buys vials by the box of 10 and pens by the kit; stock and customer orders still count single units. */
export const boxSize = (name: string) => (isPen(name) ? 1 : 10);
export const boxLabel = (name: string) => (isPen(name) ? "kit" : "box of 10");
