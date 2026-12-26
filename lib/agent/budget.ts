import type { AgentLimits } from "@/lib/config";
import { SidewaysError } from "@/lib/errors";

export class RunBudget {
  readonly startedAt: number;
  readonly deadlineAt: number;
  iterations = 0;
  toolCalls = 0;
  modelCalls = 0;

  constructor(
    readonly limits: AgentLimits,
    startedAt = Date.now(),
  ) {
    this.startedAt = startedAt;
    this.deadlineAt = startedAt + limits.timeoutMs;
  }

  remainingMs(): number {
    return Math.max(0, this.deadlineAt - Date.now());
  }

  isExpired(): boolean {
    return this.remainingMs() <= 0;
  }

  assertTime(): void {
    if (this.isExpired()) {
      throw new SidewaysError("AGENT_TIMEOUT", `Agent exceeded its ${this.limits.timeoutMs}ms budget`);
    }
  }

  startIteration(): void {
    this.assertTime();
    if (this.iterations >= this.limits.maxIterations) {
      throw new SidewaysError("AGENT_BUDGET_EXCEEDED", "Agent reached its iteration limit");
    }
    this.iterations += 1;
  }

  consumeToolCall(): void {
    if (this.toolCalls >= this.limits.maxToolCalls) {
      throw new SidewaysError("AGENT_BUDGET_EXCEEDED", "Agent reached its tool-call limit");
    }
    this.toolCalls += 1;
  }

  consumeModelCall(): void {
    this.assertTime();
    if (this.modelCalls >= this.limits.maxModelCalls) {
      throw new SidewaysError("AGENT_BUDGET_EXCEEDED", "Agent reached its model-call limit");
    }
    this.modelCalls += 1;
  }

  get exhausted(): boolean {
    return (
      this.iterations >= this.limits.maxIterations ||
      this.toolCalls >= this.limits.maxToolCalls ||
      this.modelCalls >= this.limits.maxModelCalls ||
      this.isExpired()
    );
  }
}
