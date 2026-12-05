import { describe, expect, it } from "vitest";
import { MAX_DAYS_AHEAD } from "@/features/browse/dates";
import { EXPORT_SHEET_COUNT, MAX_EXPORT_DAYS } from "@/features/excel-export/constants";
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

describe("config: 11 bài (BR-01, BR-04)", () => {
  it("có đúng 11 bài, id không trùng, mỗi bài 3–8 bước, id bước không trùng trong bài", () => {
    expect(tours).toHaveLength(11);
    expect(new Set(tours.map((t) => t.id)).size).toBe(11);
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
    expect(toursFor("ADMIN").map((t) => t.id)).toEqual([
      "admin-pricing",
      "admin-tasks",
      "admin-export",
    ]);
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

  it("mốc hoàn tất chỉ ở hai bài đặt sân và bài xuất Excel (tự bấm xong mới có)", () => {
    expect(tours.filter((t) => t.doneWhen).map((t) => t.id)).toEqual([
      "book-once",
      "book-recurring",
      "admin-export",
    ]);
  });
});

describe("config: bài 'Xuất báo cáo Excel' (excel-export BR-10, TC-N01..N05)", () => {
  const tour = tours.find((t) => t.id === "admin-export");
  const steps = tour?.steps ?? [];

  it("khai báo đúng: Quản lý, startHref /admin/bookings, mốc xong là dòng 'Đã tải file Excel'", () => {
    expect(tour).toBeDefined();
    expect(tour).toMatchObject({
      title: "Xuất báo cáo Excel",
      audiences: ["ADMIN"],
      version: 1,
      minutes: 2,
      startHref: "/admin/bookings",
      doneWhen: "bookings-export-done",
    });
  });

  it("đúng 4 bước đều chỉ xem (không bước nào chờ bấm)", () => {
    expect(steps.map((s) => [s.id, s.kind, s.target, s.alt])).toEqual([
      ["range", "show", "bookings-date-range", "bookings-filter-button"],
      ["filters", "show", "bookings-filters", "bookings-filter-button"],
      ["export", "show", "bookings-export", undefined],
      ["sheets", "show", null, undefined],
    ]);
  });

  it("chữ: bước 3 'Rái Cá không bấm thay bạn'; số ngày và số sheet lấy từ hằng số", () => {
    expect(steps[2]?.text).toContain("Rái Cá không bấm thay bạn");
    expect(steps[0]?.text).toContain(`tối đa ${MAX_EXPORT_DAYS} ngày`);
    expect(steps[3]?.text).toContain(`${EXPORT_SHEET_COUNT} sheet`);
  });

  it("nút Xuất Excel là phần tử 'ghi / nặng': WRITE_TARGETS có 10 tên gồm bookings-export", () => {
    expect(WRITE_TARGETS).toHaveLength(10);
    expect(WRITE_TARGETS).toContain("bookings-export");
  });

  it("bước chờ bấm vào nút Xuất Excel không được phép (mô phỏng bài giả)", () => {
    const fake: Tour = {
      id: "admin-export",
      title: "Bài giả",
      audiences: ["ADMIN"],
      version: 1,
      minutes: 1,
      startHref: "/admin/bookings",
      steps: [
        {
          id: "x",
          path: "/admin/bookings",
          target: "bookings-export",
          kind: "await-click",
          text: "Bấm nút",
        },
      ],
    };
    const violations = fake.steps.filter(
      (s) => s.target && WRITE_TARGETS.includes(s.target) && s.kind !== "show",
    );
    expect(violations).toHaveLength(1);
  });

  it("thêm đúng 5 tên đích; /admin/bookings có trong RoutePattern (matchRoute)", () => {
    for (const name of [
      "bookings-date-range",
      "bookings-filters",
      "bookings-filter-button",
      "bookings-export",
      "bookings-export-done",
    ] as const) {
      expect(TOUR_TARGETS).toContain(name);
    }
    expect(TOUR_TARGETS).toHaveLength(49);
    expect(matchRoute("/admin/bookings", "/admin/bookings")).toBe(true);
  });
});
