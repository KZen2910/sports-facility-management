import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { AI_MODEL } from "../ai.config";
import type { ModelCallOptions, ModelClient, ModelRequest, TokenUsage } from "./model-client";

// Mô hình giả theo kịch bản (test và eval CI, ADR-0023). KHÔNG bao giờ gọi mạng.
// Mỗi lần create() lấy bước kế tiếp của kịch bản: một bước tĩnh, hoặc hàm nhận tham số gửi vào (để
// kịch bản phản ứng theo tool_result). Hết kịch bản → lỗi rõ ràng để test không treo.

export type FakeStep = {
  content?: Anthropic.ContentBlock[];
  stopReason?: Anthropic.StopReason;
  usage?: Partial<TokenUsage>;
  // Chờ rồi mới trả (test hạn 15 giây, dùng fake timers); kết thúc sớm nếu signal bị huỷ
  delayMs?: number;
  // Ném lỗi thay vì trả response (vd AiUpstreamError, hoặc lỗi của SDK)
  throws?: Error;
};

export type FakeScript = ReadonlyArray<FakeStep | ((params: ModelRequest) => FakeStep)>;

// ----- Dựng block cho kịch bản -----
export const textBlock = (text: string): Anthropic.TextBlock => ({
  type: "text",
  text,
  citations: null,
});

export const thinkingBlock = (thinking = "…"): Anthropic.ThinkingBlock => ({
  type: "thinking",
  thinking,
  signature: "chu-ky-gia-lap",
});

export const toolUseBlock = (
  name: string,
  input: unknown,
  id: string = `toolu_${randomUUID().slice(0, 12)}`,
): Anthropic.ToolUseBlock => ({ type: "tool_use", id, name, input, caller: { type: "direct" } });

export const toolUseStep = (
  blocks: Anthropic.ToolUseBlock[],
  extra: Omit<FakeStep, "content" | "stopReason"> = {},
): FakeStep => ({
  content: [thinkingBlock(), ...blocks],
  stopReason: "tool_use",
  ...extra,
});

export const textStep = (
  text: string,
  extra: Omit<FakeStep, "content" | "stopReason"> = {},
): FakeStep => ({
  content: [thinkingBlock(), textBlock(text)],
  stopReason: "end_turn",
  ...extra,
});

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

export class FakeModelClient implements ModelClient {
  // Bản sao tham số của từng lần gọi (messages bị vòng lặp sửa tiếp, nên phải chụp lại)
  readonly calls: ModelRequest[] = [];
  readonly options: ModelCallOptions[] = [];
  private index = 0;

  constructor(private script: FakeScript = []) {}

  // Nạp kịch bản mới và xoá lịch sử gọi (dùng lại một client cho nhiều ca)
  load(script: FakeScript): void {
    this.script = script;
    this.index = 0;
    this.calls.length = 0;
    this.options.length = 0;
  }

  get callCount(): number {
    return this.calls.length;
  }

  async create(params: ModelRequest, options: ModelCallOptions): Promise<Anthropic.Message> {
    this.calls.push(structuredClone(params));
    this.options.push({ ...options });
    const entry = this.script[this.index++];
    if (entry === undefined) throw new Error("FakeModelClient: hết kịch bản");
    const step = typeof entry === "function" ? entry(params) : entry;
    if (step.delayMs !== undefined) await sleep(step.delayMs, options.signal);
    if (options.signal?.aborted) {
      throw options.signal.reason instanceof Error ? options.signal.reason : new Error("aborted");
    }
    if (step.throws) throw step.throws;
    return buildMessage(step);
  }
}

export const buildMessage = (step: FakeStep): Anthropic.Message => ({
  id: `msg_${randomUUID().slice(0, 12)}`,
  type: "message",
  role: "assistant",
  model: AI_MODEL,
  content: step.content ?? [textBlock("")],
  stop_reason: step.stopReason ?? "end_turn",
  stop_sequence: null,
  stop_details: null,
  container: null,
  diagnostics: null,
  usage: {
    input_tokens: step.usage?.input ?? 100,
    output_tokens: step.usage?.output ?? 50,
    cache_read_input_tokens: step.usage?.cacheRead ?? 0,
    cache_creation_input_tokens: step.usage?.cacheWrite ?? 0,
    cache_creation: null,
    inference_geo: null,
    output_tokens_details: null,
    server_tool_use: null,
    service_tier: null,
    speed: null,
  },
});
