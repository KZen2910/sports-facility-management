import { describe, expect, it } from "vitest";
import { makeRecurringView, sessionEnd, sessionStart } from "@/features/booking/test-fixtures";
import type { RecurringSession, RecurringView } from "@/features/booking/types";
import { seriesCancelSummary, sessionLine } from "./recurring";

// recurring TC-109 (bắt buộc, AC-04.1, Q-QA-04).

// 20:00 VN Thứ Hai 23/11/2026: buổi 17/11 đã qua, buổi 24/11 còn 22 giờ
const NOW = Date.parse("2026-11-23T13:00:00.000Z");

/** Chuỗi 8 buổi; `patch` ghi đè theo số buổi. */
function view(patch: Record<number, Partial<RecurringSession>>): RecurringView {
  const base = makeRecurringView();
  const sessions = base.sessions.map((s) => ({ ...s, ...patch[s.index] }));
  return { ...base, sessions, cancellableCount: sessions.filter((s) => s.cancellable).length };
}

const notCancellable = { cancellable: false };

describe("seriesCancelSummary", () => {
  it("AC-04.1: 6 huỷ, 1 trong 24 giờ, 1 đã qua", () => {
    expect(seriesCancelSummary(view({ 1: notCancellable, 2: notCancellable }), NOW)).toEqual({
      title: "Huỷ chuỗi định kỳ #12?",
      description:
        "Sẽ huỷ 6 buổi (01/12/2026 – 05/01/2027). Giữ lại 1 buổi trong 24 giờ tới (24/11/2026) và các buổi đã qua.",
      cancelCount: 6,
    });
  });

  it("mọi buổi huỷ được: bỏ vế Giữ lại", () => {
    expect(seriesCancelSummary(view({}), NOW).description).toBe(
      "Sẽ huỷ 8 buổi (17/11/2026 – 05/01/2027).",
    );
  });

  it("chỉ có buổi đã qua / chỉ có buổi trong 24 giờ", () => {
    expect(seriesCancelSummary(view({ 1: notCancellable }), NOW).description).toBe(
      "Sẽ huỷ 7 buổi (24/11/2026 – 05/01/2027). Giữ lại các buổi đã qua.",
    );
    const early = Date.parse("2026-11-16T13:00:00.000Z");
    expect(seriesCancelSummary(view({ 1: notCancellable }), early).description).toBe(
      "Sẽ huỷ 7 buổi (24/11/2026 – 05/01/2027). Giữ lại 1 buổi trong 24 giờ tới (17/11/2026).",
    );
  });

  it("CHECKED_IN chưa kết thúc gộp vào vế Giữ lại; đã huỷ lẻ không nhắc, khoảng ngày giữ nguyên", () => {
    const summary = seriesCancelSummary(
      view({
        1: { cancellable: false, status: "CHECKED_IN" },
        3: { cancellable: false, status: "CANCELLED", cancelledAt: sessionStart(1) },
      }),
      Date.parse(sessionStart(1)) + 60_000,
    );
    expect(summary.description).toBe(
      "Sẽ huỷ 6 buổi (24/11/2026 – 05/01/2027). Giữ lại 1 buổi trong 24 giờ tới (17/11/2026).",
    );
  });

  it("CHECKED_IN đã kết thúc tính là đã qua", () => {
    const summary = seriesCancelSummary(
      view({ 1: { cancellable: false, status: "CHECKED_IN" } }),
      Date.parse(sessionEnd(1)),
    );
    expect(summary.description).toContain("Giữ lại các buổi đã qua.");
  });

  it("chỉ 1 buổi huỷ được: một ngày", () => {
    const patch: Record<number, Partial<RecurringSession>> = {};
    for (let i = 1; i <= 7; i += 1) patch[i] = { cancellable: false, status: "CANCELLED" };
    expect(seriesCancelSummary(view(patch), NOW).description).toBe("Sẽ huỷ 1 buổi (05/01/2027).");
  });

  it("không còn buổi huỷ được", () => {
    const patch: Record<number, Partial<RecurringSession>> = {};
    for (let i = 1; i <= 8; i += 1) patch[i] = notCancellable;
    expect(seriesCancelSummary(view(patch), NOW)).toMatchObject({
      description: "Chuỗi không còn buổi nào huỷ được",
      cancelCount: 0,
    });
  });
});

describe("sessionLine", () => {
  it("Buổi k/n", () => {
    expect(
      sessionLine({
        id: 12,
        index: 3,
        weeks: 8,
        dayOfWeek: 2,
        startTime: "18:00",
        endTime: "19:30",
        cancellableCount: 5,
      }),
    ).toBe("Buổi 3/8 · Thứ Ba hằng tuần, 18:00 – 19:30");
  });
});
