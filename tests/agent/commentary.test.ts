import { describe, expect, it } from "vitest";
import { sanitizeComparisonText } from "@/lib/agent/commentary";

const LEAKED =
  "I'm fine is a meringue: whip it in at soft peaks and you get glossy peaks; say it three minutes late and you're scraping a sad puddle out of the bowl with a spatula. Timing and pastry. Good. Distinct. Short. Funny. But 'soft peaks' maybe niche. Fine. Good. 42 words. Good.";

const CLEAN =
  "I'm fine is a meringue: whip it in at soft peaks and you get glossy peaks; say it three minutes late and you're scraping a sad puddle out of the bowl with a spatula.";

describe("comparison commentary sanitizer", () => {
  it("removes the exact trailing self-review from the reported bug", () => {
    const result = sanitizeComparisonText(LEAKED);

    expect(result.leaked).toBe(true);
    expect(result.safe).toBe(true);
    expect(result.text).toBe(CLEAN);
    expect(result.text).not.toContain("Good. Distinct");
    expect(result.text).not.toContain("42 words");
    expect(result.text).not.toContain("maybe niche");
    expect(result.removed).toContain("Timing and pastry");
  });

  it("removes similar quality-label and word-count tails", () => {
    const result = sanitizeComparisonText(
      "The car is a filing cabinet with a spoiler. Good. Distinct. 18 words. Maybe too niche.",
    );

    expect(result.safe).toBe(true);
    expect(result.text).toBe("The car is a filing cabinet with a spoiler.");
    expect(result.leaked).toBe(true);
  });

  it("removes a short trailing quality-label run from a shorter line", () => {
    const result = sanitizeComparisonText("He's a human lighthouse. Precise. Original. Strong. Keep.");

    expect(result.text).toBe("He's a human lighthouse.");
    expect(result.leaked).toBe(true);
  });

  it("rejects output made only of commentary", () => {
    const result = sanitizeComparisonText("Good. Distinct. Short. Funny. 42 words. Good.");

    expect(result.leaked).toBe(true);
    expect(result.safe).toBe(false);
    expect(result.text).toBe("");
  });

  it("leaves a clean long-form metaphor untouched", () => {
    const clean =
      "Grief is a house you keep renovating because you cannot bear to leave it empty. Memory is a photocopier: each pass a little softer, a little more certain it remembers the original.";

    const result = sanitizeComparisonText(clean);

    expect(result).toEqual({ text: clean, leaked: false, safe: true, removed: "" });
  });

  it("leaves a legitimate short ending untouched when there is no commentary", () => {
    const clean = "It corners like a shopping trolley with somewhere to be. Not fast. Just committed.";

    const result = sanitizeComparisonText(clean);

    expect(result.text).toBe(clean);
    expect(result.leaked).toBe(false);
  });

  it("does not mistake evaluator vocabulary inside a legitimate long line for a leak", () => {
    const clean =
      "The candidate is a paper boat in a storm, and the restaurant is maybe too niche for a chain but the duck is worth it.";
    const countLine = "He uses 42 words to say goodbye and still leaves the room silent.";

    expect(sanitizeComparisonText(clean)).toMatchObject({ text: clean, leaked: false, safe: true });
    expect(sanitizeComparisonText(countLine)).toMatchObject({ text: countLine, leaked: false, safe: true });
  });

  it("removes a single trailing approval label after a substantial comparison", () => {
    const result = sanitizeComparisonText("He is a filing cabinet with a motivational poster. Good.");

    expect(result.text).toBe("He is a filing cabinet with a motivational poster.");
    expect(result.leaked).toBe(true);
  });

  it("removes a trailing changeNote field from a refined line", () => {
    const result = sanitizeComparisonText(
      "That wave was a suitcase coming around the carousel, and I grabbed the handle just as the tag spun into view. changeNote: 'Trimmed the half-second clause so the reveal lands.'",
    );

    expect(result.text).toBe(
      "That wave was a suitcase coming around the carousel, and I grabbed the handle just as the tag spun into view.",
    );
    expect(result.leaked).toBe(true);
    expect(result.text).not.toContain("changeNote");
  });
});
