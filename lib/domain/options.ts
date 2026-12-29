export const TONE_IDS = [
  "funny",
  "dark",
  "clever",
  "poetic",
  "sarcastic",
  "savage",
  "absurd",
  "intelligent",
  "warm",
] as const;

export type Tone = (typeof TONE_IDS)[number];

export interface Choice<T extends string> {
  id: T;
  label: string;
  description: string;
  /** Additional guidance sent to the model. */
  guide: string;
}

export const TONES: ReadonlyArray<Choice<Tone>> = [
  {
    id: "funny",
    label: "Funny",
    description: "Unexpected, clean, quotable",
    guide:
      "Build to a real punchline. Use a surprising but coherent comparison, not a random quirk. Avoid puns unless the pun is excellent.",
  },
  {
    id: "dark",
    label: "Dark",
    description: "Mordant, dry, a little doomed",
    guide:
      "Use black humor with restraint. The joke comes from clear-eyed truth, not shock for its own sake. Never punch down.",
  },
  {
    id: "clever",
    label: "Clever",
    description: "A neat twist of logic",
    guide:
      "Reward the reader with a double meaning, a reversal, or an insight that snaps into place. Precision matters more than decoration.",
  },
  {
    id: "poetic",
    label: "Poetic",
    description: "Concrete, rhythmic imagery",
    guide:
      "Use sensory, specific images and a musical rhythm. Avoid greeting-card abstraction and tired nature metaphors.",
  },
  {
    id: "sarcastic",
    label: "Sarcastic",
    description: "Dry, arch, implied eye-roll",
    guide:
      "Let the criticism arrive sideways. Understatement and deadpan delivery beat exclamation marks. Keep it pointed, not cruel.",
  },
  {
    id: "savage",
    label: "Savage",
    description: "Incisive, funny, no mercy",
    guide:
      "Be sharp and incisive, but keep the wit in control. Attack behavior and situations, never protected traits or identity.",
  },
  {
    id: "absurd",
    label: "Absurd",
    description: "Deadpan surrealism",
    guide:
      "Commit to an internally logical but ridiculous premise. Use concrete mundane detail to make the absurdity land.",
  },
  {
    id: "intelligent",
    label: "Intelligent",
    description: "Precise, illuminating, well-read",
    guide:
      "Use an idea from science, history, craft, or philosophy accurately. Make the comparison genuinely clarifying, not name-droppy.",
  },
  {
    id: "warm",
    label: "Warm",
    description: "Affectionate, human, generous",
    guide:
      "Make the reader feel seen. Use tenderness and gentle humor without becoming saccharine or generic.",
  },
];

export const CONTEXT_IDS = [
  "workplace",
  "dating",
  "social",
  "family",
  "creative",
  "storytelling",
  "everyday",
  "professional",
] as const;

export type Context = (typeof CONTEXT_IDS)[number];

export const CONTEXTS: ReadonlyArray<Choice<Context>> = [
  {
    id: "workplace",
    label: "Work & career",
    description: "Meetings, managers, burnout",
    guide: "Write for colleagues or friends talking about work. Office detail is welcome, corporate jargon is not.",
  },
  {
    id: "dating",
    label: "Dating & romance",
    description: "Crushes, exes, situationships",
    guide: "Write for a dating profile, a text, or friends dissecting a relationship. Avoid pickup-artist clichés.",
  },
  {
    id: "social",
    label: "Social media",
    description: "Captions, posts, replies",
    guide: "Aim for a line that survives being screenshotted. Make it punchy and immediately legible out of context.",
  },
  {
    id: "family",
    label: "Family & friends",
    description: "Dinner tables and group chats",
    guide: "Write for people who know each other well. Affection and old grievances can share the same sentence.",
  },
  {
    id: "creative",
    label: "Creative writing",
    description: "Prose, poetry, character work",
    guide: "Favor fresh language and image over joke structure. The line should belong in a real piece of writing.",
  },
  {
    id: "storytelling",
    label: "Storytelling",
    description: "Performance and spoken word",
    guide: "Write for the ear. Use cadence, pauses, and a clear turn. The comparison should be easy to say aloud.",
  },
  {
    id: "everyday",
    label: "Everyday life",
    description: "Errands, habits, small talk",
    guide: "Find the extraordinary inside an ordinary detail. Keep it conversational and unpretentious.",
  },
  {
    id: "professional",
    label: "Professional",
    description: "Presentations, feedback, reports",
    guide: "Keep it polished, original, and safe for a work setting. Insight over insult; wit is optional.",
  },
];

export const EFFECT_IDS = ["laugh", "think", "roast", "picture", "impress", "persuade"] as const;

export type Effect = (typeof EFFECT_IDS)[number];

