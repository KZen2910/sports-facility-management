import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { toUpstreamError } from "./anthropic";
import { AiUpstreamError } from "./model-client";

// TC-086 (phần đổi lỗi): lỗi SDK bắt theo LỚP, không so chuỗi; mã không chứa message gốc.
const http = (status: number, message = "thông điệp gốc có chứa khoá sk-ant-bi-mat") =>
  Anthropic.APIError.generate(
    status,
    { type: "error", error: { type: "x", message } },
    message,
    new Headers(),
  );

describe("toUpstreamError", () => {
  it("timeout → AI_TIMEOUT; connection → AI_CONNECTION", () => {
    expect(toUpstreamError(new Anthropic.APIConnectionTimeoutError()).code).toBe("AI_TIMEOUT");
    expect(toUpstreamError(new Anthropic.APIConnectionError({})).code).toBe("AI_CONNECTION");
    expect(toUpstreamError(new Anthropic.APIUserAbortError()).code).toBe("AI_TIMEOUT");
  });

  it("APIUserAbortError (hạn của cả lượt đã abort) → AI_TIMEOUT, giữ tên lớp lỗi", () => {
    const upstream = toUpstreamError(new Anthropic.APIUserAbortError());
    expect(upstream).toBeInstanceOf(AiUpstreamError);
    expect(upstream.code).toBe("AI_TIMEOUT");
    expect(upstream.sourceName).toBe("APIUserAbortError");
  });

  it("429 → AI_RATE_LIMIT; 401 → AI_AUTH; 500 → AI_API_500; 400 → AI_API_400", () => {
    expect(toUpstreamError(http(429)).code).toBe("AI_RATE_LIMIT");
    expect(toUpstreamError(http(401)).code).toBe("AI_AUTH");
    expect(toUpstreamError(http(500)).code).toBe("AI_API_500");
    expect(toUpstreamError(http(400)).code).toBe("AI_API_400");
    expect(toUpstreamError(http(529)).code).toBe("AI_API_529");
  });

  it("chỉ giữ TÊN lớp lỗi, không giữ message gốc (có thể chứa khoá / nội dung)", () => {
    const upstream = toUpstreamError(http(401));
    expect(upstream.sourceName).toBe("AuthenticationError");
    expect(upstream.message).toBe("AI_AUTH");
    expect(JSON.stringify(upstream)).not.toContain("sk-ant");
    expect(upstream.message).not.toContain("khoá");
  });

  it("AiUpstreamError giữ nguyên; lỗi lạ → AI_CONNECTION", () => {
    const own = new AiUpstreamError("AI_TIMEOUT");
    expect(toUpstreamError(own)).toBe(own);
    expect(toUpstreamError(new Error("lạ")).code).toBe("AI_CONNECTION");
    expect(toUpstreamError("chuỗi").code).toBe("AI_CONNECTION");
  });
});
