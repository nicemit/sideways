import type { HistoryEntry } from "@/lib/history";
import { LENGTH_BY_ID, TONE_BY_ID } from "@/lib/domain/options";

export function buildGenerationMarkdown(entry: HistoryEntry): string {
  const tone = TONE_BY_ID[entry.tone];
  const length = LENGTH_BY_ID[entry.length];
  const rationale = clean(entry.rationale || entry.primary.explanation);

  const parts = [
    "# A line from Sideways",
    "",
    `**Original thought:** ${clean(entry.thought)}`,
    "",
    `**Tone:** ${tone.label} · **Length:** ${length.label} (${length.description})`,
    "",
    "## The one",
    "",
    quote(entry.primary.text),
  ];

  if (entry.alternatives.length > 0) {
    parts.push(
      "",
      "## Also considered",
      "",
      ...entry.alternatives.map((alternative) => `- ${clean(alternative.text)}`),
    );
  }

  if (rationale) {
    parts.push("", "## Creative rationale", "", rationale);
  }

  parts.push("", "---", "", "_Made with Sideways._");
  return parts.join("\n");
}

export function buildSkillMarkdown(entry: HistoryEntry): string {
  const tone = TONE_BY_ID[entry.tone];
  const length = LENGTH_BY_ID[entry.length];
  const rationale = clean(entry.rationale || entry.primary.explanation);
  const alternativeNotes = entry.alternatives
    .map((alternative) => {
      const note = clean(alternative.explanation);
      return `- ${clean(alternative.text)}${note ? ` — ${note}` : ""}`;
    })
    .join("\n");

  const parts = [
    "---",
    "name: sideways",
    "description: Write Sideways-style comparisons: unexpected, concrete, memorable lines that make an ordinary thought land sharper, funnier, or from a different angle. Use when the user wants a simile, metaphor, analogy, or one-liner that sounds fresh and stays true to the feeling underneath.",
    "---",
    "",
    "# Sideways",
    "",
    "## What this skill does",
    "",
    "Turn a plain thought, feeling, opinion, or situation into one specific, surprising comparison that feels discovered rather than assembled. The result should be self-contained, repeatable, and true to the feeling underneath the original thought.",
    "",
    "## When to use",
    "",
    "- The user wants a thought rephrased so it lands harder: sharper, funnier, cooler, or from a different angle.",
    "- The user asks for a simile, metaphor, analogy, one-liner, caption, roast, or memorable way to say something.",
    "- The user mentions \"say it sideways\" or wants a line worth repeating.",
    "",
    "## Workflow",
    "",
    "1. Start with the literal situation and the feeling underneath it. Know both before choosing a comparison.",
    "2. Pick one concrete, unexpected vehicle from a different domain. The best vehicle feels surprising at first and obvious in hindsight.",
    "3. Map one clear idea to that vehicle. Do not stack metaphors or add a second joke.",
    "4. Put the turn near the end and let the reader complete the connection.",
    "5. Keep the expression self-contained: no setup paragraph, labels, explanation, or commentary inside the line.",
    "6. When producing alternatives, vary the vehicle and sentence shape. Avoid the first obvious comparison, clichés, and near-duplicates.",
    "7. Return the strongest line first. Put any explanation or creative rationale outside the comparison text.",
    "",
    "## Output contract",
    "",
    "- Give one primary comparison as plain text on its own line.",
    "- If the user asked for alternatives, list up to three extra lines below it.",
    "- Never include scores, labels, word counts, self-evaluation, or notes such as \"Good. Distinct.\" inside a line.",
    "- Keep each line standalone so it survives being copied or screenshotted out of context.",
    "",
    "## Tone and length",
    "",
    `- **Example tone:** ${tone.label} — ${tone.guide}`,
    `- **Example length:** ${length.label} (${length.description}) — ${length.guide}`,
    "- Adapt tone and length to the user's request when they ask for something else.",
    "",
    "## Worked example",
    "",
    "### Input",
    "",
    quote(entry.thought),
    "",
    "### Primary line",
    "",
    quote(entry.primary.text),
  ];

  if (entry.alternatives.length > 0) {
    parts.push(
      "",
      "### Alternatives",
      "",
      ...entry.alternatives.map((alternative) => quote(alternative.text)),
    );
  }

  parts.push(
    "",
    "## Why it works",
    "",
    rationale ||
      "The examples work by pairing a familiar feeling with a concrete, unexpected image, then letting recognition do the work without explanation.",
  );

  if (alternativeNotes) {
    parts.push(
      "",
      "The alternatives apply the same principle with different vehicles:",
      "",
      alternativeNotes,
    );
  }

  parts.push("", "---", "", "_Made with Sideways._");
  return parts.join("\n");
}

function clean(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function quote(value: string): string {
  const text = clean(value);
  return text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}
