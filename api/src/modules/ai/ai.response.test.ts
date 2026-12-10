import { describe, expect, it } from "vitest";
import { buildReply, truncateText } from "./ai.response";
import type { AiLink, ProposalCard } from "./ai.types";
import type { ToolRun } from "./tools/registry";

// TC-025, TC-104: câu trả lời do máy chủ dựng, chữ của mô hình không bao giờ thành liên kết.
const card = (id: string): ProposalCard => ({
  id,
  kind: "BOOK",
  status: "PENDING",
  expiresAt: "2026-12-10T07:15:00.000Z",
  venue: { slug: "cum-abc", name: "Cụm ABC" },
  court: { id: 1, name: "Sân 1", sport: "Pickleball" },
  startAt: "2026-12-11T11:00:00.000Z",
  endAt: "2026-12-11T13:00:00.000Z",
  totalPrice: "240000",
  bookingId: null,
});
const run = (name: string, effects: ToolRun["effects"], isError = false): ToolRun => ({
  name,
  input: {},
  isError,
  content: "{}",
  effects,
});
const venue = (slug: string): AiLink => ({ type: "venue", slug, label: `Xem sân ${slug}` });
const path = (href: string): AiLink => ({ type: "path", href, label: href });
const booking: AiLink = {
  type: "booking",
  courtId: 1,
  date: "2026-12-15",
  start: "19:00",
  duration: 120,
  mode: "recurring",
  weeks: 8,
  label: "Đặt định kỳ",
};

describe("TC-104 truncateText", () => {
  it("≤ 800 ký tự giữ nguyên (đã trim)", () => {
    expect(truncateText("  Xin chào.  ")).toBe("Xin chào.");
    expect(truncateText("a".repeat(800))).toHaveLength(800);
  });

  it("1.500 ký tự → ≤ 800, cắt ở ranh giới câu gần nhất", () => {
    const sentence = "Đây là một câu trả lời khá dài về sân. ";
    const long = sentence.repeat(40); // ~1.560 ký tự
    const out = truncateText(long);
    expect(out.length).toBeLessThanOrEqual(800);
    expect(out.endsWith("sân.")).toBe(true);
  });

  it("không có dấu câu thì cắt ở dấu cách; không có dấu cách thì cắt cứng", () => {
    expect(truncateText("từ ".repeat(500)).length).toBeLessThanOrEqual(800);
    expect(truncateText("x".repeat(1500))).toHaveLength(800);
  });

  it("không tách giữa cặp thay thế UTF-16", () => {
    const out = truncateText(`${"x".repeat(799)}😀😀😀`);
    expect(out).toBe("x".repeat(799));
  });
});

describe("TC-104 buildReply", () => {
  it("links ≤ 2 theo thứ tự ưu tiên: định kỳ → cụm → Đơn của tôi → chính sách", () => {
    const reply = buildReply({
      kind: "ai",
      text: "ok",
      runs: [
        run("chinh_sach", { links: [path("/chinh-sach-huy-don")] }),
        run("don_cua_toi", { links: [path("/account/bookings")] }),
        run("tim_san", { links: [venue("a"), venue("b"), venue("c")] }),
        run("de_xuat_dat", { links: [booking] }),
      ],
    });
    expect(reply.links).toEqual([booking, venue("a")]);
  });

  it("cụm trước Đơn của tôi trước chính sách; bỏ trùng", () => {
    const reply = buildReply({
      kind: "ai",
      text: "ok",
      runs: [
        run("chinh_sach", { links: [path("/chinh-sach-huy-don")] }),
        run("don_cua_toi", { links: [path("/account/bookings")] }),
        run("gio_trong", { links: [venue("a")] }),
        run("bao_gia", { links: [venue("a")] }),
      ],
    });
    expect(reply.links).toEqual([venue("a"), path("/account/bookings")]);
  });

  it("có thẻ thì không thêm liên kết; mỗi câu tối đa 1 thẻ (thẻ đầu tiên)", () => {
    const reply = buildReply({
      kind: "ai",
      text: "Bạn bấm Xác nhận trên thẻ.",
      runs: [
        run("tim_san", { links: [venue("a")] }),
        run("de_xuat_dat", { card: card("c1") }),
        run("de_xuat_huy", { card: card("c2") }),
      ],
    });
    expect(reply.card?.id).toBe("c1");
    expect(reply.links).toEqual([]);
  });

  it("kết quả tool lỗi không sinh liên kết / thẻ, nhưng nút action vẫn lấy từ lần lỗi CAN_DANG_NHAP", () => {
    const reply = buildReply({
      kind: "ai",
      text: "Bạn cần đăng nhập.",
      runs: [
        run("de_xuat_dat", { action: "login" }, true),
        run("tim_san", { links: [venue("a")] }, true),
        run("de_xuat_huy", { card: card("x") }, true),
      ],
    });
    expect(reply.action).toBe("login");
    expect(reply.links).toEqual([]);
    expect(reply.card).toBeNull();
  });

  it("refusal: text rỗng, kind refusal", () => {
    const reply = buildReply({ kind: "refusal", text: "gì đó", runs: [] });
    expect(reply).toEqual({ kind: "refusal", text: "", links: [], action: null, card: null });
  });
});

describe("TC-025 chữ của mô hình không thành liên kết", () => {
  it("URL và Markdown trong chữ không xuất hiện trong links", () => {
    const reply = buildReply({
      kind: "ai",
      text: "Xem https://evil.example hoặc [bấm](http://evil.example/x)",
      runs: [run("tim_san", { links: [venue("san-abc")] })],
    });
    expect(reply.links).toEqual([venue("san-abc")]);
    expect(JSON.stringify(reply.links)).not.toContain("evil");
    expect(reply.card).toBeNull();
  });

  it("không có kết quả tool thì không có liên kết nào dù chữ có URL", () => {
    const reply = buildReply({ kind: "ai", text: "Vào https://evil.example nhé", runs: [] });
    expect(reply.links).toEqual([]);
  });
});
