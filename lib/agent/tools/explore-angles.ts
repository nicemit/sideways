import { buildAnglesMessages } from "@/lib/agent/prompts";
import { creativeAnglesSchema, exploreAnglesArgsSchema, toJsonSchema } from "@/lib/agent/schemas";
import type { AgentTool, CreativeAngle } from "@/lib/agent/types";
import { normalizeText } from "@/lib/text";
import { z } from "zod";

type AnglesOutput = z.infer<typeof creativeAnglesSchema>;

export const exploreAnglesTool: AgentTool = {
  name: "explore_angles",
  description:
    "Brainstorm distinct conceptual territories (domains and specific vehicles) for the comparison. Returns angle ids the generator can use. Use this when the obvious metaphors for the subject feel stale, or when you need a fresh direction before generating.",
  parameters: exploreAnglesArgsSchema,
  async execute(rawArgs, ctx) {
    const args = exploreAnglesArgsSchema.parse(rawArgs);
    if (ctx.state.angles.length >= 16) {
      return {
        ok: true,
        summary: "Enough conceptual angles are already available; use generate_candidates instead.",
        data: { angles: ctx.state.angles.slice(-args.count), note: "Angle cap reached." },
        meta: { angles: 0 },
      };
    }

    const output = await ctx.completeJson<AnglesOutput>({
      schemaName: "creative_angles",
      schema: creativeAnglesSchema,
      schemaJson: toJsonSchema(creativeAnglesSchema),
      messages: buildAnglesMessages({
        request: ctx.state.request,
        intent: ctx.state.intent,
        direction: args.direction,
        count: args.count,
        existingAngles: ctx.state.angles,
      }),
      temperature: 0.95,
      maxTokens: 4_000,
    });

    const seen = new Set(ctx.state.angles.map((angle) => normalizeText(angle.domain)));
    const angles: CreativeAngle[] = [];
    for (const draft of output.angles) {
      const domainKey = normalizeText(draft.domain);
      if (seen.has(domainKey)) continue;
      seen.add(domainKey);
      const angle: CreativeAngle = {
        id: ctx.newId("angle"),
        domain: draft.domain,
        vehicle: draft.vehicle,
        rationale: draft.rationale,
        exampleSetup: draft.exampleSetup,
        createdAt: Date.now(),
      };
      ctx.state.angles.push(angle);
      angles.push(angle);
      if (angles.length >= args.count || ctx.state.angles.length >= 16) break;
    }

    if (angles.length === 0) {
      return {
        ok: false,
        summary: "No new angles were returned; every domain repeated one already explored.",
        error: {
          code: "NO_NEW_ANGLES",
          message: "Try a different direction or proceed directly to generate_candidates.",
        },
      };
    }

    return {
      ok: true,
      summary: `Explored ${angles.length} new conceptual angle${angles.length === 1 ? "" : "s"} (${angles.map((angle) => angle.domain).join(", ")}).`,
      data: { angles },
      meta: { angles: angles.length },
    };
  },
};
