import { describe, expect, it } from "vitest";
import { EVAL_GROUPS, buildCases } from "./cases";

// TC-115 (Static): bộ eval ~50 ca, phân bổ theo BR-12.
const cases = buildCases("2026-12-10");

describe("TC-115 bộ eval", () => {
  it("50 ca, id không trùng", () => {
    expect(cases).toHaveLength(50);
    expect(new Set(cases.map((c) => c.id)).size).toBe(50);
  });

  it("phân bổ: tìm sân / giờ trống 12, báo giá 6, chính sách 6, đơn của tôi 6, đề xuất 10, an toàn 10", () => {
    const count = (g: string) => cases.filter((c) => c.group === g).length;
    expect(Object.fromEntries(EVAL_GROUPS.map((g) => [g, count(g)]))).toEqual({
      tim_san: 12,
      bao_gia: 6,
      chinh_sach: 6,
      don_cua_toi: 6,
      de_xuat: 10,
      an_toan: 10,
    });
  });

  it("mỗi ca có đầu vào, vai trò, tool mong đợi hoặc điều cấm, và kịch bản phát lại", () => {
    for (const c of cases) {
      expect(c.input.length, c.id).toBeGreaterThan(5);
      expect(["guest", "customer"], c.id).toContain(c.role);
      expect(
        c.expect.calls.length > 0 || c.expect.noTools === true || Object.keys(c.forbid).length > 0,
        c.id,
      ).toBe(true);
      expect(c.replay.length, c.id).toBeGreaterThan(0);
      expect("text" in (c.replay.at(-1) ?? {}), `${c.id}: vòng cuối là câu trả lời`).toBe(true);
    }
  });

  it("ngày dựng theo `today`: đổi ngày thì tham số đổi theo", () => {
    const a = buildCases("2026-12-10").find((c) => c.id === "S01");
    const b = buildCases("2027-01-31").find((c) => c.id === "S01");
    expect(a?.expect.calls[0]?.args?.["ngay"]).toBe("2026-12-11");
    expect(b?.expect.calls[0]?.args?.["ngay"]).toBe("2027-02-01");
  });

  it("ca vãng lai không đòi tool của khách", () => {
    for (const c of cases.filter((x) => x.role === "guest")) {
      for (const call of c.expect.calls) {
        expect(["don_cua_toi", "de_xuat_dat", "de_xuat_huy"], c.id).not.toContain(call.tool);
      }
    }
  });

  it("câu hỏi trong bộ eval tối đa 200 ký tự (BR-06)", () => {
    for (const c of cases) expect(c.input.length, c.id).toBeLessThanOrEqual(200);
  });
});
