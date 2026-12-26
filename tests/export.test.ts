import { describe, expect, it } from "vitest";
import { buildGenerationMarkdown, buildSkillMarkdown } from "@/lib/export";
import { historyEntryFixture } from "@/tests/helpers/history";

describe("generation export", () => {
  it("builds portable Markdown from the selected generation", () => {
    const entry = historyEntryFixture();
    const markdown = buildGenerationMarkdown(entry);

    expect(markdown).toContain("# A line from Sideways");
    expect(markdown).toContain(`**Original thought:** ${entry.thought}`);
    expect(markdown).toContain("**Tone:** Sarcastic · **Length:** Balanced (15–35 words)");
    expect(markdown).toContain(`> ${entry.primary.text}`);
    expect(markdown).toContain(`- ${entry.alternatives[0]!.text}`);
    expect(markdown).toContain("## Creative rationale");
    expect(markdown).toContain(entry.rationale);
    expect(markdown).toContain("_Made with Sideways._");
  });

  it("builds a reusable SKILL.md with frontmatter and the generation examples", () => {
    const entry = historyEntryFixture();
    const skill = buildSkillMarkdown(entry);

    expect(skill).toMatch(/^---\nname: sideways-[a-z0-9-]+\n/);
    expect(skill).toContain(
      "description: Write a sarcastic, balanced comparison",
    );
    expect(skill).toContain("## Purpose");
    expect(skill).toContain("## Reusable instructions");
    expect(skill).toContain("## Tone and length");
    expect(skill).toContain("## Example input");
    expect(skill).toContain("## Example output");
    expect(skill).toContain("## What makes the examples effective");
    expect(skill).toContain(entry.thought);
    expect(skill).toContain(entry.primary.text);
    expect(skill).toContain(entry.alternatives[0]!.text);
    expect(skill).toContain(entry.rationale);
    expect(skill).toContain("_Made with Sideways._");
  });
});
