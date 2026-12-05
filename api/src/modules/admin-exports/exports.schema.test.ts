import { describe, expect, it } from "vitest";
import { adminBookingsQuerySchema } from "../admin-bookings/adminBookings.schema";
import {
  EXPORT_MESSAGES,
  MAX_EXPORT_DAYS,
  MAX_EXPORT_ROWS,
  exportQuerySchema,
} from "./exports.schema";

// excel-export TC-A01..A12 (unit, không DB): schema tham số của GET /api/admin/exports/bookings.

type Issue = { field: string; message: string };
const parse = (q: Record<string, unknown>) => exportQuerySchema.safeParse(q);
const ok = (q: Record<string, unknown>) => {
  const r = parse(q);
  if (!r.success) throw new Error(JSON.stringify(r.error.issues));
  return r.data;
};
const err = (q: Record<string, unknown>): Issue[] => {
  const r = parse(q);
  expect(r.success, JSON.stringify(q)).toBe(false);
  return (r.error?.issues ?? []).map((i) => ({ field: i.path.join("."), message: i.message }));
};
const messages = (q: Record<string, unknown>) => err(q).map((i) => i.message);
const RANGE = { from: "2026-12-01", to: "2026-12-31" };

describe("excel-export TC-A01: mặc định", () => {
  it("chỉ from + to → sort start_asc, không bộ lọc nào khác", () => {
    expect(ok(RANGE)).toEqual({ ...RANGE, sort: "start_asc" });
  });

  it("đủ bộ lọc (chuỗi từ query string ép sang số)", () => {
    expect(
      ok({
        ...RANGE,
        venueId: "2",
        courtId: "5",
        status: "CONFIRMED",
        q: "an",
        sort: "start_desc",
      }),
    ).toEqual({
      ...RANGE,
      venueId: 2,
      courtId: 5,
      status: "CONFIRMED",
      q: "an",
      sort: "start_desc",
    });
  });
});

describe("excel-export TC-A02: from / to bắt buộc", () => {
  it.each([[{ to: RANGE.to }], [{ from: RANGE.from }], [{}], [{ from: "", to: RANGE.to }]])(
    "%j → 'Chọn khoảng ngày cần xuất'",
    (q) => {
      expect(messages(q)).toContain(EXPORT_MESSAGES.dateRequired);
    },
  );

  it("mảng (from=a&from=b) → 400, không nuốt thành ngày", () => {
    expect(err({ from: ["2026-12-01", "2026-12-02"], to: RANGE.to }).length).toBeGreaterThan(0);
  });
});

describe("excel-export TC-A03/A04: to ≥ from, tối đa 92 ngày", () => {
  it("to trước from → câu của danh sách đơn; from = to hợp lệ", () => {
    expect(messages({ from: "2026-12-05", to: "2026-12-04" })).toEqual([
      "Ngày kết thúc phải từ ngày bắt đầu trở đi",
    ]);
    expect(ok({ from: "2026-12-05", to: "2026-12-05" }).from).toBe("2026-12-05");
  });

  it("92 ngày hợp lệ, 93 ngày bị từ chối với câu của file xuất", () => {
    expect(MAX_EXPORT_DAYS).toBe(92);
    expect(parse({ from: "2026-10-01", to: "2026-12-31" }).success).toBe(true);
    expect(messages({ from: "2026-10-01", to: "2027-01-01" })).toEqual([
      "Chỉ xuất tối đa 92 ngày một lần",
    ]);
    expect(messages({ from: "2026-02-28", to: "2026-05-31" })).toEqual([
      EXPORT_MESSAGES.rangeTooLong,
    ]);
    expect(parse({ from: "2028-01-01", to: "2028-03-31" }).success).toBe(true); // 91 ngày, năm nhuận
  });
});

