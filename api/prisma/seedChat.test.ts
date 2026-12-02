import { describe, expect, it } from "vitest";
import { planChatSeed } from "./seedChat";

// live-chat BR-19 / TC-143: nội dung mẫu (hàm thuần)
describe("planChatSeed", () => {
  const now = new Date("2026-12-01T03:00:00.000Z");
  const [open, closed] = planChatSeed(now);

  it("live-chat TC-143: đúng 1 cuộc mở của khach2@ và 1 cuộc đã kết thúc của customer@", () => {
    expect(planChatSeed(now)).toHaveLength(2);
    expect(open).toMatchObject({ who: "khach2", status: "OPEN", closedAt: null });
    expect(closed).toMatchObject({ who: "customer", status: "CLOSED" });
  });

  it("cuộc mở: tóm tắt, 2 tin của khách, 1 trả lời của staff@; tin khách cuối chưa đọc", () => {
    expect(open?.messages.map((m) => m.from)).toEqual(["SUMMARY", "CUSTOMER", "STAFF", "CUSTOMER"]);
    for (const m of open?.messages ?? []) expect(m.at.getTime()).toBeLessThanOrEqual(now.getTime());
    // chưa quá 24 giờ để job không đóng ngay
    expect(now.getTime() - (open?.messages.at(-1)?.at.getTime() ?? 0)).toBeLessThan(24 * 3_600_000);
  });

  it("cuộc đã kết thúc: hôm qua, có mã SYSTEM đóng, thời gian tăng dần", () => {
    expect(closed?.closeCode).toBe("CLOSED_BY_STAFF");
    expect(closed?.closedAt && closed.closedAt < now).toBe(true);
    const times = closed?.messages.map((m) => m.at.getTime()) ?? [];
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});
