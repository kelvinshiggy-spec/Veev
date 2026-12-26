"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, RefreshCw } from "lucide-react";
import { useStore } from "@/lib/store";
import { getAccessCode, setAccessCode, useAiStatus } from "@/lib/ai";
import { deleteOnlineCopy, joinSync, leaveSync, parseCode, showCode, startSync, syncNow, SyncError, useSyncStatus } from "@/lib/cloud";
import { useInstalled, useStoreAccess } from "@/components/cloud-sync";
import { Button, Card, Input, Label, Notice, PageHeader, Section } from "@/components/ui";
import { BRAND } from "@/lib/brand";

const say = (e: unknown) => (e instanceof SyncError ? e.message : "Something went wrong. Nothing here was changed. Please try again.");

export default function Sync() {
  const { vault } = useStore();
  const st = useAiStatus();
  const installed = useInstalled();
  const onboarded = vault.profile.onboarded;
  return (
    <div>
      <PageHeader back={onboarded ? "/me" : "/welcome"} eyebrow="Sync" title="Same you, everywhere." subtitle="Your browser and your home screen app, always matching." />
      {vault.sync ? (
        <SyncOn code={vault.sync.code} />
      ) : !st.loaded || installed === null ? null : st.offline ? (
        <Notice>You&apos;re offline. Come back to this when you have a connection.</Notice>
      ) : !st.sync ? (
        <Notice>Sync isn&apos;t set up yet, so everything stays on this device for now.</Notice>
      ) : installed || !onboarded ? (
        <>
          <Join />
          {onboarded && <TurnOn quiet />}
        </>
      ) : (
        <>
          <TurnOn />
          <Join />
        </>
      )}
      <Section title="How it stays private">
        <Card className="space-y-2 text-[15px] leading-relaxed text-ink-2">
          <p>Syncing saves a copy online: what you write, your photos and your recordings. It&apos;s all scrambled on your phone first.</p>
          <p>Only your sync code can unscramble it. Nobody else can read it, including whoever set up {BRAND.name}, unless they have your code. So don&apos;t share it.</p>
        </Card>
      </Section>
    </div>
  );
}

function TurnOn({ quiet }: { quiet?: boolean }) {
  const store = useStoreAccess();
  const st = useAiStatus();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [askAccess, setAskAccess] = useState(false);
  const [access, setAccess] = useState("");
  const go = async () => {
    setBusy(true);
    setMsg("");
    if (access.trim()) setAccessCode(access.trim());
    try {
      await startSync(store);
    } catch (e) {
      if (e instanceof SyncError && e.status === 401 && st.accessCode) {
        setAskAccess(true);
        setMsg(getAccessCode() ? "That access code didn't work." : "");
      } else setMsg(say(e));
      setBusy(false);
    }
  };
  return (
    <Section title={quiet ? "Is this the one with all your stuff?" : "Step 1: turn it on here"}>
      <Card className="space-y-4">
        <p className="text-[15px] leading-relaxed text-ink-2">
          {quiet
            ? "If everything is already here, start from this one instead and connect your browser after."
            : "This saves everything you have here, then gives you a code for your home screen app."}
        </p>
        {askAccess && (
          <div>
            <Label hint={`The same code that turns on your companion's chat.`}>{BRAND.name} access code</Label>
            <Input type="password" value={access} onChange={(e) => setAccess(e.target.value)} />
          </div>
        )}
        <Button full variant={quiet ? "outline" : "primary"} disabled={busy || (askAccess && !access.trim())} onClick={go}>
          {busy ? "Saving your stuff…" : quiet ? "Start sync from here" : "Turn on sync"}
        </Button>
        {msg && <p className="text-sm text-rose">{msg}</p>}
      </Card>
    </Section>
  );
}