describe("excel-export TC-A05/A06: ngày 2000–2099, ngày có thật", () => {
  it("biên 2000-01-01 và 2099-12-31 hợp lệ; ngoài biên → 'Ngày không hợp lệ'", () => {
    expect(parse({ from: "2000-01-01", to: "2000-01-31" }).success).toBe(true);
    expect(parse({ from: "2099-12-01", to: "2099-12-31" }).success).toBe(true);
    for (const q of [
      { from: "1999-12-31", to: "2000-01-02" },
      { from: "2099-12-30", to: "2100-01-01" },
      { from: "0000-01-01", to: "0000-01-02" },
      { from: "9999-12-30", to: "9999-12-31" },
    ]) {
      expect(messages(q)).toContain("Ngày không hợp lệ");
    }
  });

  it.each([
    "2026-02-30",
    "2026-13-01",
    "2026-00-10",
    "05/12/2026",
    "2026-1-5",
    "20261205",
    "2026-12-05T00:00:00Z",
    " 2026-12-05",
  ])("%s → 400", (from) => {
    expect(err({ from, to: "2026-12-31" }).length).toBeGreaterThan(0);
  });
});

describe("excel-export TC-A07: tham số lạ bị từ chối", () => {
  it.each(["id", "recurringId", "customerId", "page", "foo", "userId"])("%s=1 → 400", (key) => {
    expect(messages({ ...RANGE, [key]: "1" })).toEqual([EXPORT_MESSAGES.unsupported]);
  });
});

describe("excel-export TC-A08..A11: bộ lọc dùng lại của danh sách đơn", () => {
  it("courtId cần venueId", () => {
    expect(err({ ...RANGE, courtId: "3" })).toEqual([
      { field: "courtId", message: "Chọn cụm sân trước khi chọn sân" },
    ]);
    expect(ok({ ...RANGE, venueId: "1", courtId: "3" }).courtId).toBe(3);
  });

  it.each(["0", "-1", "1.5", "abc", "", "10000000000", "1e3"])("venueId=%j → 400", (venueId) => {
    expect(err({ ...RANGE, venueId }).length).toBeGreaterThan(0);
  });

  it("venueId lặp → 400", () => {
    expect(err({ ...RANGE, venueId: ["1", "2"] }).length).toBeGreaterThan(0);
  });

  it("status: 4 giá trị hợp lệ, giá trị khác → 400", () => {
    for (const status of ["PENDING", "CONFIRMED", "CHECKED_IN", "CANCELLED"]) {
      expect(ok({ ...RANGE, status }).status).toBe(status);
    }
    for (const status of ["confirmed", "PAID", ""])
      expect(err({ ...RANGE, status }).length).toBe(1);
  });

  it("q: 2–100 ký tự sau khi chuẩn hoá, cùng kết quả với danh sách đơn", () => {
    const cases = ["a", "ab", "x".repeat(100), "x".repeat(101), "  a  ", "a   b", "   ", "😀😀"];
    for (const q of cases) {
      const exported = parse({ ...RANGE, q }).success;
      const listed = adminBookingsQuerySchema.safeParse({ q }).success;
      expect(exported, JSON.stringify(q)).toBe(listed);
    }
    expect(parse({ ...RANGE, q: "ab" }).success).toBe(true);
    expect(parse({ ...RANGE, q: "a" }).success).toBe(false);
    expect(ok({ ...RANGE, q: "a   b" }).q).toBe("a b");
  });

  it("sort: chỉ start_asc / start_desc", () => {
    expect(ok({ ...RANGE, sort: "start_desc" }).sort).toBe("start_desc");
    for (const sort of ["id_asc", "", "START_ASC"]) expect(err({ ...RANGE, sort }).length).toBe(1);
  });
});

describe("excel-export TC-I03: hằng số và câu thông báo", () => {
  it("giới hạn lấy từ hằng số", () => {
    expect(MAX_EXPORT_ROWS).toBe(50_000);
    expect(EXPORT_MESSAGES.tooLarge).toBe(
      "Quá nhiều đơn để xuất (tối đa 50.000), vui lòng thu hẹp khoảng ngày hoặc lọc theo cụm",
    );
  });
});
