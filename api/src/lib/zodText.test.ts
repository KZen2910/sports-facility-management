import { describe, expect, it } from "vitest";
import { z } from "zod";
import { collapseText, nfcText, optionalNfcText, toNfc } from "./zodText";

// BE-3b, Q-QA-07: chuẩn hoá NFC + trim trước khi kiểm độ dài và lưu.

const MSG = { required: "Bắt buộc", length: "Từ 2 đến 5 ký tự" };
const name = z.object({ name: nfcText(2, 5, MSG) });
const desc = z.object({
  description: optionalNfcText(5, { length: "Tối đa 5", invalid: "Không hợp lệ" }),
});

const SAN_NFD = "Sân"; // "Sân" dạng tổ hợp: a + dấu mũ (4 mã)
const E_NFD = "ệ"; // "ệ" dạng tổ hợp: e + dấu nặng + dấu mũ (3 mã)

const messagesOf = (result: { success: boolean; error?: z.ZodError }) =>
  result.error?.issues.map((i) => i.message) ?? [];

describe("toNfc", () => {
  it("đổi NFD sang NFC và trim", () => {
    expect(SAN_NFD.length).toBe(4);
    expect(toNfc(`  ${SAN_NFD}  `)).toBe("Sân");
    expect(toNfc(`  ${SAN_NFD}  `).length).toBe(3);
  });
});

describe("nfcText", () => {
  it("chuỗi NFD được lưu dạng NFC và đếm đúng số chữ", () => {
    // 5 chữ "ệ" NFD = 15 mã; sau NFC = 5 ký tự → vừa đủ tối đa 5
    const input = E_NFD.repeat(5);
    expect(input.length).toBe(15);
    const result = name.safeParse({ name: input });
    expect(result.success).toBe(true);
    expect(result.data?.name).toBe("ệ".repeat(5));
    expect(result.data?.name.normalize("NFC")).toBe(result.data?.name);
  });

  it("NFD và NFC của cùng tên cho ra cùng giá trị", () => {
    // NFD 6 mã, NFC 5 ký tự (vừa đủ tối đa 5)
    expect(name.parse({ name: `${SAN_NFD} 1` })).toEqual(name.parse({ name: "Sân 1" }));
  });

  it.each([undefined, null, "", "   "])("thiếu / rỗng (%s) → câu bắt buộc", (value) => {
    expect(messagesOf(name.safeParse({ name: value }))).toEqual([MSG.required]);
  });

  it("ngắn / dài / sai kiểu → câu độ dài", () => {
    expect(messagesOf(name.safeParse({ name: "a" }))).toEqual([MSG.length]);
    expect(messagesOf(name.safeParse({ name: "abcdef" }))).toEqual([MSG.length]);
    expect(messagesOf(name.safeParse({ name: 123 }))).toEqual([MSG.length]);
    expect(messagesOf(name.safeParse({ name: ["ab"] }))).toEqual([MSG.length]);
  });

  it("có câu riêng cho ngắn khi truyền tooShort", () => {
    const schema = nfcText(2, 5, { ...MSG, tooShort: "Ngắn" });
    expect(messagesOf(schema.safeParse("a"))).toEqual(["Ngắn"]);
  });
});

describe("optionalNfcText", () => {
  it.each([undefined, null, "", "   "])("%s → null", (value) => {
    expect(desc.parse({ description: value })).toEqual({ description: null });
  });

  it("NFC + trim, giữ nguyên nội dung (kể cả thẻ HTML)", () => {
    const wide = optionalNfcText(20, { length: "Tối đa 20", invalid: "Không hợp lệ" });
    expect(wide.parse(`  <b>${E_NFD}</b>  `)).toBe("<b>ệ</b>");
  });

  it("quá dài / sai kiểu → lỗi", () => {
    expect(messagesOf(desc.safeParse({ description: "abcdef" }))).toEqual(["Tối đa 5"]);
    expect(messagesOf(desc.safeParse({ description: 5 }))).toEqual(["Không hợp lệ"]);
  });
});

describe("collapseText (admin-bookings normalizeSearch / normalizeReason)", () => {
  it("NFC + trim + gộp mọi khoảng trắng liên tiếp (kể cả xuống dòng, tab) thành một dấu cách", () => {
    expect(collapseText("  An \n\t  Bình  ")).toBe("An Bình");
    expect(collapseText(`  ${E_NFD}  `)).toBe("ệ");
    expect(collapseText(" \n ")).toBe("");
  });
});
