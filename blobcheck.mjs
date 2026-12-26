// temporary: confirms real storage behaves as the sync code expects; removed in the next commit
import { put, get, head, del, list } from "@vercel/blob";
if (process.env.VERCEL_ENV === "preview") {
  const p = `selfcheck/${Date.now()}`;
  const o = { access: "private", contentType: "application/octet-stream", cacheControlMaxAge: 60 };
  const say = (k, v) => console.log("CHECK", k, v);
  const t = async (f) => { try { return await f(); } catch (e) { return `${e.constructor.name}: ${e.message}`; } };
  const a = await put(p, Buffer.from("one"), { ...o, allowOverwrite: false });
  say("etag", a.etag);
  say("create twice", await t(() => put(p, Buffer.from("x"), { ...o, allowOverwrite: false })));
  const g = await get(p, { access: "private", useCache: false });
  say("get etag", [g.statusCode, g.blob.etag, await new Response(g.stream).text()]);
  say("304", (await get(p, { access: "private", useCache: false, ifNoneMatch: a.etag })).statusCode);
  const b = await put(p, Buffer.from("two"), { ...o, allowOverwrite: true, ifMatch: a.etag });
  const g2 = await get(p, { access: "private", useCache: false, ifNoneMatch: a.etag });
  say("fresh read", [g2.statusCode, g2.blob.etag === b.etag, g2.stream && (await new Response(g2.stream).text())]);
  say("stale write", await t(() => put(p, Buffer.from("x"), { ...o, allowOverwrite: true, ifMatch: a.etag })));
  say("write to missing", await t(() => put(p + "z", Buffer.from("x"), { ...o, allowOverwrite: true, ifMatch: a.etag })));
  say("head missing", await t(() => head(p + "y")));
  say("public read", (await fetch(a.url)).status);
  say("del incl. missing", await t(() => del([p, p + "z", p + "nope"])));
  say("left", (await list({ prefix: "selfcheck/" })).blobs.length);
}
