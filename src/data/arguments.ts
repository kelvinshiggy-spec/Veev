/** Content for the Escalation & Arguments tab. Warm, never shaming. */

export const NO_REPLY_SLIPS = [
  "You don't owe anyone an instant reply. Silence while you calm down is self-respect, not losing.",
  "Not every text needs a comeback. Some only need a breath.",
  "You can say nothing right now and still say everything later, better.",
  "The last word isn't the win. Peace is the win.",
  "Pausing isn't ignoring. Tell them you're pausing, then take your time.",
  "If you're typing fast with your heart racing, that's your sign to put the phone face down.",
  "You can protect the relationship and your dignity at the same time by waiting.",
  "Your feelings are valid. Your first reaction just doesn't get to drive.",
];

export type HeatLevel = { n: number; emoji: string; name: string; feel: string; doThis: string[] };

export const HEAT: HeatLevel[] = [
  {
    n: 1,
    emoji: "🌿",
    name: "Chill",
    feel: "A little annoyed, still thinking clearly.",
    doThis: ["Talk it out. Lead with how you feel, not what they did.", "Use GIVE: gentle, interested, validate, easy manner.", "Ask one curious question before you make your point."],
  },
  {
    n: 2,
    emoji: "🌤️",
    name: "Warm",
    feel: "Getting heated, voice rising a little.",
    doThis: ["Slow your voice down on purpose.", "Repeat back what you heard: \"So you're saying…\"", "Unclench your jaw, drop your shoulders, breathe out longer than in."],
  },
  {
    n: 3,
    emoji: "🔥",
    name: "Hot",
    feel: "Urge to snap, prove a point, or say the mean thing.",
    doThis: ["STOP. Freeze before you answer.", "You don't have to reply yet. Say: \"I need a minute so I say this right.\"", "Cold water on your face or hands."],
  },
  {
    n: 4,
    emoji: "🌋",
    name: "Boiling",
    feel: "Heart racing, can't really hear them anymore.",
    doThis: ["Call a timeout using your script below. Say when you'll be back.", "Go to your calm spot. No texting, no driving.", "TIPP: cold water, 60 seconds of movement, slow breathing."],
  },
  {
    n: 5,
    emoji: "🧊",
    name: "Too much",
    feel: "Everything feels huge and urgent.",
    doThis: ["Say nothing back right now. That's allowed.", "Put the phone down and step away somewhere safe on foot.", "Breathe with Steady, or tap Help at the top if you need real people."],
  },
];

export type ScriptGroup = { who: string; emoji: string; lines: string[] };

export const SCRIPTS: ScriptGroup[] = [
  {
    who: "With my boyfriend",
    emoji: "💗",
    lines: [
      "I love you and I'm getting really upset. I need 20 minutes. I'm not leaving, I'm coming back to talk.",
      "I want to understand you. Can you say that again a little slower?",
      "I feel scared when we fight. Can you tell me we're okay, even while we disagree?",
      "You don't have to fix it. I just need you to hear me for a sec.",
      "I think we both want the same thing. Can we be on the same team about this?",
      "I said that in a way I don't like. Let me try again.",
    ],
  },
  {
    who: "With family",
    emoji: "🏡",
    lines: [
      "I know you care about me. I need a little time to think before I answer.",
      "I hear that you're worried. Here's what I need from you right now…",
      "Can we talk about this later today when we're both calmer?",
      "I'm not trying to be rude. I'm trying not to say something I'll regret.",
    ],
  },
  {
    who: "With friends",
    emoji: "👯‍♀️",
    lines: [
      "That kind of hurt, and I want to talk about it when I'm less in my feelings.",
      "I value us too much to fight over text. Can we call later?",
      "I might be reading this wrong. What did you mean?",
    ],
  },
  {
    who: "Over text",
    emoji: "📱",
    lines: [
      "I saw this. I want to reply when I'm calm, so give me a bit. 🤍",
      "Not ignoring you, just taking a breather. Talk tonight?",
      "Can we talk about this in person instead of text?",
    ],
  },
];