export const EFFECTS: ReadonlyArray<Choice<Effect>> = [
  {
    id: "laugh",
    label: "Make them laugh",
    description: "A line worth repeating",
    guide: "Prioritize surprise and timing. Laughter is the test, but do not sacrifice truth for a cheap gag.",
  },
  {
    id: "think",
    label: "Make them think",
    description: "Reframe what they know",
    guide: "Deliver a fresh frame or a quiet reversal. Leave the reader with something to turn over.",
  },
  {
    id: "roast",
    label: "Land a roast",
    description: "Pointed but playful",
    guide: "Aim at behavior, taste, or situation. The target should laugh before they wince. No slurs or body-shaming.",
  },
  {
    id: "picture",
    label: "Paint a picture",
    description: "Make it vivid",
    guide: "Give the reader one concrete image they can see. Prefer a clean visual over a pile of adjectives.",
  },
  {
    id: "impress",
    label: "Sound impressive",
    description: "Smart without trying hard",
    guide: "Be concise, exact, and genuinely insightful. Avoid thesaurus fog and borrowed profundity.",
  },
  {
    id: "persuade",
    label: "Win them over",
    description: "Make the point stick",
    guide: "Use the comparison as an argument: make the abstract stakes concrete and the conclusion feel inevitable.",
  },
];

export const TONE_BY_ID = Object.fromEntries(TONES.map((tone) => [tone.id, tone])) as Record<Tone, Choice<Tone>>;
export const CONTEXT_BY_ID = Object.fromEntries(CONTEXTS.map((context) => [context.id, context])) as Record<
  Context,
  Choice<Context>
>;
export const EFFECT_BY_ID = Object.fromEntries(EFFECTS.map((effect) => [effect.id, effect])) as Record<
  Effect,
  Choice<Effect>
>;

export const LENGTH_IDS = ["very-short", "short", "balanced", "long", "very-long"] as const;

export type ExpressionLength = (typeof LENGTH_IDS)[number];

export const LENGTHS: ReadonlyArray<Choice<ExpressionLength>> = [
  {
    id: "very-short",
    label: "Very short",
    description: "3–8 words",
    guide:
      "Make every word carry weight. A fragment or one-liner is welcome; do not pad just to reach the range.",
  },
  {
    id: "short",
    label: "Short",
    description: "8–18 words",
    guide: "Use one sharp image or turn; cut any setup that does not earn its place.",
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "15–35 words",
    guide: "Leave room for a specific image and a clear payoff, then stop.",
  },
  {
    id: "long",
    label: "Long",
    description: "30–60 words",
    guide: "Build one or two sentences; keep every clause working and avoid padding.",
  },
  {
    id: "very-long",
    label: "Very long",
    description: "50–100 words",
    guide:
      "Use a fuller scene or extended comparison, but stay focused; length must never replace precision.",
  },
];

export const LENGTH_BY_ID = Object.fromEntries(
  LENGTHS.map((length) => [length.id, length]),
) as Record<ExpressionLength, Choice<ExpressionLength>>;

/**
 * House defaults used by the streamlined drafting desk. The UI no longer asks
 * for tone, setting, effect, or length; the API applies these values unless a
 * caller supplies explicit overrides (for example, older clients/tests).
 */
export const DEFAULT_GENERATION: {
  tone: Tone;
  context: Context;
  effect: Effect;
  length: ExpressionLength;
} = {
  tone: "sarcastic",
  context: "everyday",
  effect: "laugh",
  length: "short",
};

export const COMPARISON_KINDS = ["simile", "metaphor", "analogy", "one-liner"] as const;
export type ComparisonKind = (typeof COMPARISON_KINDS)[number];

export const COMPARISON_KIND_LABELS: Record<ComparisonKind, string> = {
  simile: "Simile",
  metaphor: "Metaphor",
  analogy: "Analogy",
  "one-liner": "One-liner",
};

export const GENERATION_SOURCES = ["generated", "retrieved", "adapted"] as const;
export type GenerationSource = (typeof GENERATION_SOURCES)[number];

export const SOURCE_LABELS: Record<GenerationSource, string> = {
  generated: "Fresh ink",
  retrieved: "From the vault",
  adapted: "Vault remix",
};

const DEFAULT_EFFECT_BY_TONE: Record<Tone, Effect> = {
  funny: "laugh",
  dark: "laugh",
  clever: "think",
  poetic: "picture",
  sarcastic: "laugh",
  savage: "roast",
  absurd: "laugh",
  intelligent: "think",
  warm: "think",
};

/** Used by the UI when the user has not opened the effect controls. */
export function defaultEffectForTone(tone: Tone): Effect {
  return DEFAULT_EFFECT_BY_TONE[tone];
}
