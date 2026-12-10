// shortcut: in-memory, works with one server instance (Railway today); with several instances switch to Postgres LISTEN/NOTIFY or Redis pub/sub
const g = globalThis as unknown as { __topupBus?: Map<string, Set<() => void>> };
const subs: Map<string, Set<() => void>> = (g.__topupBus ??= new Map());

export function onTopUpClosed(storeId: string, fn: () => void) {
  if (!subs.has(storeId)) subs.set(storeId, new Set());
  subs.get(storeId)!.add(fn);
  return () => { subs.get(storeId)?.delete(fn); };
}

export function topUpClosed(storeId: string) {
  subs.get(storeId)?.forEach((fn) => fn());
}
