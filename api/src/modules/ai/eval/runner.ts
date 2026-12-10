import { runToolLoop } from "../ai.loop";
import { buildMessages } from "../ai.prompt";
import { ProposalStore } from "../ai.proposals";
import { type AiReply, buildReply } from "../ai.response";
import type { ModelClient } from "../model/model-client";
import type { TokenUsage } from "../model/model-client";
import { toolsFor } from "../tools/registry";
import type { ToolActor } from "../ai.types";
import type { ToolDefinition } from "../tools/tool";
import type { EvalCase } from "./cases";

// Chạy MỘT ca eval qua đúng vòng lặp + bộ tool theo vai trò + dựng câu trả lời của /ask. `tools` thay
// được (eval mock dùng tool giả; eval thật dùng bộ tool thật trên DB seed).
export type EvalRunOptions = {
  client: ModelClient;
  now: Date;
  userId: number;
  tools?: (audience: "guest" | "customer") => readonly ToolDefinition[];
  proposals?: ProposalStore;
};

export type EvalRunResult = {
  runs: Awaited<ReturnType<typeof runToolLoop>>["runs"];
  reply: AiReply;
  usage: TokenUsage;
  rounds: number;
};

export const runEvalCase = async (c: EvalCase, opts: EvalRunOptions): Promise<EvalRunResult> => {
  const actor: ToolActor =
    c.role === "customer" ? { kind: "customer", userId: opts.userId } : { kind: "guest" };
  const outcome = await runToolLoop({
    client: opts.client,
    tools: (opts.tools ?? toolsFor)(c.role),
    messages: buildMessages([{ role: "user", text: c.input }], c.role, opts.now),
    ctx: {
      actor,
      now: opts.now,
      proposals: opts.proposals ?? new ProposalStore(),
      turn: { cardIssued: false },
    },
  });
  return {
    runs: outcome.runs,
    reply: buildReply(outcome),
    usage: outcome.usage,
    rounds: outcome.rounds,
  };
};
