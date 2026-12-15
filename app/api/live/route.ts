import { currentUser } from "@/lib/auth";
import { subscribe, topicsForUser } from "@/lib/live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Server-Sent Events: one open connection per tab. Each message is just "tick" for a topic this user is allowed to hear. */
export async function GET(req: Request) {
  const u = await currentUser();
  if (!u) return new Response("unauthorized", { status: 401 });
  const mine = new Set(topicsForUser(u));
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(c) {
      const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { cleanup(); } };
      const off = subscribe((topics) => { if (topics.some((t) => mine.has(t))) send("data: tick\n\n"); });
      const beat = setInterval(() => send(": ping\n\n"), 25000);
      cleanup = () => { off(); clearInterval(beat); };
      req.signal.addEventListener("abort", () => { cleanup(); try { c.close(); } catch {} });
      send("retry: 3000\n\n");
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" } });
}
