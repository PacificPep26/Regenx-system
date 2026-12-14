import { kindWhere } from "./productKind";

/** What a warehouse login may see: "pen" (Ashton), "vial" (GP) or everything. One rule for every page and query. */
export const scopeKind = (u: { itemKind?: string | null }): "pen" | "vial" | null => (u.itemKind === "pen" ? "pen" : u.itemKind === "vial" ? "vial" : null);
export const scopeProduct = (u: { itemKind?: string | null }) => kindWhere(scopeKind(u));
