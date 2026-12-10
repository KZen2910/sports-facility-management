import type Anthropic from "@anthropic-ai/sdk";
import {
  AI_EFFORT,
  AI_MAX_MODEL_CALLS,
  AI_MAX_TOKENS,
  AI_MAX_TOOL_CALLS,
  AI_MODEL,
  AI_TOOL_LIMIT_MESSAGE,
  AI_TURN_TIMEOUT_MS,
} from "./ai.config";
import { systemBlocks } from "./ai.prompt";
import { toUpstreamError } from "./model/anthropic";
import {
  AiUpstreamError,
  type ModelClient,
  type ModelRequest,
  type TokenUsage,
  type UpstreamCode,
  addUsage,
  emptyUsage,
  usageOf,
} from "./model/model-client";
import { type ToolRun, executeTool, toAnthropicTools } from "./tools/registry";
import type { ToolContext, ToolDefinition } from "./tools/tool";

// Vòng lặp tool THỦ CÔNG trên Messages API (design ai-assistant 2.9, 3.2, ADR-0023). Thuần: nhận
// ModelClient nên test và eval CI dùng mô hình giả.
//
// Quy tắc với Claude Haiku 5.5 (thinking adaptive bật sẵn):
//  - đọc block theo `type`, không theo vị trí (response có thể mở đầu bằng `thinking`);
//  - khi stop_reason là tool_use, đẩy NGUYÊN `response.content` (kể cả thinking, kể cả khi text rỗng) vào
//    message assistant, rồi trả MỌI tool_result trong MỘT user message;
//  - không gửi temperature, top_p, top_k, budget_tokens, không prefill assistant.

export type LoopParams = {
  client: ModelClient;
  tools: readonly ToolDefinition[];
  messages: Anthropic.MessageParam[];
  ctx: ToolContext;
  // Đồng hồ (ms); test dùng fake timers nên mặc định Date.now
  clock?: () => number;
};

export type LoopOutcome = {
  kind: "ai" | "refusal";
  text: string;
  runs: ToolRun[];
  rounds: number;
  stopReason: string;
  usage: TokenUsage;
};

// Lỗi của lượt: mang theo token đã dùng (đã bị tính tiền) để service vẫn ghi chi phí
export class AiLoopError extends Error {
  constructor(
    public readonly code: UpstreamCode,
    public readonly sourceName: string,
    public readonly usage: TokenUsage,
    public readonly rounds: number,
    public readonly tools: string[],
  ) {
    super(code);
    this.name = "AiLoopError";
  }
}

const textOf = (content: Anthropic.ContentBlock[]): string =>
  content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();

// Gọi mô hình với hạn còn lại của CẢ lượt: hết hạn thì huỷ request và báo AI_TIMEOUT
const callWithDeadline = async (
  client: ModelClient,
  request: ModelRequest,
  remainingMs: number,
): Promise<Anthropic.Message> => {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new AiUpstreamError("AI_TIMEOUT", "TurnDeadline"));
    }, remainingMs);
  });
  try {
    return await Promise.race([
      client.create(request, { timeoutMs: remainingMs, signal: controller.signal }),
      expired,
    ]);
  } finally {
    clearTimeout(timer);
  }
};

export const runToolLoop = async (params: LoopParams): Promise<LoopOutcome> => {
  const { client, tools, ctx } = params;
  const clock = params.clock ?? Date.now;
  const deadline = clock() + AI_TURN_TIMEOUT_MS;
  const messages = [...params.messages];
  const anthropicTools = toAnthropicTools(tools);
  const runs: ToolRun[] = [];
  let usage = emptyUsage();
  let rounds = 0;
  let toolCalls = 0;

  const fail = (code: UpstreamCode, sourceName: string) =>
    new AiLoopError(
      code,
      sourceName,
      usage,
      rounds,
      runs.map((r) => r.name),
    );

  for (;;) {
    if (rounds >= AI_MAX_MODEL_CALLS) throw fail("AI_LOOP_LIMIT", "LoopLimit");
    const remaining = deadline - clock();
    if (remaining <= 0) throw fail("AI_TIMEOUT", "TurnDeadline");

    const mustAnswer = rounds === AI_MAX_MODEL_CALLS - 1 || toolCalls >= AI_MAX_TOOL_CALLS;
    const request: ModelRequest = {
      model: AI_MODEL,
      max_tokens: AI_MAX_TOKENS,
      system: systemBlocks(),
      tools: anthropicTools,
      // Lần gọi cuối hoặc đã hết lượt tra cứu: buộc trả lời bằng chữ. Vẫn gửi `tools` để không phá
      // prefix cache (tools nằm trước system) và vì lịch sử đã có block tool_use.
      tool_choice: { type: mustAnswer ? "none" : "auto" },
      output_config: { effort: AI_EFFORT },
      messages,
    };
    rounds += 1;
    let response: Anthropic.Message;
    try {
      response = await callWithDeadline(client, request, remaining);
    } catch (err) {
      const upstream = toUpstreamError(err);
      throw fail(upstream.code, upstream.sourceName);
    }
    usage = addUsage(usage, usageOf(response.usage));
    const stopReason = response.stop_reason ?? "none";

    if (stopReason === "tool_use") {
      const uses = response.content.filter(
        (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
      );
      if (uses.length === 0) throw fail("AI_UNKNOWN_STOP", "NoToolUse");
      // NGUYÊN content của assistant, kể cả block thinking
      messages.push({ role: "assistant", content: response.content });

      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const use of uses) {
        if (toolCalls >= AI_MAX_TOOL_CALLS) {
          results.push({
            type: "tool_result",
            tool_use_id: use.id,
            content: AI_TOOL_LIMIT_MESSAGE,
            is_error: true,
          });
          continue;
        }
        toolCalls += 1;
        const run = await executeTool(tools, use.name, use.input, ctx);
        runs.push(run);
        results.push({
          type: "tool_result",
          tool_use_id: use.id,
          content: run.content,
          ...(run.isError ? { is_error: true } : {}),
        });
      }
      // MỌI tool_result trong MỘT user message
      messages.push({ role: "user", content: results });
      continue;
    }

    const text = textOf(response.content);
    if (stopReason === "end_turn") {
      if (text === "") throw fail("AI_EMPTY", "EmptyAnswer");
      return { kind: "ai", text, runs, rounds, stopReason, usage };
    }
    if (stopReason === "max_tokens") {
      if (text === "") throw fail("AI_MAX_TOKENS", "MaxTokensNoText");
      return { kind: "ai", text, runs, rounds, stopReason, usage };
    }
    if (stopReason === "refusal") {
      return { kind: "refusal", text: "", runs, rounds, stopReason, usage };
    }
    throw fail("AI_UNKNOWN_STOP", "UnknownStop");
  }
};
