import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALLOWED_HREFS,
  CURRENT_POLICY_CONSTANTS,
  POLICY_TOPICS,
  type PolicyConstants,
  buildPolicies,
  policyOf,
} from "./ai.policy";

// TC-016, TC-017: chữ chính sách dựng từ hằng số đang chạy của API (TQ-1).
describe("TC-016 chữ chính sách đổi theo hằng số", () => {
  const altered: PolicyConstants = {
    cancelNoticeHours: 36,
    minDurationMinutes: 90,
    maxDurationMinutes: 180,
    maxDaysAhead: 21,
    upcomingLimit: 7,
    recurringMinWeeks: 3,
    recurringMaxWeeks: 10,
    activeRecurringLimit: 4,
    checkInOpensBeforeMinutes: 45,
  };

  it("giá trị mặc định lấy từ hằng số thật của API", () => {
    const p = buildPolicies();
    expect(p.huy_don.text).toContain(`${CURRENT_POLICY_CONSTANTS.cancelNoticeHours} giờ`);
    expect(p.huy_don.text).toContain("24 giờ");
    expect(p.dat_san.text).toContain("13 ngày");
    expect(p.dat_san.text).toContain("10 đơn");
    expect(p.dinh_ky.text).toContain("2 đến 12 tuần");
    expect(p.dinh_ky.text).toContain("3 chuỗi");
  });

  it("đổi hằng số thì chữ đổi theo, mọi con số có mặt (không hard-code)", () => {
    const p = buildPolicies(altered);
    expect(p.huy_don.text).toContain("36 giờ");
    expect(p.huy_don.text).not.toContain("24 giờ");
    expect(p.dat_san.text).toContain("từ 1.5 đến 3 giờ");
    expect(p.dat_san.text).toContain("21 ngày");
    expect(p.dat_san.text).toContain("7 đơn");
    expect(p.dinh_ky.text).toContain("3 đến 10 tuần");
    expect(p.dinh_ky.text).toContain("4 chuỗi");
    expect(p.dinh_ky.text).toContain("21 ngày");
    expect(p.check_in_qr.text).toContain("45 phút");
  });
});

describe("TC-017 các chủ đề", () => {
  it("7 chủ đề, mỗi chủ đề có chữ không rỗng, không Markdown / HTML", () => {
    expect(POLICY_TOPICS).toHaveLength(7);
    for (const topic of POLICY_TOPICS) {
      const { text, label } = policyOf(topic);
      expect(text.length, topic).toBeGreaterThan(20);
      expect(label.length, topic).toBeGreaterThan(0);
      expect(text, topic).not.toMatch(/[*#`<>[\]]|https?:/);
    }
  });

  it("href của mọi chủ đề nằm trong ALLOWED_HREFS", () => {
    for (const topic of POLICY_TOPICS) {
      expect(ALLOWED_HREFS as readonly string[], topic).toContain(policyOf(topic).href);
    }
    expect(policyOf("huy_don").href).toBe("/chinh-sach-huy-don");
    expect(policyOf("huy_don").label).toBe("Xem chính sách huỷ đơn");
  });

  it("ALLOWED_HREFS khớp danh sách của web (web/src/features/chat-widget/links.ts)", () => {
    const file = path.resolve(__dirname, "../../../../web/src/features/chat-widget/links.ts");
    const source = readFileSync(file, "utf8");
    const block = /ALLOWED_HREFS = \[([\s\S]*?)\] as const/.exec(source)?.[1] ?? "";
    const webList = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    // Web có thể THÊM đường dẫn riêng; mọi đường dẫn API đưa ra phải nằm trong danh sách của web
    for (const href of ALLOWED_HREFS) expect(webList, href).toContain(href);
  });
});
