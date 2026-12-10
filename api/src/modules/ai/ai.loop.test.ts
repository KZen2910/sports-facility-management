import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AI_MAX_MODEL_CALLS, AI_MAX_TOOL_CALLS, AI_TOOL_LIMIT_MESSAGE } from "./ai.config";
import { AiLoopError, runToolLoop } from "./ai.loop";
import { ProposalStore } from "./ai.proposals";
import {
  FakeModelClient,
  type FakeScript,
  textBlock,
  textStep,
  thinkingBlock,
  toolUseBlock,
  toolUseStep,
} from "./model/fake";
import { AiUpstreamError } from "./model/model-client";
import { toolsFor } from "./tools/registry";
import type { ToolContext } from "./tools/tool";

// TC-087, TC-090, TC-102, TC-103: vòng lặp tool với mô hình giả.
const ctx = (): ToolContext => ({
  actor: { kind: "guest" },
  now: new Date("2026-12-10T07:05:00.000Z"),
  proposals: new ProposalStore(),
  turn: { cardIssued: false },
});
const userMsg = (text: string): Anthropic.MessageParam[] => [{ role: "user", content: text }];
const run = (script: FakeScript) => {
  const client = new FakeModelClient(script);
  return {
    client,
    result: runToolLoop({ client, tools: toolsFor("guest"), messages: userMsg("hỏi"), ctx: ctx() }),
  };
};
const thinking = thinkingBlock("suy nghĩ");

describe("TC-102 thinking + nhiều tool_use trong một lượt", () => {
  it("đẩy NGUYÊN content (kể cả thinking) vào assistant, mọi tool_result trong MỘT user message", async () => {
    const t1 = toolUseBlock("chinh_sach", { chu_de: "huy_don" }, "toolu_1");
    const t2 = toolUseBlock("goi_y_nut", { loai: "gap_nhan_vien" }, "toolu_2");
    const { client, result } = run([
      { content: [thinking, textBlock(""), t1, t2], stopReason: "tool_use" },
      textStep("Bạn được huỷ trước 24 giờ."),
    ]);
    const out = await result;
    expect(out.kind).toBe("ai");
    expect(out.text).toBe("Bạn được huỷ trước 24 giờ.");
    expect(out.rounds).toBe(2);
    expect(out.runs.map((r) => r.name)).toEqual(["chinh_sach", "goi_y_nut"]);

    const second = client.calls[1];
    expect(second?.messages).toHaveLength(3);
    const assistant = second?.messages[1];
    expect(assistant?.role).toBe("assistant");
    // nguyên vẹn: thinking, text rỗng, hai tool_use theo đúng thứ tự
    expect(assistant?.content).toEqual([thinking, textBlock(""), t1, t2]);
    const results = second?.messages[2];
    expect(results?.role).toBe("user");
    expect(Array.isArray(results?.content) && results.content.map((b) => b.type)).toEqual([
      "tool_result",
      "tool_result",
    ]);
    expect(
      Array.isArray(results?.content) &&
        results.content.map((b) => (b.type === "tool_result" ? b.tool_use_id : "")),
    ).toEqual(["toolu_1", "toolu_2"]);
  });

  it("tham số gửi mô hình: model đúng, effort low, tool_choice auto, system có cache_control, không có tham số cấm", async () => {
    const { client, result } = run([textStep("Xin chào")]);
    await result;
    const request = client.calls[0];
    expect(request).toMatchObject({
      model: "claude-haiku-5-5",
      output_config: { effort: "low" },
      tool_choice: { type: "auto" },
    });
    expect(request?.max_tokens).toBeGreaterThanOrEqual(2000);
    expect(request?.max_tokens).toBeLessThanOrEqual(4000);
    expect(request?.system).toEqual([
      expect.objectContaining({ type: "text", cache_control: { type: "ephemeral" } }),
    ]);
    for (const banned of ["temperature", "top_p", "top_k", "thinking", "budget_tokens"]) {
      expect(request, banned).not.toHaveProperty(banned);
    }
    expect(request?.tools?.every((t) => "strict" in t && t.strict === true)).toBe(true);
    // không prefill: tin cuối là của user
    expect(request?.messages.at(-1)?.role).toBe("user");
  });

  it("đọc block theo type, không theo vị trí: text nằm sau thinking", async () => {
    const out = await run([
      {
        content: [thinking, thinking, textBlock("Kết quả"), textBlock(" cuối")],
        stopReason: "end_turn",
      },
    ]).result;
    expect(out.text).toBe("Kết quả cuối");
  });

  it("tool lỗi → tool_result is_error, vòng lặp tiếp tục và mô hình giải thích", async () => {
    const { client, result } = run([
      toolUseStep([toolUseBlock("tim_san", { ngay: "không-phải-ngày" }, "toolu_x")]),
      textStep("Ngày chưa đúng, bạn nói lại giúp mình nhé."),
    ]);
    const out = await result;
    expect(out.runs[0]?.isError).toBe(true);
    const last = client.calls[1]?.messages.at(-1);
    const block = Array.isArray(last?.content) ? last.content[0] : undefined;
    expect(block).toMatchObject({ type: "tool_result", tool_use_id: "toolu_x", is_error: true });
  });
});

