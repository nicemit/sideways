import type { HistoryEntry } from "@/lib/history";
import { LENGTH_BY_ID, TONE_BY_ID } from "@/lib/domain/options";
import { slugify } from "@/lib/text";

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
  const name = `sideways-${skillSlug(entry.thought)}`;
  const description = `Write a ${tone.label.toLowerCase()}, ${length.label.toLowerCase()} comparison that turns an ordinary thought into an unexpected, memorable line.`;
  const alternativeNotes = entry.alternatives
    .map((alternative) => {
      const note = clean(alternative.explanation);
      return `- ${clean(alternative.text)}${note ? ` — ${note}` : ""}`;
    })
    .join("\n");

  const parts = [
    "---",
    `name: ${name}`,
    `description: ${description}`,
    "---",
    "",
    "# Sideways comparison writer",
    "",
    "## Purpose",
    "",
    "Turn a familiar thought into one specific, surprising comparison that feels discovered rather than assembled. The result should be self-contained, repeatable, and true to the feeling underneath the original thought.",
    "",
    "## Reusable instructions",
    "",
    "1. Start with the literal situation and the feeling underneath it. Know both before choosing a comparison.",
    "2. Pick one concrete, unexpected vehicle from a different domain. The best vehicle feels surprising at first and obvious in hindsight.",
    "3. Map one clear idea to that vehicle. Do not stack metaphors or add a second joke.",
    "4. Put the turn near the end and let the reader complete the connection.",
    "5. Keep the expression self-contained: no setup paragraph, labels, explanation, or commentary inside the line.",
    "6. When producing alternatives, vary the vehicle and sentence shape. Avoid the first obvious comparison, clichés, and near-duplicates.",
    `7. Match the tone: ${tone.guide}`,
    `8. Match the length: ${length.guide} Target ${length.description}.`,
    "",
    "## Tone and length",
    "",
    `- **Tone:** ${tone.label} — ${tone.guide}`,
    `- **Length:** ${length.label} (${length.description}) — ${length.guide}`,
    "",
    "## Example input",
    "",
    quote(entry.thought),
    "",
    "## Example output",
    "",
    "### Primary expression",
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
    "## What makes the examples effective",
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

function skillSlug(thought: string): string {
  const words = slugify(thought).split("-").filter(Boolean);
  const parts: string[] = [];
  for (const word of words) {
    if (parts.length > 0 && [...parts, word].join("-").length > 40) break;
    parts.push(word);
  }
  return parts.join("-") || "comparison-writer";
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
