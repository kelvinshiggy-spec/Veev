"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Vault } from "./types";
import { emptyVault, migrate } from "./defaults";
import { deriveKey, newSalt, seal, unseal, unb64, type Sealed } from "./crypto";
import { clearAllMedia } from "./media";

const KEY = "veev.vault.v1";

type Saved = { enc: false; data: Vault } | { enc: true; sealed: Sealed };

type Status = "loading" | "locked" | "ready";

interface Ctx {
  status: Status;
  vault: Vault;
  locked: boolean;
  hasLock: boolean;
  update: (fn: (v: Vault) => Vault) => void;
  peek: () => Vault;
  commit: (fn: (v: Vault) => Vault) => Promise<void>;
  unlock: (passcode: string) => Promise<boolean>;
  lockNow: () => void;
  setPasscode: (passcode: string) => Promise<void>;
  removePasscode: () => Promise<void>;
  sealForSync: () => Promise<Sealed | null>;
  importSealed: (s: Sealed, passcode?: string) => Promise<boolean>;
  replaceVault: (v: Vault) => void;
  wipeEverything: () => Promise<void>;
}

const StoreCtx = createContext<Ctx | null>(null);

function readRaw(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function readSaved(): Saved | null {
  try {
    const raw = readRaw();
    return raw ? (JSON.parse(raw) as Saved) : null;
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [vault, setVaultState] = useState<Vault>(emptyVault);
  const [hasLock, setHasLock] = useState(false);
  const keyRef = useRef<{ key: CryptoKey; salt: Uint8Array } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const lastRaw = useRef<string | null>(null); // what this tab last read or wrote
  // `latest` always holds the newest vault, even before React has re-rendered.
  const latest = useRef(vault);
  const setVault = useCallback((v: Vault) => {
    latest.current = v;
    setVaultState(v);
  }, []);

  useEffect(() => {
    const saved = readSaved();
    lastRaw.current = readRaw();
    if (!saved) {
      setStatus("ready");
    } else if (saved.enc) {
      setHasLock(true);
      setStatus("locked");
    } else {
      setVault(migrate(saved.data));
      setStatus("ready");
    }
  }, [setVault]);

  const write = useCallback(async (v: Vault) => {
    try {
      if (keyRef.current) {
        const sealed = await seal(keyRef.current.key, keyRef.current.salt, JSON.stringify(v));
        lastRaw.current = JSON.stringify({ enc: true, sealed } satisfies Saved);
      } else {
        lastRaw.current = JSON.stringify({ enc: false, data: v } satisfies Saved);
      }
      localStorage.setItem(KEY, lastRaw.current);
      window.dispatchEvent(new CustomEvent("veev:saved"));
    } catch (e) {
      console.warn("VEEV: could not save locally", e instanceof Error ? e.name : "error");
    }
  }, []);
  // One save at a time, so an older copy can never land after a newer one.
  const persist = useCallback((v: Vault) => (saving.current = saving.current.then(() => write(v))), [write]);

  const update = useCallback(
    (fn: (v: Vault) => Vault) => {
      setVault({ ...fn(latest.current), updatedAt: new Date().toISOString() });
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        saveTimer.current = null;
        persist(latest.current);
      }, 250);
    },
    [persist, setVault],
  );

  const peek = useCallback(() => latest.current, []);
  const commit = useCallback(
    async (fn: (v: Vault) => Vault) => {
      const next = fn(latest.current);
      if (next === latest.current) return;
      setVault(next);
      await persist(next);
    },
    [persist, setVault],
  );

  // Another browser tab may have saved since this one was last in front. Pick that up instead of
  // saving an old copy over it.
  useEffect(() => {
    if (status !== "ready") return;
    const refresh = async () => {
      const raw = readRaw();
      if (document.visibilityState === "hidden" || !raw || raw === lastRaw.current || saveTimer.current) return;
      try {
        const saved = JSON.parse(raw) as Saved;
        const k = keyRef.current;
        if (saved.enc !== !!k) return;
        const data = saved.enc ? (JSON.parse(await unseal(k!.key, saved.sealed)) as Vault) : saved.data;
        if (saveTimer.current || keyRef.current !== k) return;
        lastRaw.current = raw;
        setVault(migrate(data));
      } catch {}
    };
    const onStorage = (e: StorageEvent) => e.key === KEY && refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("storage", onStorage);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, [status, setVault]);

  // flush on hide
  useEffect(() => {
    const flush = () => {
      if (document.visibilityState === "hidden" && status === "ready") persist(latest.current);
    };
    document.addEventListener("visibilitychange", flush);
    return () => document.removeEventListener("visibilitychange", flush);
  }, [persist, status]);

  const unlock = useCallback(async (passcode: string) => {
    const saved = readSaved();
    if (!saved || !saved.enc) return true;
    try {
      const salt = unb64(saved.sealed.salt);
      const key = await deriveKey(passcode, salt);
      const data = JSON.parse(await unseal(key, saved.sealed)) as Vault;
      keyRef.current = { key, salt };
      setVault(migrate(data));
      setStatus("ready");
      return true;
    } catch {
      return false;
    }
  }, [setVault]);

  const lockNow = useCallback(() => {
    if (!keyRef.current) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    persist(latest.current).then(() => {
      keyRef.current = null;
      setVault(emptyVault());
      setStatus("locked");
    });
  }, [persist, setVault]);

  // auto-lock after being away
  useEffect(() => {
    if (!hasLock || status !== "ready") return;
    let hiddenAt = 0;
    const onVis = () => {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > latest.current.settings.lockMinutes * 60_000) lockNow();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [hasLock, status, lockNow]);

  const setPasscode = useCallback(
    async (passcode: string) => {
      const salt = newSalt();
      keyRef.current = { key: await deriveKey(passcode, salt), salt };
      setHasLock(true);
      await persist(latest.current);
    },
    [persist],
  );

  const removePasscode = useCallback(async () => {
    keyRef.current = null;
    setHasLock(false);
    await persist(latest.current);
  }, [persist]);

  const sealForSync = useCallback(async () => {
    if (!keyRef.current) return null;
    return seal(keyRef.current.key, keyRef.current.salt, JSON.stringify(latest.current));
  }, []);

  const importSealed = useCallback(
    async (s: Sealed, passcode?: string) => {
      try {
        let key = keyRef.current?.key;
        const salt = unb64(s.salt);
        if (passcode) key = await deriveKey(passcode, salt);
        if (!key) return false;
        const data = migrate(JSON.parse(await unseal(key, s)));
        keyRef.current = { key, salt };
        setHasLock(true);
        setVault(data);
        setStatus("ready");
        await persist(data);
        return true;
      } catch {
        return false;
      }
    },
    [persist, setVault],
  );

  const replaceVault = useCallback(
    (v: Vault) => {
      const m = migrate(v);
      setVault(m);
      persist(m);
    },
    [persist, setVault],
  );

  const wipeEverything = useCallback(async () => {
    keyRef.current = null;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("veev."))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
    indexedDB.deleteDatabase("veev-sync");
    await clearAllMedia();
    setHasLock(false);
    setVault(emptyVault());
    setStatus("ready");
  }, [setVault]);

  const value = useMemo<Ctx>(
    () => ({
      status,
      vault,
      locked: status === "locked",
      hasLock,
      update,
      peek,
      commit,
      unlock,
      lockNow,
      setPasscode,
      removePasscode,
      sealForSync,
      importSealed,
      replaceVault,
      wipeEverything,
    }),
    [status, vault, hasLock, update, peek, commit, unlock, lockNow, setPasscode, removePasscode, sealForSync, importSealed, replaceVault, wipeEverything],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside StoreProvider");
  return c;
}

export const useVault = () => useStore().vault;