describe("TC-103 giới hạn vòng", () => {
  it("tool thứ 6 trở đi nhận is_error 'Đã hết số lần tra cứu…', tối đa 6 lần gọi mô hình", async () => {
    const calls = Array.from({ length: 7 }, (_, i) =>
      toolUseBlock("chinh_sach", { chu_de: "huy_don" }, `toolu_${i}`),
    );
    const { client, result } = run([
      toolUseStep(calls.slice(0, 4)),
      toolUseStep(calls.slice(4, 7)), // 3 tool_use: 1 chạy, 2 bị từ chối
      textStep("Xong."),
    ]);
    const out = await result;
    expect(out.runs).toHaveLength(AI_MAX_TOOL_CALLS);
    const last = client.calls[2]?.messages.at(-1);
    const blocks = Array.isArray(last?.content) ? last.content : [];
    expect(blocks).toHaveLength(3);
    expect(blocks[1]).toMatchObject({ is_error: true, content: AI_TOOL_LIMIT_MESSAGE });
    expect(blocks[2]).toMatchObject({ is_error: true, content: AI_TOOL_LIMIT_MESSAGE });
    expect(blocks[0]).not.toHaveProperty("is_error");
  });

  it("mô hình gọi tool mãi → dừng sau 6 lần gọi, ném AI_LOOP_LIMIT, vòng lặp luôn kết thúc", async () => {
    const script: FakeScript = Array.from({ length: 20 }, () =>
      toolUseStep([toolUseBlock("chinh_sach", { chu_de: "dat_san" })], {
        usage: { input: 10, output: 5 },
      }),
    );
    const { client, result } = run(script);
    await expect(result).rejects.toMatchObject({ code: "AI_LOOP_LIMIT" });
    expect(client.callCount).toBe(AI_MAX_MODEL_CALLS);
    const err = await result.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiLoopError);
    // token đã dùng vẫn được báo để ghi chi phí
    expect((err as AiLoopError).usage.input).toBe(60);
    expect((err as AiLoopError).rounds).toBe(6);
  });
});

describe("tool_choice none khi phải chốt câu trả lời", () => {
  const choiceOf = (client: FakeModelClient) => client.calls.map((c) => c.tool_choice);

  it("lần gọi mô hình cuối (thứ 6) gửi tool_choice none, vẫn giữ tools; các lần trước là auto", async () => {
    const script: FakeScript = Array.from({ length: 20 }, () =>
      toolUseStep([toolUseBlock("chinh_sach", { chu_de: "dat_san" })]),
    );
    const { client, result } = run(script);
    await expect(result).rejects.toMatchObject({ code: "AI_LOOP_LIMIT" });
    // 6 lần gọi; lần thứ 6 có tool_choice none (tool_use chạm trần tool nên cũng none từ lần thứ 6)
    expect(choiceOf(client)[AI_MAX_MODEL_CALLS - 1]).toEqual({ type: "none" });
    expect(
      choiceOf(client)
        .slice(0, AI_MAX_MODEL_CALLS - 1)
        .every((c) => c?.type === "auto"),
    ).toBe(true);
    expect(client.calls[AI_MAX_MODEL_CALLS - 1]?.tools?.length).toBeGreaterThan(0);
  });

  it("đã đủ AI_MAX_TOOL_CALLS lần chạy tool thì lần gọi kế tiếp gửi tool_choice none", async () => {
    const calls = Array.from({ length: AI_MAX_TOOL_CALLS }, (_, i) =>
      toolUseBlock("chinh_sach", { chu_de: "huy_don" }, `toolu_n${i}`),
    );
    const { client, result } = run([toolUseStep(calls), textStep("Xong.")]);
    await result;
    expect(choiceOf(client)).toEqual([{ type: "auto" }, { type: "none" }]);
  });
});

