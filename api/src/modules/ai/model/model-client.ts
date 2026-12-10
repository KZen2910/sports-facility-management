import type Anthropic from "@anthropic-ai/sdk";

// Cổng gọi mô hình (ADR-0023). Vòng lặp tool chỉ biết interface này, nên test và eval CI tiêm
// FakeModelClient; chỉ AnthropicModelClient (anthropic.ts) gọi mạng thật.

export type ModelRequest = Anthropic.MessageCreateParamsNonStreaming;

export type ModelCallOptions = {
  // Thời gian còn lại của cả lượt (ms)
  timeoutMs: number;
  signal?: AbortSignal;
};

export interface ModelClient {
  create(params: ModelRequest, options: ModelCallOptions): Promise<Anthropic.Message>;
}

// Mã lỗi gửi vào log (`errorCode`); không bao giờ chứa nội dung hay khoá API.
export type UpstreamCode =
  | "AI_TIMEOUT"
  | "AI_CONNECTION"
  | "AI_RATE_LIMIT"
  | "AI_AUTH"
  | `AI_API_${number}`
  | "AI_EMPTY"
  | "AI_MAX_TOKENS"
  | "AI_UNKNOWN_STOP"
  | "AI_LOOP_LIMIT";

// Lỗi phía Anthropic / mô hình, đã đổi sang mã của mình. `name` là tên lớp lỗi gốc (để log, vd
// "AuthenticationError"), KHÔNG giữ message gốc của SDK (có thể chứa khoá / nội dung).
export class AiUpstreamError extends Error {
  constructor(
    public readonly code: UpstreamCode,
    public readonly sourceName: string = "AiUpstreamError",
  ) {
    super(code);
    this.name = "AiUpstreamError";
  }
}

// Token đã dùng, cộng dồn trong một lượt
export type TokenUsage = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
};

export const emptyUsage = (): TokenUsage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export const usageOf = (usage: Anthropic.Usage): TokenUsage => ({
  input: usage.input_tokens,
  output: usage.output_tokens,
  cacheRead: usage.cache_read_input_tokens ?? 0,
  cacheWrite: usage.cache_creation_input_tokens ?? 0,
});

export const addUsage = (a: TokenUsage, b: TokenUsage): TokenUsage => ({
  input: a.input + b.input,
  output: a.output + b.output,
  cacheRead: a.cacheRead + b.cacheRead,
  cacheWrite: a.cacheWrite + b.cacheWrite,
});
