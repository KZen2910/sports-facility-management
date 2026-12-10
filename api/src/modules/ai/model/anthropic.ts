import Anthropic from "@anthropic-ai/sdk";
import { AI_MAX_RETRIES } from "../ai.config";
import {
  AiUpstreamError,
  type ModelCallOptions,
  type ModelClient,
  type ModelRequest,
} from "./model-client";

// Đổi lỗi SDK (bắt theo LỚP, không so chuỗi) sang AiUpstreamError. Thứ tự: lớp con trước lớp cha
// (APIConnectionTimeoutError là con của APIConnectionError; mọi lỗi HTTP là con của APIError).
export const toUpstreamError = (err: unknown): AiUpstreamError => {
  if (err instanceof AiUpstreamError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new AiUpstreamError("AI_TIMEOUT", "APIConnectionTimeoutError");
  }
  if (err instanceof Anthropic.APIUserAbortError) {
    // Huỷ do hạn của cả lượt (vòng lặp đã abort signal)
    return new AiUpstreamError("AI_TIMEOUT", "APIUserAbortError");
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new AiUpstreamError("AI_CONNECTION", "APIConnectionError");
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new AiUpstreamError("AI_RATE_LIMIT", "RateLimitError");
  }
  if (err instanceof Anthropic.AuthenticationError) {
    return new AiUpstreamError("AI_AUTH", "AuthenticationError");
  }
  if (err instanceof Anthropic.APIError) {
    return new AiUpstreamError(`AI_API_${err.status ?? 0}`, err.name);
  }
  return new AiUpstreamError("AI_CONNECTION", err instanceof Error ? err.name : "UnknownError");
};

// Bản cài thật bằng @anthropic-ai/sdk. Khoá lấy từ ANTHROPIC_API_KEY (client tự đọc env) hoặc truyền
// vào; không bao giờ log. maxRetries 0: lỗi là 503 UPSTREAM, không tự thử lại làm kéo dài lượt.
export class AnthropicModelClient implements ModelClient {
  private readonly client: Anthropic;

  constructor(apiKey?: string) {
    this.client = new Anthropic({
      ...(apiKey === undefined ? {} : { apiKey }),
      maxRetries: AI_MAX_RETRIES,
    });
  }

  async create(params: ModelRequest, options: ModelCallOptions) {
    try {
      return await this.client.messages.create(params, {
        timeout: options.timeoutMs,
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
    } catch (err) {
      throw toUpstreamError(err);
    }
  }
}