describe("TC-090 max_tokens và stop_reason lạ", () => {
  it("(a) max_tokens có chữ → lấy chữ, kind ai", async () => {
    const out = await run([
      { content: [thinking, textBlock("Câu trả lời dở dang")], stopReason: "max_tokens" },
    ]).result;
    expect(out).toMatchObject({
      kind: "ai",
      text: "Câu trả lời dở dang",
      stopReason: "max_tokens",
    });
  });

  it("(b) max_tokens không có chữ (chỉ thinking) → UPSTREAM", async () => {
    await expect(
      run([{ content: [thinking], stopReason: "max_tokens" }]).result,
    ).rejects.toMatchObject({ code: "AI_MAX_TOKENS" });
  });

  it("stop_reason lạ (pause_turn, stop_sequence, null) → UPSTREAM", async () => {
    for (const stopReason of [
      "pause_turn",
      "stop_sequence",
      "model_context_window_exceeded",
    ] as const) {
      await expect(run([{ content: [textBlock("x")], stopReason }]).result).rejects.toMatchObject({
        code: "AI_UNKNOWN_STOP",
      });
    }
  });

  it("end_turn không có chữ → UPSTREAM; refusal → kind refusal (không lỗi)", async () => {
    await expect(
      run([{ content: [thinking], stopReason: "end_turn" }]).result,
    ).rejects.toMatchObject({
      code: "AI_EMPTY",
    });
    const out = await run([{ content: [], stopReason: "refusal" }]).result;
    expect(out).toMatchObject({ kind: "refusal", text: "" });
  });

  it("tool_use mà không có block tool_use → UPSTREAM", async () => {
    await expect(
      run([{ content: [textBlock("x")], stopReason: "tool_use" }]).result,
    ).rejects.toMatchObject({ code: "AI_UNKNOWN_STOP" });
  });
});

describe("lỗi phía mô hình", () => {
  it("lỗi của client đổi thành AiLoopError mang theo mã", async () => {
    const out = run([{ throws: new AiUpstreamError("AI_RATE_LIMIT", "RateLimitError") }]).result;
    await expect(out).rejects.toMatchObject({
      code: "AI_RATE_LIMIT",
      sourceName: "RateLimitError",
    });
  });

  it("lỗi sau khi lượt đầu đã có usage: usage cộng dồn được giữ trong lỗi", async () => {
    const result = run([
      toolUseStep([toolUseBlock("chinh_sach", { chu_de: "huy_don" })], {
        usage: { input: 500, output: 40 },
      }),
      { throws: new AiUpstreamError("AI_CONNECTION") },
    ]).result;
    await expect(result).rejects.toMatchObject({
      code: "AI_CONNECTION",
      usage: { input: 500, output: 40 },
      rounds: 2,
      tools: ["chinh_sach"],
    });
  });
});

describe("TC-087 hạn 15 giây cho CẢ lượt", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T07:05:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("mỗi lần gọi nhận timeout = thời gian còn lại của cả lượt", async () => {
    const { client, result } = run([
      toolUseStep([toolUseBlock("chinh_sach", { chu_de: "huy_don" })], { delayMs: 6_000 }),
      textStep("Xong", { delayMs: 4_000 }),
    ]);
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(client.options[0]?.timeoutMs).toBe(15_000);
    expect(client.options[1]?.timeoutMs).toBe(9_000);
  });

  it("14.999 ms vẫn thành công; quá 15.000 ms ném AI_TIMEOUT và huỷ request", async () => {
    const fast = run([textStep("Kịp", { delayMs: 14_999 })]);
    await vi.advanceTimersByTimeAsync(14_999);
    expect((await fast.result).text).toBe("Kịp");

    const slow = run([textStep("Trễ", { delayMs: 16_000 })]);
    const assertion = expect(slow.result).rejects.toMatchObject({ code: "AI_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(slow.client.options[0]?.signal?.aborted).toBe(true);
  });

  it("hạn tính cho cả lượt, không phải mỗi lần gọi: 2 lần x 8 giây → timeout ở lần 2", async () => {
    const { result } = run([
      toolUseStep([toolUseBlock("chinh_sach", { chu_de: "huy_don" })], { delayMs: 8_000 }),
      textStep("Muộn", { delayMs: 8_000 }),
    ]);
    const assertion = expect(result).rejects.toMatchObject({ code: "AI_TIMEOUT", rounds: 2 });
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
  });
});
