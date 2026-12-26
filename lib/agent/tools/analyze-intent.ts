import { intentAnalysisSchema, toJsonSchema, analyzeIntentArgsSchema, type IntentAnalysisOutput } from "@/lib/agent/schemas";
import { buildIntentMessages } from "@/lib/agent/prompts";
import type { AgentTool, IntentAnalysis } from "@/lib/agent/types";
import { truncate } from "@/lib/text";

export const analyzeIntentTool: AgentTool = {
  name: "analyze_intent",
  description:
    "Analyze the user's brief before writing: literal meaning, emotional core, practical tone guidance, search queries for the expression library, clichés to avoid, and whether the brief truly needs clarification. This is a focused analysis call, not a finished response.",
  parameters: analyzeIntentArgsSchema,
  async execute(rawArgs, ctx) {
    const args = analyzeIntentArgsSchema.parse(rawArgs);
    const output = await ctx.completeJson<IntentAnalysisOutput>({
      schemaName: "intent_analysis",
      schema: intentAnalysisSchema,
      schemaJson: toJsonSchema(intentAnalysisSchema),
      messages: buildIntentMessages(ctx.state.request, args.emphasis),
      temperature: 0.2,
      maxTokens: 2_600,
    });

    const clarificationQuestion = output.clarificationNeeded
      ? output.clarificationQuestion ||
        "Could you add one concrete detail about the person or situation you want to describe?"
      : "";
    const intent: IntentAnalysis = {
      ...output,
      clarificationQuestion,
      searchQueries: output.searchQueries.slice(0, 3),
      themes: output.themes.slice(0, 6),
      avoidCliches: output.avoidCliches.slice(0, 6),
    };
    ctx.state.intent = intent;
    ctx.log.debug("Intent analyzed", {
      clarificationNeeded: intent.clarificationNeeded,
      searchQueries: intent.searchQueries.length,
    });

    return {
      ok: true,
      summary: `Analyzed the brief${intent.clarificationNeeded ? " and found a genuine ambiguity" : ""}. Suggested searches: ${intent.searchQueries.join("; ")}.`,
      data: {
        intent,
        guidance: truncate(intent.toneGuidance, 280),
      },
      meta: {
        clarificationNeeded: intent.clarificationNeeded,
        searchQueries: intent.searchQueries.length,
      },
    };
  },
};
