import type { Vault } from "./types";
import { migrate } from "./defaults";

// Combines two copies of the vault (browser and home screen app) without losing entries.
// With a shared `base` (the last copy both sides agreed on) this is a three-way merge: it can tell
// "added here" from "deleted there". Without one, nothing is ever treated as deleted.

type Obj = Record<string, unknown>;
type Pick = "local" | "remote";

const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

/** JSON with sorted keys, so equal content always compares equal. */
export function stable(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map((i) => stable(i ?? null)).join(",")}]`;
  if (isObj(x))
    return `{${Object.keys(x)
      .filter((k) => x[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(x[k])}`)
      .join(",")}}`;
  return JSON.stringify(x ?? null);
}
const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b);

/** What gets synced: everything except this device's own sync settings. */
export function syncable(v: Vault): Vault {
  const copy = { ...v };
  delete copy.sync;
  return copy;
}
export const sameContent = (a: Vault, b: Vault) => stable({ ...syncable(a), updatedAt: "" }) === stable({ ...syncable(b), updatedAt: "" });

function keyOf(x: unknown): string {
  if (!isObj(x)) return stable(x);
  if (x.id !== undefined) return `id:${x.id}`;
  if (x.start !== undefined) return `start:${x.start}`;
  if (x.at !== undefined) return `at:${x.at}:${x.role ?? ""}`;
  return stable(x);
}

function byKey(arr: unknown[]): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const x of arr) {
    const k = keyOf(x);
    let u = k;
    for (let n = 2; m.has(u); n++) u = `${k}#${n}`;
    m.set(u, x);
  }
  return m;
}

function mergeArrays(base: unknown[] | undefined, local: unknown[], remote: unknown[], prefer: Pick): unknown[] {
  const b = byKey(base ?? []);
  const l = byKey(local);
  const r = byKey(remote);
  const [first, second] = prefer === "local" ? [l, r] : [r, l];

  // Keep the preferred side's order and slot the other side's extra items in next to their neighbors.
  const order = [...first.keys()];
  let prev: string | undefined;
  for (const k of second.keys()) {
    if (!first.has(k)) order.splice(prev === undefined ? 0 : order.indexOf(prev) + 1, 0, k);
    prev = k;
  }

  const out: unknown[] = [];
  for (const k of order) {
    const inL = l.has(k);
    const inR = r.has(k);
    if (inL && inR) out.push(merge(b.get(k), l.get(k), r.get(k), prefer));
    else {
      const kept = inL ? l.get(k) : r.get(k);
      // Missing on one side: deleted there if it hasn't changed since the shared copy, otherwise new or edited.
      if (b.has(k) && same(b.get(k), kept)) continue;
      out.push(kept);
    }
  }
  return out;
}

function merge(base: unknown, local: unknown, remote: unknown, prefer: Pick): unknown {
  if (same(local, remote)) return local;
  if (base !== undefined) {
    if (same(base, local)) return remote;
    if (same(base, remote)) return local;
  }
  if (Array.isArray(local) && Array.isArray(remote)) return mergeArrays(Array.isArray(base) ? base : undefined, local, remote, prefer);
  if (isObj(local) && isObj(remote)) {
    const b = isObj(base) ? base : undefined;
    const out: Obj = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const v = merge(b?.[k], local[k], remote[k], prefer);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  const [win, lose] = prefer === "local" ? [local, remote] : [remote, local];
  // Never let a blank win over something she wrote.
  return win === undefined || win === null || win === "" ? (lose ?? win) : win;
}

const later = (a = "", b = "") => (a > b ? a : b);

/** Everyday merge. If both sides changed the very same field, the most recently used copy wins. */
export function mergeVaults(base: Vault | undefined, local: Vault, remote: Vault): Vault {
  const prefer: Pick = (local.updatedAt ?? "") > (remote.updatedAt ?? "") ? "local" : "remote";
  const out = merge(base && syncable(base), syncable(local), syncable(remote), prefer) as Vault;
  return migrate({ ...out, updatedAt: later(local.updatedAt, remote.updatedAt) });
}

/** Roughly how much of her own content a vault holds. */
function weight(v: Vault): number {
  if (!v.profile?.onboarded) return -1;
  let n = 0;
  for (const x of Object.values(syncable(v))) {
    if (Array.isArray(x)) n += x.length;
    else if (isObj(x)) for (const y of Object.values(x)) n += Array.isArray(y) ? y.length : typeof y === "string" && y ? 1 : 0;
  }
  return n;
}

/**
 * First time two copies meet. The fuller one is the main copy whichever side it is on, so a fresh
 * home screen install can never replace a browser full of entries. Extra entries from the other
 * copy are added in.
 */
export function joinVaults(local: Vault, remote: Vault): Vault {
  const localIsMain = weight(local) > weight(remote);
  const main = migrate(syncable(localIsMain ? local : remote));
  const extra = migrate(syncable(localIsMain ? remote : local));
  const updatedAt = later(local.updatedAt, remote.updatedAt);
  if (!extra.profile.onboarded) return { ...main, updatedAt };

  // Both copies went through setup, so starter habits exist twice under different ids.
  const byName = new Map(main.habits.map((h) => [h.name.trim().toLowerCase(), h]));
  const habits = extra.habits.map((h) => {
    const m = byName.get(h.name.trim().toLowerCase());
    return m ? { ...m, log: { ...h.log, ...m.log } } : h;
  });
  const phones = new Set(main.contacts.map((c) => c.phone.replace(/\D/g, "")));
  const add = {
    ...extra,
    habits,
    contacts: extra.contacts.filter((c) => !phones.has(c.phone.replace(/\D/g, ""))),
    // Her sober dates come from one copy only; mixing two would change the count.
    streaks: main.streaks.length ? main.streaks : extra.streaks,
    // Lists of defaults and settings she may have trimmed on purpose come from the main copy.
    profile: { ...extra.profile, ...nonEmpty(main.profile as unknown as Obj) },
    settings: main.settings,
    reminders: main.reminders,
    companion: main.companion,
  } as Vault;
  return migrate({ ...(merge(undefined, main, add, "local") as Vault), updatedAt });
}

const nonEmpty = (o: Obj) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && !(Array.isArray(v) && !v.length)));
