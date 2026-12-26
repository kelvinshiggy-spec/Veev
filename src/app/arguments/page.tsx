"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, Copy, Heart, MessageCircle, RefreshCw, Shuffle } from "lucide-react";
import { useStore } from "@/lib/store";
import { Button, Card, Input, Label, Notice, PageHeader, Section } from "@/components/ui";
import { useCompanionName } from "@/components/companion-name";
import { cx, dayKey, daysBetween } from "@/lib/util";
import type { TimeoutPlan } from "@/lib/types";
import { DBT_QUICK, HEAT, LOVE_LESSONS, LOVE_VERSE, NO_REPLY_SLIPS, REPAIR_STEPS, SCRIPTS, SELF_LOVE, SWAPS } from "@/data/arguments";

const DEFAULT_PLAN: TimeoutPlan = {
  phrase: "I love you and I'm getting really upset. I need a little break. I'm not leaving, I'll come back and we'll talk.",
  spot: "My room with Cookies and Codie",
  minutes: 20,
  soothe: "Cold water on my face, a playlist, slow breathing",
};

function CopyLine({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="card flex w-full items-start gap-3 !p-4 text-left hover:border-gold"
    >
      <span className="flex-1 font-serif text-[17px] leading-snug">“{text}”</span>
      <span className="mt-1 shrink-0 text-ink-3">{done ? <Check size={15} className="text-forest" /> : <Copy size={15} />}</span>
    </button>
  );
}

