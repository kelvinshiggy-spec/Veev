"use client";

import { useSyncExternalStore } from "react";
import type { Vault } from "./types";
import { getAccessCode, setAccessCode } from "./ai";
import { joinVaults, mergeVaults, sameContent, syncable } from "./merge";
import { localMediaIds, readLocalMedia, putMedia, setRemoteMedia } from "./media";

// Keeps the browser and the home screen app in step (iPhone gives each its own separate storage).
//
// Everything is encrypted on the device with a key made from a random sync code. The code never
// leaves her devices, so the server and whoever runs it only ever hold unreadable data.
// The server is given a different value derived from the code, which works as the login.

export interface StoreAccess {
  peek: () => Vault;
  /** Applies a change without marking it as an edit, and resolves once it is saved. */
  commit: (fn: (v: Vault) => Vault) => Promise<void>;
}

// ── Sync code ────────────────────────────────────────────────────────────────

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LEN = 28; // 140 random bits

export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
}
export const showCode = (c: string) => `VEEV-${c.match(/.{1,4}/g)!.join("-")}`;
export function parseCode(s: string): string | null {
  let c = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (c.length === CODE_LEN + 4 && c.startsWith("VEEV")) c = c.slice(4);
  c = c.replace(/O/g, "0").replace(/[IL]/g, "1");
  return c.length === CODE_LEN && [...c].every((x) => ALPHABET.includes(x)) ? c : null;
}

// ── Encryption ───────────────────────────────────────────────────────────────

interface Keys {
  token: string;
  key: CryptoKey;
}
const utf8 = new TextEncoder();
let cachedKeys: { code: string; keys: Promise<Keys> } | null = null;

function keysFor(code: string): Promise<Keys> {
  if (cachedKeys?.code !== code) cachedKeys = { code, keys: derive(code) };
  return cachedKeys.keys;
}
async function derive(code: string): Promise<Keys> {
  const root = await crypto.subtle.importKey("raw", utf8.encode(code), "HKDF", false, ["deriveBits", "deriveKey"]);
  const p = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: utf8.encode("veev-sync-v1"), info: utf8.encode(info) });
  const bits = new Uint8Array(await crypto.subtle.deriveBits(p("login"), root, 256));
  const key = await crypto.subtle.deriveKey(p("encryption"), root, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { token: Array.from(bits, (b) => b.toString(16).padStart(2, "0")).join(""), key };
}

async function sealBytes(k: Keys, label: string, data: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(label) }, k.key, data as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}
async function openBytes(k: Keys, label: string, data: Uint8Array): Promise<Uint8Array> {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.slice(0, 12), additionalData: utf8.encode(label) },
    k.key,
    data.slice(12),
  );
  return new Uint8Array(pt);
}