function Join() {
  const store = useStoreAccess();
  const { vault } = useStore();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const code = parseCode(text);
  const connect = async (c: string) => {
    const wasNew = !vault.profile.onboarded;
    setBusy(true);
    setMsg("");
    try {
      if (await joinSync(store, c)) {
        if (wasNew) router.replace("/today");
        return;
      }
      setMsg("No match for that code. Copy it again from your other one.");
    } catch (e) {
      setMsg(say(e));
    }
    setBusy(false);
  };
  const paste = async () => {
    setMsg("");
    try {
      const t = await navigator.clipboard.readText();
      setText(t);
      const c = parseCode(t);
      if (c) await connect(c);
      else setMsg("That doesn't look like a sync code. Copy it from your other one first.");
    } catch {
      setMsg("Press and hold in the box, then tap Paste.");
    }
  };
  return (
    <Section title="I have a sync code">
      <Card className="space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-[15px] leading-relaxed text-ink-2">
          <li>Open {BRAND.name} where all your stuff is (your browser).</li>
          <li>Go to Me, then Sync, and copy your code.</li>
          <li>Come back here and paste it.</li>
        </ol>
        <Button full disabled={busy} onClick={paste}>
          {busy ? "Bringing it all over…" : "Paste my code"}
        </Button>
        <Input aria-label="Sync code" placeholder="VEEV-…" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
        {code && !busy && (
          <Button full variant="soft" onClick={() => connect(code)}>
            Connect
          </Button>
        )}
        {msg && <p className="text-sm text-rose">{msg}</p>}
        {vault.profile.onboarded && <p className="text-xs text-ink-3">Anything you&apos;ve already added here gets combined, not erased.</p>}
      </Card>
    </Section>
  );
}

function SyncOn({ code }: { code: string }) {
  const store = useStoreAccess();
  const s = useSyncStatus();
  const installed = useInstalled();
  const [copied, setCopied] = useState(false);
  const [show, setShow] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(showCode(code));
      setCopied(true);
      setTimeout(() => setCopied(false), 4000);
    } catch {
      setShow(true);
    }
  };
  return (
    <>
      <Section>
        <Card className="space-y-4">
          <div className="flex items-center gap-3">
            <RefreshCw size={18} className={s.phase === "error" ? "text-rose" : "text-forest"} />
            <div className="flex-1">
              <div className="font-medium">{s.phase === "error" ? "Waiting to sync" : s.phase === "syncing" ? "Syncing…" : "Sync is on"}</div>
              {s.at && <div className="text-sm text-ink-3">Last synced {new Date(s.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</div>}
            </div>
            <Button size="sm" variant="soft" disabled={s.phase === "syncing"} onClick={() => syncNow(store)}>
              Sync now
            </Button>
          </div>
          {s.message && <p className="text-sm text-ink-2">{s.message}</p>}
        </Card>
      </Section>
      <Section title={installed ? "Your sync code" : "Step 2: connect your home screen app"}>
        <Card className="space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-[15px] leading-relaxed text-ink-2">
            <li>Copy your code.</li>
            <li>Open {BRAND.name} {installed ? "in your browser" : "from your home screen"}.</li>
            <li>Tap &quot;I already have {BRAND.name}&quot;, or go to Me, then Sync.</li>
            <li>Tap &quot;Paste my code&quot;. Done.</li>
          </ol>
          <Button full onClick={copy}>
            {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy my code"}
          </Button>
          {show ? (
            <p className="select-all break-all text-center font-mono text-sm">{showCode(code)}</p>
          ) : (
            <button className="w-full text-center text-sm text-ink-3 underline" onClick={() => setShow(true)}>
              Show my code
            </button>
          )}
          <p className="text-xs text-ink-3">It works like a password. Keep a copy somewhere safe, like your Passwords app, in case you ever lose your phone.</p>
        </Card>
      </Section>
      <Section title="Turn off">
        <Card className="space-y-3">
          <Button full variant="outline" onClick={() => leaveSync(store)}>
            Stop syncing this one
          </Button>
          {confirm ? (
            <>
              <p className="text-sm text-ink-2">This deletes the online copy and stops sync everywhere. What&apos;s already on your phone stays, but photos that haven&apos;t opened on this one yet won&apos;t come over.</p>
              <Button
                full
                variant="danger"
                onClick={async () => {
                  try {
                    await deleteOnlineCopy(store);
                  } catch (e) {
                    setMsg(say(e));
                  }
                }}
              >
                Yes, delete the online copy
              </Button>
            </>
          ) : (
            <Button full variant="ghost" onClick={() => setConfirm(true)}>
              Delete the online copy
            </Button>
          )}
          {msg && <p className="text-sm text-rose">{msg}</p>}
        </Card>
      </Section>
    </>
  );
}