export default function Arguments() {
  const { vault, update } = useStore();
  const cn = useCompanionName();
  const day = daysBetween("2024-01-01", dayKey());
  const [slip, setSlip] = useState(day % NO_REPLY_SLIPS.length);
  const [heat, setHeat] = useState<number | null>(null);
  const [who, setWho] = useState(0);
  const [lesson, setLesson] = useState(day % LOVE_LESSONS.length);
  const saved = vault.profile.timeoutPlan;
  const [plan, setPlan] = useState<TimeoutPlan>(saved ?? DEFAULT_PLAN);
  const [editing, setEditing] = useState(!saved);
  const level = HEAT.find((h) => h.n === heat);
  const L = LOVE_LESSONS[lesson];

  const savePlan = () => {
    update((v) => ({ ...v, profile: { ...v.profile, timeoutPlan: plan } }));
    setEditing(false);
  };

  return (
    <div className="fade-in">
      <PageHeader
        back="/clarity"
        eyebrow="Escalation & arguments"
        title="Main character energy, calm edition 💅"
        subtitle="How to cool things down with the people you love, and remember you never have to clap back right away."
      />

      {/* You don't have to say something back */}
      <Card className="glow">
        <div className="eyebrow">Permission slip</div>
        <div className="mt-1 font-serif text-[26px] leading-tight">You don&apos;t always have to say something back.</div>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{NO_REPLY_SLIPS[slip]}</p>
        <button type="button" onClick={() => setSlip((slip + 1) % NO_REPLY_SLIPS.length)} className="mt-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink">
          <Shuffle size={14} /> Another one
        </button>
      </Card>

      {/* Heat check */}
      <Section title="How hot is it right now?" className="mt-6">
        <div className="grid grid-cols-5 gap-2">
          {HEAT.map((h) => (
            <button
              key={h.n}
              type="button"
              aria-pressed={heat === h.n}
              onClick={() => setHeat(h.n)}
              className={cx("rounded-2xl border p-2 text-center transition", heat === h.n ? "border-forest bg-forest text-on-forest" : "border-line bg-surface hover:border-gold")}
            >
              <div className="text-2xl">{h.emoji}</div>
              <div className="mt-1 text-[11px] font-medium">{h.name}</div>
            </button>
          ))}
        </div>
        {level ? (
          <Card className="fade-in mt-3">
            <div className="text-sm text-ink-3">{level.feel}</div>
            <ul className="mt-2 space-y-1.5 text-[15px] text-ink-2">
              {level.doThis.map((d) => (
                <li key={d}>· {d}</li>
              ))}
            </ul>
            {level.n >= 3 && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button size="sm" href="/steady/argument">
                  Pause with me
                </Button>
                <Button size="sm" variant="soft" href="/regulate">
                  Cool down
                </Button>
              </div>
            )}
          </Card>
        ) : (
          <p className="mt-2 text-sm text-ink-3">Tap one. Every level has its own move.</p>
        )}
      </Section>

      {/* Timeout plan */}
      <Section title="My timeout plan" className="mt-6">
        <Notice tone="forest">A timeout is a pause, not a goodbye. You say you&apos;re coming back, and then you do. That&apos;s what makes it feel safe for both of you.</Notice>
        {editing ? (
          <Card className="mt-3 space-y-3">
            <div>
              <Label>What I&apos;ll say</Label>
              <Input value={plan.phrase} onChange={(e) => setPlan({ ...plan, phrase: e.target.value })} />
            </div>
            <div>
              <Label>Where I&apos;ll go (on foot, not the car)</Label>
              <Input value={plan.spot} onChange={(e) => setPlan({ ...plan, spot: e.target.value })} />
            </div>
            <div>
              <Label>How long before I come back</Label>
              <div className="flex gap-2">
                {[10, 20, 30, 45].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPlan({ ...plan, minutes: m })}
                    className={cx("flex-1 rounded-full border py-2 text-sm", plan.minutes === m ? "border-forest bg-forest text-on-forest" : "border-line bg-surface")}
                  >
                    {m} min
                  </button>
                ))}
              </div>
            </div>
            <div>
              <Label>What calms me down</Label>
              <Input value={plan.soothe} onChange={(e) => setPlan({ ...plan, soothe: e.target.value })} />
            </div>
            <Button full onClick={savePlan}>
              <Check size={15} /> Save my plan
            </Button>
          </Card>
        ) : (
          <Card className="mt-3 space-y-3 text-[15px]">
            <p className="font-serif text-lg leading-snug">“{plan.phrase}”</p>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div>
                <div className="text-xs text-ink-3">Go to</div>
                {plan.spot}
              </div>
              <div>
                <div className="text-xs text-ink-3">Back in</div>
                {plan.minutes} minutes
              </div>
              <div>
                <div className="text-xs text-ink-3">Calm with</div>
                {plan.soothe}
              </div>
            </div>
            <p className="text-sm text-ink-3">When the time is up, come back and start soft: &ldquo;Thanks for waiting. I&apos;m ready to listen.&rdquo;</p>
            <button type="button" onClick={() => setEditing(true)} className="text-sm text-ink-3 underline">
              Edit my plan
            </button>
          </Card>
        )}
        <p className="mt-2 text-xs text-ink-3">Tip: share this plan with your boyfriend on a calm day, so you both know a timeout means &ldquo;I&apos;m coming back.&rdquo;</p>
      </Section>

      {/* Scripts */}
      <Section title="Say this instead" className="mt-6">
        <div className="mb-3 flex flex-wrap gap-2">
          {SCRIPTS.map((g, i) => (
            <button
              key={g.who}
              type="button"
              onClick={() => setWho(i)}
              className={cx("rounded-full border px-3.5 py-2 text-sm", who === i ? "border-forest bg-forest text-on-forest" : "border-line bg-surface text-ink-2 hover:border-gold")}
            >
              {g.emoji} {g.who}
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {SCRIPTS[who].lines.map((l) => (
            <CopyLine key={l} text={l} />
          ))}
        </div>
        <p className="mt-2 text-xs text-ink-3">Tap one to copy it.</p>
      </Section>

      {/* Swaps */}
      <Section title="Heating words vs. cooling words" className="mt-6">
        <Card className="divide-y divide-line !p-0">
          {SWAPS.map((s) => (
            <div key={s.heat} className="grid grid-cols-2 gap-3 px-4 py-3 text-sm">
              <span className="text-ink-3 line-through decoration-rose/60">{s.heat}</span>
              <span className="text-ink">{s.cool}</span>
            </div>
          ))}
        </Card>
      </Section>

      {/* DBT */}
      <Section title="DBT skills for hard talks" action={<Link href="/dbt" className="text-xs text-ink-3">Full toolkit</Link>} className="mt-6">
        <div className="grid grid-cols-2 gap-2">
          {DBT_QUICK.map((d) => (
            <Link key={d.id} href="/dbt" className="card block !p-4 hover:border-gold">
              <div className="text-xl">{d.emoji}</div>
              <div className="mt-1 font-medium">{d.name}</div>
              <div className="mt-0.5 text-xs leading-snug text-ink-3">{d.line}</div>
            </Link>
          ))}
        </div>
      </Section>

      {/* Repair */}
      <Section title="After a fight: repair" className="mt-6">
        <Card className="space-y-3">
          {REPAIR_STEPS.map((r, i) => (
            <div key={r.step} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-forest-soft text-sm text-forest">{i + 1}</span>
              <div>
                <div className="font-medium">{r.step}</div>
                <div className="text-sm text-ink-2">{r.line}</div>
              </div>
            </div>
          ))}
          <p className="text-sm text-ink-3">Repair goes both ways. You deserve an apology too when you&apos;ve been hurt.</p>
        </Card>
      </Section>

      {/* Love */}
      <Section title="Love lessons 💞" className="mt-6">
        <Card className="glow">
          <div className="text-3xl">{L.emoji}</div>
          <div className="mt-2 font-serif text-[24px] leading-tight">{L.title}</div>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{L.body}</p>
          <button type="button" onClick={() => setLesson((lesson + 1) % LOVE_LESSONS.length)} className="mt-3 inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink">
            <RefreshCw size={14} /> Next lesson
          </button>
        </Card>

        {vault.settings.faith && (
          <Card className="mt-3">
            <div className="eyebrow">What love looks like</div>
            <p className="mt-2 font-serif text-lg leading-snug">&ldquo;{LOVE_VERSE.text}&rdquo;</p>
            <div className="mt-2 text-xs text-ink-3">{LOVE_VERSE.ref}</div>
          </Card>
        )}

        <Card className="mt-3">
          <div className="eyebrow">Love yourself through it</div>
          <ul className="mt-2 space-y-1.5 text-[15px] text-ink-2">
            {SELF_LOVE.map((s) => (
              <li key={s} className="flex gap-2">
                <Heart size={14} className="mt-1 shrink-0 text-gold" /> {s}
              </li>
            ))}
          </ul>
        </Card>
      </Section>

      <div className="mt-6 grid grid-cols-2 gap-2">
        <Button variant="soft" href="/voice?topic=argument">
          <MessageCircle size={15} /> Talk it out with {cn}
        </Button>
        <Button variant="soft" href="/clarity/send">
          Rewrite a text
        </Button>
      </div>
      <p className="mt-6 text-center text-xs text-ink-3">If an argument ever makes you feel unsafe, tap Help at the top. It works without internet.</p>
    </div>
  );
}
