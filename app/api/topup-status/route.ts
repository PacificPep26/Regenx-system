import { requireStoreById } from "@/lib/auth";
import { db } from "@/lib/db";
import { onTopUpClosed } from "@/lib/topupBus";

export const dynamic = "force-dynamic";

/** Server-Sent Events: tells the waiting screen the moment the admin closes the top-up (one open connection per waiting store). */
export async function GET(req: Request) {
  const storeId = new URL(req.url).searchParams.get("storeId") ?? "";
  try {
    await requireStoreById(storeId);
  } catch {
    return new Response("unauthorized", { status: 401 });
  }
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    async start(c) {
      const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { cleanup(); } };
      const closed = () => { send("event: closed\ndata: 1\n\n"); cleanup(); try { c.close(); } catch {} };
      const off = onTopUpClosed(storeId, closed);
      const beat = setInterval(() => send(": ping\n\n"), 25000);
      cleanup = () => { off(); clearInterval(beat); };
      req.signal.addEventListener("abort", () => { cleanup(); try { c.close(); } catch {} });
      send("retry: 5000\n\n");
      // covers a close that happened before (re)connecting
      if (!(await db.topUpRequest.count({ where: { storeId, status: "REQUESTED" } }))) closed();
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
