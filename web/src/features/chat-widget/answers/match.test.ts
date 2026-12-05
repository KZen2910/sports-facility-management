import { describe, expect, it } from "vitest";
import { matchIntent } from "./match";
import { INTENTS } from "./script";
import { intentById, menuFor } from "./scripted-source";
import type { Audience, Intent } from "./types";

describe("matchIntent (chat-widget TC-066..TC-077)", () => {
  it("AC-03.1: không dấu, chữ thường", () => {
    expect(matchIntent("huy don truoc may tieng", "guest")).toBe("cancel-policy");
  });

  it.each(["HUỶ ĐƠN", "Huỷ Đơn?", "  huỷ đơn  ", "hủy đơn", "huỷ đơn"])(
    "%j → cancel-policy",
    (text) => {
      expect(matchIntent(text, "guest")).toBe("cancel-policy");
    },
  );

  it("AC-03.2: nhiều từ khoá hơn thắng", () => {
    expect(matchIntent("đặt sân hằng tuần", "guest")).toBe("recurring");
    expect(matchIntent("đặt sân", "guest")).toBe("how-to-book");
  });

  it("điểm tính theo từ khoá KHÁC NHAU, lặp lại không cộng thêm", () => {
    expect(matchIntent("huỷ đơn huỷ đơn huỷ đơn đặt sân hằng tuần", "guest")).toBe("recurring");
  });

  it.each(["thời tiết mai thế nào", "asdf", "123", "", "   "])("%j → không hiểu", (text) => {
    expect(matchIntent(text, "guest")).toBeNull();
  });

  it("AC-03.5: mã HTML hoặc Markdown → không hiểu", () => {
    expect(matchIntent("<img src=x onerror=alert(1)>", "guest")).toBeNull();
    expect(matchIntent("**đậm**", "guest")).toBeNull();
  });

  it("khớp nguyên từ: huy không khớp huyện, huyền", () => {
    expect(matchIntent("huyện Bình Chánh ở đâu", "guest")).toBeNull();
    expect(matchIntent("huyền thoại", "guest")).toBeNull();
  });

  it("hoà điểm thì intent đứng trước (thứ tự menu) thắng", () => {
    const base = { audiences: ["guest"], mood: "happy", answer: "x" } as const;
    const fake: Intent[] = [
      { ...base, id: "contact", label: "A", keywords: ["alpha"] },
      { ...base, id: "recurring", label: "B", keywords: ["alpha"] },
    ];
    expect(matchIntent("alpha", "guest", fake)).toBe("contact");
  });

  it("AC-02.5: khách gõ quét QR nhận bản khách, không phải staff-scan", () => {
    for (const audience of ["guest", "CUSTOMER"] as const) {
      expect(matchIntent("quét QR", audience)).toBe("check-in-qr");
    }
  });

  it("nhân viên gõ quét QR → staff-scan", () => {
    expect(matchIntent("quét QR", "STAFF")).toBe("staff-scan");
  });

  it("không bao giờ trả intent không thuộc vai trò (bảo mật)", () => {
    const phrases = [
      "sửa bảng giá",
      "giao việc trên kanban",
      "việc của tôi",
      "quét mã qr check-in",
      "nhiệm vụ",
    ];
    const audiences: Audience[] = ["guest", "CUSTOMER", "STAFF", "ADMIN"];
    for (const audience of audiences) {
      for (const phrase of phrases) {
        const id = matchIntent(phrase, audience);
        if (!id) continue;
        const intent = intentById(id);
        expect(intent?.audiences).toContain(audience);
        const links = intent?.variants?.[audience]?.links ?? intent?.links ?? [];
        for (const { href } of links) {
          if (audience === "guest" || audience === "CUSTOMER") {
            expect(href).not.toMatch(/^\/(staff|admin)/);
          }
          if (audience === "STAFF") expect(href).not.toMatch(/^\/admin/);
        }
      }
    }
  });

  it("mỗi nhãn menu gõ lại ra đúng câu của nó (trừ Mã QR check-in của nhân viên, đã có staff-scan)", () => {
    const audiences: Audience[] = ["guest", "STAFF", "ADMIN"];
    for (const audience of audiences) {
      for (const entry of menuFor(audience)) {
        if (audience !== "guest" && entry.intentId === "check-in-qr") continue;
        expect(matchIntent(entry.label, audience), `${audience}: ${entry.label}`).toBe(
          entry.intentId,
        );
      }
    }
    expect(INTENTS.length).toBe(12);
  });
});
