import { analyzeIntentTool } from "@/lib/agent/tools/analyze-intent";
import { evaluateCandidatesTool } from "@/lib/agent/tools/evaluate-candidates";
import { exploreAnglesTool } from "@/lib/agent/tools/explore-angles";
import { generateCandidatesTool } from "@/lib/agent/tools/generate-candidates";
import { refineCandidatesTool } from "@/lib/agent/tools/refine-candidates";
import { searchExpressionsTool } from "@/lib/agent/tools/search-expressions";
import { toJsonSchema } from "@/lib/agent/schemas";
import type { AgentTool } from "@/lib/agent/types";
import type { ToolSpec } from "@/lib/model/types";

export function createAgentTools(): AgentTool[] {
  return [
    analyzeIntentTool,
    searchExpressionsTool,
    exploreAnglesTool,
    generateCandidatesTool,
    evaluateCandidatesTool,
    refineCandidatesTool,
  ];
}

export function getTool(tools: AgentTool[], name: string): AgentTool | undefined {
  return tools.find((tool) => tool.name === name);
}

export function toolSpecs(tools: AgentTool[]): ToolSpec[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: toJsonSchema(tool.parameters),
  }));
}
