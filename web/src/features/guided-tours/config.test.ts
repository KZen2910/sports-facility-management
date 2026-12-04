import { describe, expect, it } from "vitest";
import { MAX_DAYS_AHEAD } from "@/features/browse/dates";
import {
  ACTIVE_RECURRING_LIMIT,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  SLOT_MINUTES,
} from "@/features/booking/constants";
import { CANCEL_MIN_HOURS } from "@/features/chat-widget/config";
import { ROLES } from "@/lib/roles";
import { PRIMARY_TOUR, TOURS, getTour, toursFor, type Tour } from "./config";
import { matchRoute } from "./routes";
import { TOUR_TARGETS, WRITE_TARGETS } from "./targets";

const tours = TOURS as readonly Tour[];
const VIETNAMESE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

describe("config: 10 bài (BR-01, BR-04)", () => {
  it("có đúng 10 bài, id không trùng, mỗi bài 3–8 bước, id bước không trùng trong bài", () => {
    expect(tours).toHaveLength(10);
    expect(new Set(tours.map((t) => t.id)).size).toBe(10);
    for (const tour of tours) {
      expect(tour.steps.length, tour.id).toBeGreaterThanOrEqual(3);
      expect(tour.steps.length, tour.id).toBeLessThanOrEqual(8);
      expect(new Set(tour.steps.map((s) => s.id)).size, tour.id).toBe(tour.steps.length);
    }
  });

  it("chữ bong bóng ≤ 160 ký tự và có dấu tiếng Việt (AC-06.6)", () => {
    for (const tour of tours) {
      expect(VIETNAMESE.test(tour.title), tour.id).toBe(true);
      for (const step of tour.steps) {
        for (const text of [step.text, step.missingText].filter((v): v is string => !!v)) {
          expect(text.length, `${tour.id}/${step.id}`).toBeLessThanOrEqual(160);
          expect(VIETNAMESE.test(text), `${tour.id}/${step.id}: ${text}`).toBe(true);
        }
      }
    }
  });

  it("phần tử ghi dữ liệu không bao giờ là 'await-click' (BR-02)", () => {
    for (const tour of tours) {
      for (const step of tour.steps) {
        if (step.target && WRITE_TARGETS.includes(step.target)) {
          expect(step.kind, `${tour.id}/${step.id}`).toBe("show");
        }
      }
    }
  });

  it("mỗi vai trò có bài chính thuộc đúng vai trò", () => {
    for (const role of ROLES) {
      const main = getTour(PRIMARY_TOUR[role]);
      expect(main, role).toBeDefined();
      expect(main?.audiences).toContain(role);
    }
  });

  it("danh sách theo vai trò: khách chưa đăng nhập 1 bài; Khách / Nhân viên / Quản lý không thấy bài của nhau (Q5, Q6)", () => {
    expect(toursFor(null).map((t) => t.id)).toEqual(["browse-guest"]);
    expect(toursFor("CUSTOMER").map((t) => t.id)).toEqual([
      "book-once",
      "book-recurring",
      "cancel-booking",
      "checkin-qr",
    ]);
    expect(toursFor("STAFF").map((t) => t.id)).toEqual([
      "staff-checkin",
      "staff-scan",
      "staff-tasks",
    ]);
    expect(toursFor("ADMIN").map((t) => t.id)).toEqual(["admin-pricing", "admin-tasks"]);
  });

  it("mọi target / alt / doneWhen nằm trong TOUR_TARGETS; startHref và next.href là đường dẫn tĩnh", () => {
    for (const tour of tours) {
      expect(
        matchRoute(tour.steps[0].path, tour.startHref) || tour.steps[0].path === "/venues",
      ).toBe(true);
      if (tour.doneWhen) expect(TOUR_TARGETS).toContain(tour.doneWhen);
      for (const step of tour.steps) {
        if (step.target) expect(TOUR_TARGETS).toContain(step.target);
        if (step.alt) expect(TOUR_TARGETS).toContain(step.alt);
        if (step.next && "href" in step.next) {
          expect(step.next.href).toMatch(/^\/[a-z/]+$/);
        }
        if (step.missingTour) expect(getTour(step.missingTour)).toBeDefined();
      }
    }
  });

  it("số trong chữ khớp hằng số đang chạy (không chép tay)", () => {
    const all = tours.flatMap((t) => t.steps.map((s) => s.text)).join("\n");
    expect(all).toContain(`${CANCEL_MIN_HOURS} giờ`);
    expect(all).toContain(`${MAX_DAYS_AHEAD} ngày`);
    expect(all).toContain(`${RECURRING_MIN_WEEKS} đến ${RECURRING_MAX_WEEKS} tuần`);
    expect(all).toContain(`${SLOT_MINUTES} phút`);
    expect(all).toContain(
      `${String(MIN_DURATION_MINUTES / 60)} đến ${String(MAX_DURATION_MINUTES / 60)} giờ`,
    );
    expect(all).toContain(`${ACTIVE_RECURRING_LIMIT} chuỗi`);
  });

  it("mốc hoàn tất chỉ ở bài đặt sân", () => {
    expect(tours.filter((t) => t.doneWhen).map((t) => t.id)).toEqual([
      "book-once",
      "book-recurring",
    ]);
  });
});