async function pipe(data: Uint8Array, t: CompressionStream | DecompressionStream) {
  const s = new Blob([data as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(s as ReadableStream).arrayBuffer());
}

interface Payload {
  vault: Vault;
  accessCode?: string;
}
// First byte says whether the rest is compressed.
async function sealPayload(k: Keys, p: Payload) {
  const raw = utf8.encode(JSON.stringify(p));
  const zip = typeof CompressionStream !== "undefined";
  const body = zip ? await pipe(raw, new CompressionStream("gzip")) : raw;
  const framed = new Uint8Array(body.length + 1);
  framed[0] = zip ? 1 : 0;
  framed.set(body, 1);
  return sealBytes(k, "vault", framed);
}
async function openPayload(k: Keys, data: Uint8Array): Promise<Payload> {
  const framed = await openBytes(k, "vault", data);
  const body = framed.slice(1);
  const raw = framed[0] === 1 ? await pipe(body, new DecompressionStream("gzip")) : body;
  return JSON.parse(new TextDecoder().decode(raw)) as Payload;
}

// ── Server calls ─────────────────────────────────────────────────────────────

export class SyncError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function api(k: Keys, method: string, file: string, opts: { body?: Uint8Array; version?: string; create?: boolean } = {}) {
  const headers: Record<string, string> = { "x-veev-sync": k.token };
  if (opts.version) headers["x-veev-version"] = opts.version;
  if (opts.create) headers["x-veev-access"] = getAccessCode();
  if (opts.body) headers["Content-Type"] = "application/octet-stream";
  let res: Response;
  try {
    res = await fetch(`/api/sync?file=${encodeURIComponent(file)}`, {
      method,
      headers,
      body: opts.body as BodyInit | undefined,
      cache: "no-store",
      // Lets the last save finish while she is switching apps. Browsers cap this at 64 KB.
      keepalive: !!opts.body && opts.body.length < 60_000,
    });
  } catch {
    throw new SyncError(0, "You're offline. Everything is saved here and will sync when you're back.");
  }
  if (res.ok || [204, 304, 404, 409].includes(res.status)) return res;
  const j = (await res.json().catch(() => ({}))) as { error?: string };
  throw new SyncError(res.status, j.error || "Sync couldn't finish. Everything is still saved here.");
}

// ── Last shared copy (kept encrypted, so it doesn't weaken the privacy lock) ─

const DB = "veev-sync";
const KEEP = 8;
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("bases");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function saveBase(version: string, data: Uint8Array) {
  try {
    const d = await db();
    await new Promise<void>((res, rej) => {
      const tx = d.transaction("bases", "readwrite");
      const st = tx.objectStore("bases");
      st.put({ at: Date.now(), data }, version);
      const all: { key: IDBValidKey; at: number }[] = [];
      st.openCursor().onsuccess = (e) => {
        const c = (e.target as IDBRequest<IDBCursorWithValue | null>).result;
        if (c) {
          all.push({ key: c.key, at: c.value.at });
          c.continue();
        } else
          all
            .sort((a, b) => b.at - a.at)
            .slice(KEEP)
            .forEach((x) => st.delete(x.key));
      };
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    d.close();
  } catch {
    // Without a shared copy the next merge keeps everything from both sides.
  }
}
async function loadBase(version: string, k: Keys): Promise<Vault | undefined> {
  try {
    const d = await db();
    const row = await new Promise<{ data: Uint8Array } | undefined>((res, rej) => {
      const r = d.transaction("bases").objectStore("bases").get(version);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    d.close();
    return row && (await openPayload(k, row.data)).vault;
  } catch {
    return undefined;
  }
}

// ── Status shown in the app ──────────────────────────────────────────────────

export interface SyncStatus {
  phase: "idle" | "syncing" | "ok" | "error" | "gone";
  at?: string;
  message?: string;
}
let state: SyncStatus = { phase: "idle" };
const IDLE = state;
const listeners = new Set<() => void>();
function setState(s: SyncStatus) {
  state = s;
  listeners.forEach((l) => l());
}
export const useSyncStatus = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => IDLE,
  );

// ── Save allowance: the free storage plan allows 2,000 saves a month ─────────

const PUTS = "veev.syncPuts";
function putsToday(): number {
  try {
    const p = JSON.parse(localStorage.getItem(PUTS) || "null") as { day: string; n: number } | null;
    return p?.day === new Date().toDateString() ? p.n : 0;
  } catch {
    return 0;
  }
}
function countPut() {
  try {
    localStorage.setItem(PUTS, JSON.stringify({ day: new Date().toDateString(), n: putsToday() + 1 }));
  } catch {}
}
let lastPut = 0;
/** How long to wait before the next save goes online. Longer on very busy days. */
export function pushDelay(leaving: boolean): number {
  const n = putsToday();
  const gap = n < 20 ? 45_000 : n < 30 ? 600_000 : 3_600_000;
  if (leaving) return n < 30 ? 0 : Math.max(0, lastPut + gap - Date.now());
  return Math.max(4_000, lastPut + gap - Date.now());
}

// ── Syncing ──────────────────────────────────────────────────────────────────

const payloadOf = (v: Vault): Payload => ({ vault: syncable(v), accessCode: getAccessCode() || undefined });

async function put(k: Keys, v: Vault, version: string | null): Promise<string | null> {
  const body = await sealPayload(k, payloadOf(v));
  const res = await api(k, "PUT", "vault", version ? { body, version } : { body, create: true });
  if (res.status === 409) return null;
  if (!res.ok) throw new SyncError(res.status, "Sync couldn't finish. Everything is still saved here.");
  lastPut = Date.now();
  countPut();
  const { version: next } = (await res.json()) as { version: string };
  await saveBase(next, body);
  return next;
}

async function download(k: Keys, known?: string) {
  const res = await api(k, "GET", "vault", { version: known });
  if (res.status === 404) return "missing" as const;
  if (res.status === 304) return "unchanged" as const;
  const data = new Uint8Array(await res.arrayBuffer());
  return { data, version: res.headers.get("x-veev-version")!, payload: await openPayload(k, data) };
}

function adoptAccessCode(p: Payload) {
  if (p.accessCode && !getAccessCode()) setAccessCode(p.accessCode);
}

let running: Promise<void> | null = null;
let again: boolean | null = null;

/** Sends local changes and, when `pull` is set, fetches changes from the other side first. */
export function syncNow(store: StoreAccess, pull = true): Promise<void> {
  if (running) {
    again = again || pull;
    return running;
  }
  running = (async () => {
    let p: boolean | null = pull;
    while (p !== null) {
      again = null;
      await run(store, p);
      p = again;
    }
  })().finally(() => (running = null));
  return running;
}

async function run(store: StoreAccess, pull: boolean) {
  const code = store.peek().sync?.code;
  if (!code) return;
  const mine = (v: Vault) => v.sync?.code === code; // false once she locks the app or turns sync off
  try {
    const k = await keysFor(code);
    for (let attempt = 0; attempt < 5; attempt++) {
      if (!mine(store.peek())) return;
      let version = store.peek().sync!.version;
      let base = await loadBase(version, k);
      if (pull || attempt > 0 || !base) {
        setState({ ...state, phase: "syncing" });
        const r = await download(k, base ? version : undefined);
        if (r === "missing") {
          await store.commit((v) => (mine(v) ? syncable(v) : v));
          setRemoteMedia(null);
          return setState({ phase: "gone", message: "The online copy was deleted, so sync is off. Everything here is still saved." });
        }
        if (r !== "unchanged") {
          await saveBase(r.version, r.data);
          const shared = base;
          await store.commit((v) => (mine(v) ? { ...mergeVaults(shared, v, r.payload.vault), sync: { code, version: r.version } } : v));
          adoptAccessCode(r.payload);
          base = r.payload.vault;
          version = r.version;
        }
      }
      const now = store.peek();
      if (!mine(now)) return;
      if (!base || !sameContent(now, base)) {
        setState({ ...state, phase: "syncing" });
        const next = await put(k, now, version);
        if (!next) continue; // the other side saved first: fetch, merge, try again
        await store.commit((v) => (mine(v) ? { ...v, sync: { code, version: next } } : v));
      }
      setState({ phase: "ok", at: new Date().toISOString() });
      await syncMedia(k, store);
      window.dispatchEvent(new CustomEvent("veev:synced"));
      return;
    }
    throw new SyncError(409, "Sync is busy. It will try again shortly.");
  } catch (e) {
    setState({ phase: "error", at: state.at, message: e instanceof SyncError ? e.message : "Sync couldn't finish. Everything is still saved here." });
  }
}

/** Turns sync on here and uploads this copy. */
export async function startSync(store: StoreAccess): Promise<void> {
  const code = newCode();
  const k = await keysFor(code);
  const version = await put(k, store.peek(), null);
  if (!version) throw new SyncError(409, "Couldn't turn on sync. Please try again.");
  await store.commit((v) => ({ ...v, sync: { code, version } }));
}

/** Connects this copy to an existing one. Returns false when no copy matches the code. */
export async function joinSync(store: StoreAccess, code: string): Promise<boolean> {
  const k = await keysFor(code);
  const r = await download(k);
  if (r === "missing" || r === "unchanged") return false;
  await saveBase(r.version, r.data);
  await store.commit((v) => ({ ...joinVaults(v, r.payload.vault), sync: { code, version: r.version } }));
  adoptAccessCode(r.payload);
  return true;
}

export async function leaveSync(store: StoreAccess) {
  await store.commit((v) => syncable(v));
  setRemoteMedia(null);
  forgetUploads();
  setState({ phase: "idle" });
}

export async function deleteOnlineCopy(store: StoreAccess) {
  const code = store.peek().sync?.code;
  if (!code) return;
  const res = await api(await keysFor(code), "DELETE", "all");
  if (!res.ok) throw new SyncError(res.status, "Couldn't delete the online copy. Please try again.");
  await leaveSync(store);
}

// ── Photos, voice notes and videos ───────────────────────────────────────────

const PART = 3_500_000; // hosting accepts up to 4.5 MB per request
const MAX_PARTS = 18;
const MAX_MEDIA = PART * MAX_PARTS - 1_000;
const UPLOADED = "veev.mediaUp";
const REMOVED = "veev.mediaDel";

const readIds = (key: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as string[];
  } catch {
    return [];
  }
};
const writeIds = (key: string, ids: Iterable<string>) => {
  try {
    localStorage.setItem(key, JSON.stringify([...new Set(ids)]));
  } catch {}
};
function forgetUploads() {
  try {
    localStorage.removeItem(UPLOADED);
    localStorage.removeItem(REMOVED);
  } catch {}
}

/** Lets the media library fetch files this device doesn't have yet. */
export async function connectMedia(code: string) {
  const k = await keysFor(code);
  setRemoteMedia({
    fetch: (id) => downloadMedia(k, id),
    removed: (id) => writeIds(REMOVED, [...readIds(REMOVED), id]),
  });
}

async function downloadMedia(k: Keys, id: string): Promise<Blob | undefined> {
  const parts: Uint8Array[] = [];
  let type = "";
  let total = 1;
  for (let i = 0; i < total; i++) {
    const res = await api(k, "GET", `m/${id}/${i}`);
    if (!res.ok) return undefined;
    const data = await openBytes(k, `m/${id}/${i}`, new Uint8Array(await res.arrayBuffer()));
    if (i === 0) {
      const len = new DataView(data.buffer).getUint16(0);
      const head = JSON.parse(new TextDecoder().decode(data.slice(2, 2 + len))) as { type: string; parts: number };
      type = head.type;
      total = head.parts;
      parts.push(data.slice(2 + len));
    } else parts.push(data);
  }
  const blob = new Blob(parts as BlobPart[], { type });
  await putMedia(id, blob);
  writeIds(UPLOADED, [...readIds(UPLOADED), id]);
  return blob;
}

async function uploadMedia(k: Keys, id: string, blob: Blob) {
  const total = Math.max(1, Math.ceil(blob.size / PART));
  // Last part first: once part 0 exists, the whole file is there.
  for (let i = total - 1; i >= 0; i--) {
    let data = new Uint8Array(await blob.slice(i * PART, (i + 1) * PART).arrayBuffer());
    if (i === 0) {
      const head = utf8.encode(JSON.stringify({ type: blob.type, parts: total }));
      const framed = new Uint8Array(2 + head.length + data.length);
      new DataView(framed.buffer).setUint16(0, head.length);
      framed.set(head, 2);
      framed.set(data, 2 + head.length);
      data = framed;
    }
    const res = await api(k, "PUT", `m/${id}/${i}`, { body: await sealBytes(k, `m/${id}/${i}`, data) });
    if (!res.ok) throw new SyncError(res.status, "A photo or recording couldn't sync yet. It's still saved here.");
  }
}

async function syncMedia(k: Keys, store: StoreAccess) {
  for (const id of readIds(REMOVED)) {
    await api(k, "DELETE", `m/${id}`);
    writeIds(REMOVED, readIds(REMOVED).filter((x) => x !== id));
  }
  const text = JSON.stringify(syncable(store.peek()));
  const done = new Set(readIds(UPLOADED));
  let tooBig = 0;
  for (const id of await localMediaIds()) {
    if (done.has(id) || !text.includes(id)) continue; // unsaved drafts aren't uploaded
    if (!store.peek().sync) return;
    const blob = await readLocalMedia(id);
    if (!blob) continue;
    if (blob.size > MAX_MEDIA) {
      tooBig++;
      continue;
    }
    await uploadMedia(k, id, blob);
    writeIds(UPLOADED, [...readIds(UPLOADED), id]);
  }
  if (tooBig) setState({ ...state, message: `${tooBig} long video${tooBig > 1 ? "s are" : " is"} too big to sync and will stay on this device.` });
}
