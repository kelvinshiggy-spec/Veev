import { authorize, rateLimit } from "@/server/guard";
import { read, removeAll, removeFiles, syncConfigured, vaultExists, writeMedia, writeVault } from "@/server/sync-store";

// Stores the encrypted copy that keeps the browser and home screen app in step.
// Every request must carry the login value derived from her sync code. The server never sees the
// code itself, can't decrypt anything it stores, and never logs request contents.

const TOKEN = /^[0-9a-f]{64}$/;
const MEDIA = /^m\/[A-Za-z0-9-]{8,64}\/(\d|1[0-7])$/;
const MEDIA_ITEM = /^m\/[A-Za-z0-9-]{8,64}$/;
const MAX_BODY = 4_400_000;

const NO_STORE = { "Cache-Control": "no-store" };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: NO_STORE });

async function handle(req: Request, fn: (token: string, file: string) => Promise<Response>) {
  if (!syncConfigured()) return fail(503, "Sync isn't set up yet.");
  const token = req.headers.get("x-veev-sync") ?? "";
  if (!TOKEN.test(token)) return fail(401, "That sync code isn't right.");
  if (!rateLimit(`sync:${token}`, 240)) return fail(429, "Sync is busy. It will try again shortly.");
  try {
    return await fn(token, new URL(req.url).searchParams.get("file") ?? "");
  } catch (e) {
    console.error("sync error:", e instanceof Error ? e.name : "unknown");
    return fail(502, "Sync storage isn't answering right now. Everything is still saved here.");
  }
}

export const GET = (req: Request) =>
  handle(req, async (token, file) => {
    if (file !== "vault" && !MEDIA.test(file)) return fail(400, "Unknown file");
    const r = await read(token, file, (file === "vault" && req.headers.get("x-veev-version")) || undefined);
    if (!r) return fail(404, "Not found");
    const headers = { ...NO_STORE, "x-veev-version": r.version };
    if (!r.stream) return new Response(null, { status: 304, headers });
    return new Response(r.stream, { headers: { ...headers, "Content-Type": "application/octet-stream" } });
  });

export const PUT = (req: Request) =>
  handle(req, async (token, file) => {
    if (file !== "vault" && !MEDIA.test(file)) return fail(400, "Unknown file");
    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail(413, "That's too big to sync.");
    const known = req.headers.get("x-veev-version");
    if (file === "vault" && !known) {
      // Starting a new synced copy also needs the app's access code, so strangers can't use the storage.
      if (!rateLimit("sync:create", 10)) return fail(429, "Too many tries. Wait a minute and try again.");
      const auth = await authorize(req);
      if (!auth.ok) return fail(auth.status, "Enter the app's access code to turn on sync.");
    }
    const body = Buffer.from(await req.arrayBuffer());
    if (!body.length) return fail(400, "Nothing to save");
    if (body.length > MAX_BODY) return fail(413, "That's too big to sync.");
    if (file === "vault") {
      const version = await writeVault(token, body, known);
      return version ? Response.json({ version }, { headers: NO_STORE }) : fail(409, "Changed somewhere else");
    }
    if (!(await vaultExists(token))) return fail(403, "Sync isn't on for this code.");
    await writeMedia(token, file, body);
    return Response.json({ ok: true }, { headers: NO_STORE });
  });

export const DELETE = (req: Request) =>
  handle(req, async (token, file) => {
    if (file === "all") await removeAll(token);
    else if (MEDIA_ITEM.test(file)) await removeFiles(token, Array.from({ length: 18 }, (_, i) => `${file}/${i}`));
    else return fail(400, "Unknown file");
    return Response.json({ ok: true }, { headers: NO_STORE });
  });