export const SWAPS: { heat: string; cool: string }[] = [
  { heat: "You always…", cool: "Sometimes when ___ happens, I feel…" },
  { heat: "You never…", cool: "I'd really love it if you…" },
  { heat: "Whatever. Fine.", cool: "I'm not okay yet. Can we come back to this?" },
  { heat: "You don't care about me.", cool: "I'm feeling scared you don't care. Can you help me feel safe?" },
  { heat: "I'm done.", cool: "I'm overwhelmed and I need a break. I'm not going anywhere." },
  { heat: "Why are you like this?", cool: "Help me understand what's going on for you." },
  { heat: "Calm down.", cool: "Let's both take a breath." },
];

export const DBT_QUICK: { id: string; name: string; emoji: string; line: string }[] = [
  { id: "stop", name: "STOP", emoji: "✋", line: "Stop, take a step back, observe, proceed mindfully." },
  { id: "give", name: "GIVE", emoji: "🤍", line: "Gentle, interested, validate, easy manner. Keeps it warm." },
  { id: "dear-man", name: "DEAR MAN", emoji: "💬", line: "Describe, express, assert, reinforce. Ask for what you need." },
  { id: "fast", name: "FAST", emoji: "👑", line: "Fair, no extra apologies, stick to values, truthful." },
  { id: "check-the-facts", name: "Check the Facts", emoji: "🔍", line: "Is it really what my mind says it is?" },
  { id: "tipp", name: "TIPP", emoji: "🧊", line: "Cold water, movement, slow breath. Fast cool-down." },
];

export type LoveLesson = { title: string; emoji: string; body: string };

export const LOVE_LESSONS: LoveLesson[] = [
  { title: "A pause isn't goodbye", emoji: "🕊️", body: "When someone needs space, it usually means they want to come back calmer, not that they're leaving. You can feel the fear and still trust the pause." },
  { title: "Love is a team sport", emoji: "🤝", body: "In a disagreement it's not you vs. them. It's both of you vs. the problem. Say \"we\" more than \"you.\"" },
  { title: "Soft start, soft landing", emoji: "🌸", body: "How a hard talk starts is usually how it ends. Start with a feeling and a wish: \"I felt lonely today and I'd love some time with you.\"" },
  { title: "Validation is magic", emoji: "✨", body: "You don't have to agree to say \"that makes sense.\" Feeling understood calms people down faster than being right." },
  { title: "Repair is the real flex", emoji: "💐", body: "Every couple fights. Strong couples repair. A sincere \"I'm sorry I said that, I love you\" builds more trust than never fighting." },
  { title: "Notice the good out loud", emoji: "🌞", body: "Try to give five kind words for every critical one. Thank them for small things. Love grows where it's watered." },
  { title: "Ask, don't test", emoji: "💌", body: "Instead of waiting to see if they notice, just ask: \"Can you hug me? I'm feeling insecure.\" Asking is brave and so attractive." },
  { title: "Be your own soft place", emoji: "🛁", body: "Talk to yourself the way you'd talk to Cookies and Codie. Gentle voice, no name-calling. You deserve your own kindness first." },
  { title: "Your feelings are messengers", emoji: "💭", body: "Anger often covers hurt or fear. Ask yourself, \"What am I really feeling under this?\" Then share that softer feeling." },
  { title: "Boundaries are love too", emoji: "👑", body: "Saying \"I need a break\" or \"please don't talk to me like that\" protects the relationship. Healthy love has room for both of you." },
];

export const LOVE_VERSE = {
  ref: "1 Corinthians 13:4–5 (WEB)",
  text: "Love is patient and is kind; love doesn't envy. Love doesn't brag, is not proud, doesn't behave itself inappropriately, doesn't seek its own way, is not provoked, takes no account of evil.",
};

export const SELF_LOVE = [
  "I can have big feelings and still be a good person.",
  "I'm allowed to take my time.",
  "Messing up doesn't cancel out how much I care.",
  "I am worthy of love on my calm days and my hard days.",
  "I'm learning, and learning is beautiful.",
];

export const REPAIR_STEPS = [
  { step: "Own it", line: "\"I'm sorry I said ___. That wasn't fair to you.\"" },
  { step: "Name the feeling", line: "\"I was feeling scared and hurt, and it came out sharp.\"" },
  { step: "Validate them", line: "\"I get why that hurt you.\"" },
  { step: "Say what's next", line: "\"Next time I'll take a break before I get there.\"" },
  { step: "Reconnect", line: "A hug, a walk, a snack together. Something warm." },
];
