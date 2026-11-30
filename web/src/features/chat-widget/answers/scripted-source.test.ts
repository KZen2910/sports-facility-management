import { describe, expect, it } from "vitest";
import { FALLBACK_TEXT } from "./script";
import { describeBot, greetingText, scriptedSource } from "./scripted-source";
import type { AnswerContext } from "./types";

const guest: AnswerContext = { audience: "guest", userName: null };
const signal = new AbortController().signal;

describe("scriptedSource (chat-widget TC-036..TC-038, TC-055, TC-061)", () => {
  it("chào có / không tên", () => {
    expect(scriptedSource.greet(guest).text).toBe(
      "Chào bạn, mình là Rái Cá! Bạn cần mình giúp gì nào?",
    );
    expect(greetingText("Nguyễn Văn An")).toBe(
      "Chào Nguyễn Văn An, mình là Rái Cá! Bạn cần mình giúp gì nào?",
    );
  });

  it("tên rỗng hoặc chỉ khoảng trắng → Chào bạn; tên có HTML hiện nguyên chữ", () => {
    expect(greetingText("")).toMatch(/^Chào bạn, /);
    expect(greetingText("   ")).toMatch(/^Chào bạn, /);
    expect(greetingText("<b>An</b>")).toMatch(/^Chào <b>An<\/b>, /);
  });

  it("menu → câu soạn sẵn; text khớp; text không khớp → fallback", async () => {
    const byMenu = await scriptedSource.reply(
      { type: "menu", intentId: "cancel-policy" },
      guest,
      signal,
    );
    expect(byMenu.kind).toBe("answer");
    expect(byMenu.links.map((l) => l.href)).toEqual(["/chinh-sach-huy-don", "/account/bookings"]);
    const byText = await scriptedSource.reply(
      { type: "text", text: "huy don truoc may tieng" },
      guest,
      signal,
    );
    expect(byText.text).toBe(byMenu.text);
    const none = await scriptedSource.reply(
      { type: "text", text: "thời tiết mai thế nào" },
      guest,
      signal,
    );
    expect(none).toEqual({ kind: "fallback", intentId: null, text: FALLBACK_TEXT, links: [] });
  });

  it("Gặp nhân viên → trả lời theo vai trò, kèm hành động (live-chat TC-220, TC-222)", async () => {
    const reply = await scriptedSource.reply(
      { type: "menu", intentId: "talk-to-staff" },
      guest,
      signal,
    );
    expect(reply.kind).toBe("answer");
    expect(reply.action).toBe("login");
    const customer = await scriptedSource.reply(
      { type: "menu", intentId: "talk-to-staff" },
      { audience: "CUSTOMER", userName: "A" },
      signal,
    );
    expect(customer.action).toBe("handoff");
    const staff = await scriptedSource.reply(
      { type: "menu", intentId: "talk-to-staff" },
      { audience: "STAFF", userName: "B" },
      signal,
    );
    expect(staff.action).toBeUndefined();
    expect(staff.links.map((l) => l.href)).toEqual(["/staff/inbox"]);
  });

  it("check-in-qr: bản khách và bản nhân viên khác nhau theo variants", () => {
    const customer = describeBot("answer", "check-in-qr", { audience: "CUSTOMER", userName: "A" });
    const staff = describeBot("answer", "check-in-qr", { audience: "STAFF", userName: "B" });
    expect(customer.text).not.toBe(staff.text);
    expect(customer.links.map((l) => l.href)).toEqual(["/account/bookings"]);
    expect(staff.links.map((l) => l.href)).toEqual(["/staff/scan"]);
  });

  it("intent không thuộc vai trò → chưa hiểu, không có liên kết", () => {
    const reply = describeBot("answer", "admin-pricing", guest);
    expect(reply.kind).toBe("fallback");
    expect(reply.links).toEqual([]);
  });
});
