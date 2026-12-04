import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { foldVietnamese } from "@/lib/text";
import { LEGAL_PAGES } from "@/features/legal/pages";
import { MAX_DAYS_AHEAD } from "@/features/browse/dates";
import {
  ACTIVE_RECURRING_LIMIT,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  SLOT_MINUTES,
} from "@/features/booking/constants";
import { ALLOWED_HREFS } from "../links";
import { CANCEL_MIN_HOURS } from "../config";
import { INTENTS, withCustomerTour } from "./script";
import { describeBot, intentById, menuFor } from "./scripted-source";
import { getTour } from "@/features/guided-tours/config";
import type { Audience, ChatLinks, Intent, IntentId } from "./types";

const here = path.dirname(fileURLToPath(import.meta.url));
const labels = (audience: Audience) => menuFor(audience).map((entry) => entry.label);

const COMMON = [
  "Cách đặt sân",
  "Đặt định kỳ",
  "Chính sách huỷ đơn",
  "Mã QR check-in",
  "Giờ mở cửa và giá",
  "Liên hệ",
  "Hướng dẫn sử dụng",
  "Gặp nhân viên",
];

const get = (id: IntentId): Intent => {
  const intent = intentById(id);
  if (!intent) throw new Error(id);
  return intent;
};

describe("menu theo vai trò (chat-widget TC-039, TC-040, TC-041)", () => {
  it("khách và Khách hàng: đúng 8 mục (7 mục BR-05 + Hướng dẫn sử dụng, guided-tours) theo thứ tự", () => {
    expect(labels("guest")).toEqual(COMMON);
    expect(labels("CUSTOMER")).toEqual(COMMON);
  });

  it("Nhân viên: 2 mục riêng đứng trước rồi 8 mục chung", () => {
    expect(labels("STAFF")).toEqual(["Quét mã QR check-in", "Việc của tôi", ...COMMON]);
  });

  it("Quản lý: 2 mục riêng đứng trước rồi 7 mục chung", () => {
    expect(labels("ADMIN")).toEqual(["Sửa bảng giá", "Giao việc trên Kanban", ...COMMON]);
  });
});

