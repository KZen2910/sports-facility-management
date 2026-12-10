import { describe, expect, it } from "vitest";
import { foldVi, foldVietnamese } from "./text";

describe("foldVietnamese (chat-widget TC-063, TC-064)", () => {
  it("bỏ dấu, đ → d, chữ thường", () => {
    expect(foldVietnamese("Huỷ đơn")).toBe("huy don");
    expect(foldVietnamese("ĐẶT SÂN")).toBe("dat san");
    expect(foldVietnamese("đặt sân hằng tuần")).toBe("dat san hang tuan");
    expect(foldVietnamese("Đ")).toBe("d");
    expect(foldVietnamese("huy")).toBe("huy");
  });

  it("dạng NFC và NFD cho cùng kết quả", () => {
    const nfd = "huỷ"; // u + dấu hỏi tách rời
    const nfc = "huỷ";
    expect(foldVietnamese(nfd)).toBe("huy");
    expect(foldVietnamese(nfc)).toBe("huy");
    expect(foldVietnamese("hủy")).toBe("huy");
  });

  it("ký tự đặc biệt, khoảng trắng, emoji, số", () => {
    expect(foldVietnamese("")).toBe("");
    expect(foldVietnamese("   ")).toBe("");
    expect(foldVietnamese("a   b")).toBe("a b");
    expect(foldVietnamese("Sân #1!")).toBe("san 1");
    expect(foldVietnamese("<img src=x onerror=alert(1)>")).toBe("img src x onerror alert 1");
    expect(foldVietnamese("🙂 huỷ")).toBe("huy");
    expect(foldVietnamese("2026")).toBe("2026");
  });
});

describe("foldVi (ux-power, TC-135)", () => {
  it("bỏ dấu, đ → d, chữ thường, gộp khoảng trắng", () => {
    for (const input of ["Đêm Xanh", "ĐÊM XANH", "đêm xanh", "dem xanh", "  Đêm   Xanh "]) {
      expect(foldVi(input)).toBe("dem xanh");
    }
  });

  it("chuỗi NFD (dấu tổ hợp) cho cùng kết quả với NFC", () => {
    expect(foldVi("Đêm Xanh".normalize("NFD"))).toBe(foldVi("Đêm Xanh".normalize("NFC")));
  });

  it("giữ dấu câu và chữ số để so SĐT, mã đơn", () => {
    expect(foldVi("#000123")).toBe("#000123");
    expect(foldVi("0901.234")).toBe("0901.234");
  });
});
