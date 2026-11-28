import { describe, expect, it } from "vitest";
import { HAPPY_MS, POINT_MS, SORRY_MS, WAVE_MS, next } from "./mascot-machine";
import { MASCOT_STATES } from "./types";

describe("next (chat-widget TC-114, TC-115)", () => {
  it("OPEN: lịch sử rỗng vẫy tay 1600ms rồi rảnh; có lịch sử vào rảnh", () => {
    expect(next("idle", { type: "OPEN", hasHistory: false })).toEqual({
      state: "wave",
      holdMs: 1600,
      changed: true,
    });
    expect(WAVE_MS).toBe(1600);
    expect(next("idle", { type: "OPEN", hasHistory: true })).toMatchObject({
      state: "idle",
      holdMs: null,
    });
    expect(next("wave", { type: "TIMEOUT", from: "wave" })).toMatchObject({ state: "idle" });
  });

  it.each(MASCOT_STATES)("ASK từ %s luôn sang thinking", (from) => {
    expect(next(from, { type: "ASK" })).toEqual({ state: "thinking", holdMs: null, changed: true });
  });

  it("thinking → talking khi bot bắt đầu trả lời", () => {
    expect(next("thinking", { type: "REPLY_START" }).state).toBe("talking");
  });

  it("REPLY_DONE: có liên kết → point, thường → happy, chưa hiểu / sắp có → sorry", () => {
    expect(next("talking", { type: "REPLY_DONE", outcome: "link" })).toMatchObject({
      state: "point",
      holdMs: POINT_MS,
    });
    expect(next("talking", { type: "REPLY_DONE", outcome: "normal" })).toMatchObject({
      state: "happy",
      holdMs: HAPPY_MS,
    });
    expect(next("talking", { type: "REPLY_DONE", outcome: "sorry" })).toMatchObject({
      state: "sorry",
      holdMs: SORRY_MS,
    });
    expect([POINT_MS, HAPPY_MS, SORRY_MS]).toEqual([1200, 1500, 2000]);
  });

  it("TIMEOUT: point → happy 1500ms, happy / sorry → idle", () => {
    expect(next("point", { type: "TIMEOUT", from: "point" })).toMatchObject({
      state: "happy",
      holdMs: 1500,
    });
    expect(next("happy", { type: "TIMEOUT", from: "happy" }).state).toBe("idle");
    expect(next("sorry", { type: "TIMEOUT", from: "sorry" }).state).toBe("idle");
  });

  it("TIMEOUT cũ (from khác trạng thái hiện tại) bị bỏ", () => {
    expect(next("thinking", { type: "TIMEOUT", from: "wave" }).changed).toBe(false);
    expect(next("talking", { type: "TIMEOUT", from: "point" }).changed).toBe(false);
  });

  it("TIMEOUT ở trạng thái không có cạnh timeout thì không đổi", () => {
    expect(next("idle", { type: "TIMEOUT", from: "idle" }).changed).toBe(false);
    expect(next("thinking", { type: "TIMEOUT", from: "thinking" }).changed).toBe(false);
  });

  it("REPLY_START / REPLY_DONE sai trạng thái bị bỏ (bị ASK chen ngang)", () => {
    expect(next("thinking", { type: "REPLY_DONE", outcome: "normal" }).changed).toBe(false);
    expect(next("idle", { type: "REPLY_START" }).changed).toBe(false);
    expect(next("talking", { type: "REPLY_START" }).changed).toBe(false);
  });

  it("CLOSE về rảnh, không hẹn giờ", () => {
    for (const from of MASCOT_STATES) {
      expect(next(from, { type: "CLOSE" })).toEqual({ state: "idle", holdMs: null, changed: true });
    }
  });
});