describe("liên kết và từ khoá (TC-054)", () => {
  const contents = INTENTS.flatMap((intent) => [intent, ...Object.values(intent.variants ?? {})]);

  it("mỗi câu (kể cả variants) có tối đa 2 liên kết, đều thuộc danh sách cho phép", () => {
    for (const content of contents) {
      const links = content.links ?? [];
      expect(links.length).toBeLessThanOrEqual(2);
      for (const link of links) expect(ALLOWED_HREFS).toContain(link.href);
    }
  });

  it("kiểu 3 liên kết bị tsc từ chối", () => {
    const link = { label: "a", href: "/venues" } as const;
    // @ts-expect-error tối đa 2 liên kết
    const tooMany: ChatLinks = [link, link, link];
    expect(tooMany).toHaveLength(3);
  });

  it("id và nhãn không trùng; từ khoá không rỗng, mỗi từ khoá có ít nhất 2 ký tự sau khi bỏ dấu", () => {
    expect(new Set(INTENTS.map((i) => i.id)).size).toBe(INTENTS.length);
    expect(new Set(INTENTS.map((i) => i.label)).size).toBe(INTENTS.length);
    for (const intent of INTENTS) {
      expect(intent.keywords.length).toBeGreaterThan(0);
      for (const keyword of intent.keywords) {
        expect(foldVietnamese(keyword).length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("câu của khách không có liên kết tới /staff hay /admin (AC-02.5)", () => {
    for (const intent of INTENTS.filter((i) => i.audiences.includes("guest"))) {
      for (const link of intent.links ?? []) expect(link.href).not.toMatch(/^\/(staff|admin)/);
    }
  });
});

describe("nội dung khớp quy tắc đang chạy (TC-043..TC-052)", () => {
  it("nhân viên: quét mã nhắc ô nhập tay và trỏ /staff/scan; việc của tôi trỏ /staff/tasks", () => {
    expect(get("staff-scan").answer).toContain("ô nhập mã tay");
    expect(get("staff-scan").links?.[0].href).toBe("/staff/scan");
    expect(get("staff-tasks").links?.[0].href).toBe("/staff/tasks");
  });

  it("quản lý: bảng giá trỏ /admin/pricing; Kanban trỏ /admin/tasks", () => {
    expect(get("admin-pricing").links?.[0].href).toBe("/admin/pricing");
    expect(get("admin-kanban").links?.[0].href).toBe("/admin/tasks");
  });

  it("huỷ đơn: 24 giờ, Đơn của tôi, huỷ cả chuỗi, sân huỷ hộ kèm lý do, không phí, không thanh toán online", () => {
    const { answer, links } = get("cancel-policy");
    expect(answer).toContain("ít nhất 24 giờ trước giờ chơi");
    expect(answer).toContain("Đơn của tôi");
    expect(answer).toContain("Huỷ cả chuỗi");
    expect(answer).toContain("huỷ hộ");
    expect(answer).toContain("lý do");
    expect(answer).toContain("Không thu phí huỷ");
    expect(answer).toContain("chưa có thanh toán online");
    expect(links).toEqual([
      { label: "Xem chính sách huỷ đơn", href: "/chinh-sach-huy-don" },
      { label: "Mở Đơn của tôi", href: "/account/bookings" },
    ]);
  });

  it("số 24 giờ khớp hằng số và nội dung trang /chinh-sach-huy-don", () => {
    expect(CANCEL_MIN_HOURS).toBe(24);
    expect(LEGAL_PAGES.cancellation.description).toContain(`${CANCEL_MIN_HOURS} giờ`);
    const policy = readFileSync(path.join(here, "../../legal/legal-pages.test.tsx"), "utf8");
    expect(policy).toContain(`ít nhất ${CANCEL_MIN_HOURS} giờ trước giờ bắt đầu chơi`);
  });

  it("cách đặt sân ghép từ hằng số, thanh toán tại sân, trỏ /venues", () => {
    const { answer, links } = get("how-to-book");
    expect(answer).toContain(
      `từ ${MIN_DURATION_MINUTES / 60} đến ${MAX_DURATION_MINUTES / 60} giờ`,
    );
    expect(answer).toContain(`mốc ${SLOT_MINUTES} phút`);
    expect(answer).toContain(`${MAX_DAYS_AHEAD} ngày tới`);
    // Giá trị hiện tại của hằng số (đổi quy tắc thì sửa cả script.ts và hằng số)
    expect(answer).toContain("từ 1 đến 4 giờ");
    expect(answer).toContain("mốc 30 phút");
    expect(answer).toContain("13 ngày tới");
    expect(answer).toContain("thanh toán tại sân");
    expect(answer).toContain("Đăng nhập");
    expect(links?.[0].href).toBe("/venues");
  });

  it("đặt định kỳ: 2–12 tuần, 14 ngày, không tạo buổi nào, tối đa 3 chuỗi", () => {
    const { answer } = get("recurring");
    expect(answer).toContain("Định kỳ hằng tuần");
    expect(answer).toContain(`từ ${RECURRING_MIN_WEEKS} đến ${RECURRING_MAX_WEEKS} tuần`);
    expect(answer).toContain("từ 2 đến 12 tuần");
    expect(answer).toContain("14 ngày tới");
    expect(answer).toContain("không tạo buổi nào");
    expect(answer).toContain(`tối đa ${ACTIVE_RECURRING_LIMIT} chuỗi`);
    expect(answer).toContain("tối đa 3 chuỗi");
  });

  it("mã QR check-in (khách): nút Mã check-in, email, đưa nhân viên quét, hết hạn, mã chữ", () => {
    const { answer } = get("check-in-qr");
    for (const part of ["Mã check-in", "email", "nhân viên quét", "hết hạn", "mã chữ"]) {
      expect(answer).toContain(part);
    }
  });

  it("giờ mở cửa và giá: xem trên trang từng cụm sân, không nêu số tiền", () => {
    const { answer } = get("hours-price");
    expect(answer).toContain("từng cụm sân");
    expect(answer).not.toMatch(/\d[\d.,]*\s?(đ|₫|k|nghìn|vnd)/i);
  });

  it("liên hệ: hai nút, không số điện thoại, không email, không GitHub", () => {
    const { answer, links } = get("contact");
    expect(links).toEqual([
      { label: "Tìm cụm sân", href: "/venues" },
      { label: "Mục Liên hệ", href: "/chinh-sach-bao-mat#lien-he" },
    ]);
    expect(answer).not.toMatch(/\d{9,}/);
    expect(answer).not.toContain("@");
    expect(answer.toLowerCase()).not.toContain("github");
  });

  it("Gặp nhân viên (live-chat): khách có nút chuyển sang nhân viên, khách vãng lai mời đăng nhập, nhân viên trỏ Hộp thư", () => {
    const intent = get("talk-to-staff");
    expect(intent.kind).toBeUndefined();
    expect(intent.action).toBe("handoff");
    expect(intent.variants?.guest?.answer).toBe("Bạn cần đăng nhập để chat với nhân viên sân");
    expect(intent.variants?.guest?.action).toBe("login");
    for (const role of ["STAFF", "ADMIN"] as const) {
      const variant = intent.variants?.[role];
      expect(variant?.answer).toBe(
        "Bạn đang dùng tài khoản nhân viên. Tin nhắn của khách nằm ở Hộp thư",
      );
      expect(variant?.links?.[0].href).toBe("/staff/inbox");
    }
  });
});

// guided-tours AC-01.3, QT-4: intent "tours" và nút "Xem hướng dẫn từng bước"
describe("hướng dẫn từng bước trong bot (guided-tours)", () => {
  const all: Audience[] = ["guest", "CUSTOMER", "STAFF", "ADMIN"];

  it("intent 'tours': mọi vai trò, hành động mở danh sách, không có liên kết", () => {
    const tours = get("tours");
    expect(tours.label).toBe("Hướng dẫn sử dụng");
    expect(tours.audiences).toEqual(all);
    expect(tours.action).toBe("tours");
    expect(tours.links).toBeUndefined();
  });

  it("mỗi `tour` trỏ tới bài có thật và đúng vai trò (không nút cho bài không thuộc vai trò)", () => {
    for (const intent of INTENTS) {
      for (const audience of all) {
        if (!intent.audiences.includes(audience)) continue;
        const content = intent.variants?.[audience] ?? intent;
        if (!content.tour) continue;
        const tour = getTour(content.tour);
        expect(tour, `${intent.id}/${audience}`).toBeDefined();
        expect(tour?.audiences, `${intent.id}/${audience}`).toContain(audience);
      }
    }
  });

  it("đúng bài theo câu trả lời và vai trò", () => {
    const tourOf = (id: IntentId, audience: Audience) =>
      describeBot("answer", id, { audience, userName: null }).tour;
    expect(tourOf("how-to-book", "guest")).toBe("browse-guest");
    expect(tourOf("how-to-book", "CUSTOMER")).toBe("book-once");
    expect(tourOf("how-to-book", "STAFF")).toBeUndefined();
    expect(tourOf("recurring", "CUSTOMER")).toBe("book-recurring");
    expect(tourOf("recurring", "guest")).toBeUndefined();
    expect(tourOf("cancel-policy", "CUSTOMER")).toBe("cancel-booking");
    expect(tourOf("check-in-qr", "CUSTOMER")).toBe("checkin-qr");
    expect(tourOf("check-in-qr", "STAFF")).toBeUndefined();
    expect(tourOf("staff-scan", "STAFF")).toBe("staff-scan");
    expect(tourOf("staff-tasks", "STAFF")).toBe("staff-tasks");
    expect(tourOf("admin-pricing", "ADMIN")).toBe("admin-pricing");
    expect(tourOf("admin-kanban", "ADMIN")).toBe("admin-tasks");
  });

  it("nút bài là hành động: câu trả lời có bài vẫn tối đa 2 liên kết (QT-4)", () => {
    const reply = describeBot("answer", "cancel-policy", { audience: "CUSTOMER", userName: null });
    expect(reply.links).toHaveLength(2);
    expect(reply.tour).toBe("cancel-booking");
  });

  it("variant của Khách giữ nguyên chữ và liên kết của câu gốc", () => {
    for (const id of ["how-to-book", "recurring", "cancel-policy", "check-in-qr"] as const) {
      const intent = get(id);
      const variant = intent.variants?.CUSTOMER;
      expect(variant?.answer, id).toBe(intent.answer);
      expect(variant?.links, id).toEqual(intent.links);
    }
  });

  it("withCustomerTour giữ variant Khách có sẵn (chữ, liên kết), chỉ thêm bài", () => {
    const base: Intent = {
      id: "how-to-book",
      label: "x",
      audiences: ["CUSTOMER"],
      keywords: [],
      mood: "happy",
      answer: "gốc",
      variants: {
        CUSTOMER: { answer: "riêng của khách", links: [{ label: "L", href: "/venues" }] },
      },
    };
    const wrapped = withCustomerTour(base, "book-once");
    expect(wrapped.variants?.CUSTOMER).toEqual({
      answer: "riêng của khách",
      links: [{ label: "L", href: "/venues" }],
      tour: "book-once",
    });
    // không có variant Khách: lấy câu gốc
    const plain = withCustomerTour({ ...base, variants: undefined, links: undefined }, "book-once");
    expect(plain.variants?.CUSTOMER).toMatchObject({ answer: "gốc", tour: "book-once" });
  });
});
