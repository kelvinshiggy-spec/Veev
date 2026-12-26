"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { RefreshCw, X } from "lucide-react";
import { useStore } from "@/lib/store";
import { useAiStatus } from "@/lib/ai";
import { connectMedia, pushDelay, syncNow, type StoreAccess } from "@/lib/cloud";
import { setRemoteMedia } from "@/lib/media";

export function useStoreAccess(): StoreAccess {
  const { peek, commit } = useStore();
  return useMemo(() => ({ peek, commit }), [peek, commit]);
}

/** Keeps this copy in step with the others: on open, after changes, and when she switches away. */
export function CloudSync() {
  const { status, vault } = useStore();
  const store = useStoreAccess();
  const code = status === "ready" ? vault.sync?.code : undefined;

  useEffect(() => {
    if (!code) return;
    connectMedia(code);
    syncNow(store);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const push = () => {
      timer = null;
      syncNow(store, false);
    };
    const onSaved = () => {
      timer ??= setTimeout(push, pushDelay(false));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncNow(store);
      else if (pushDelay(true) === 0) push();
    };
    const onOnline = () => syncNow(store);
    const poll = setInterval(() => document.visibilityState === "visible" && syncNow(store), 120_000);
    window.addEventListener("veev:saved", onSaved);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer) clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("veev:saved", onSaved);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      setRemoteMedia(null);
    };
  }, [code, store]);
  return null;
}

/** True when opened from the home screen icon, false in the browser, null until known. */
export function useInstalled(): boolean | null {
  const [installed, setInstalled] = useState<boolean | null>(null);
  useEffect(() => {
    const ios = (navigator as Navigator & { standalone?: boolean }).standalone;
    setInstalled(ios === true || window.matchMedia("(display-mode: standalone)").matches);
  }, []);
  return installed;
}

const HIDE = "veev.syncCardHidden";

/** One small card on Today until sync is on or she waves it away. */
export function SyncPrompt() {
  const { vault } = useStore();
  const st = useAiStatus();
  const installed = useInstalled();
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(HIDE) === "1");
    } catch {}
  }, []);
  if (!st.sync || vault.sync || hidden || installed === null) return null;
  return (
    <div className="card flex items-center gap-3 p-4">
      <Link href="/me/sync" className="flex flex-1 items-center gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gold-soft text-ink">
          <RefreshCw size={17} strokeWidth={1.7} />
        </span>
        <span>
          <span className="block text-[15px] font-medium">{installed ? "Missing your stuff from the browser?" : "Want this on your home screen too?"}</span>
          <span className="block text-sm text-ink-3">Sync them so both always match.</span>
        </span>
      </Link>
      <button
        aria-label="Hide"
        className="grid h-9 w-9 place-items-center text-ink-3"
        onClick={() => {
          setHidden(true);
          try {
            localStorage.setItem(HIDE, "1");
          } catch {}
        }}
      >
        <X size={16} />
      </button>
    </div>
  );
}
