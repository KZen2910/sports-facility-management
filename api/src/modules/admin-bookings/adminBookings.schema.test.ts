import { describe, expect, it } from "vitest";
import {
  REASON_MESSAGE,
  adminBookingsQuerySchema,
  calendarQuerySchema,
  cancelBodySchema,
  idParamSchema,
  normalizeReason,
  normalizeSearch,
} from "./adminBookings.schema";

// admin-bookings TC-083 (schema), phần unit của TC-009, TC-010, TC-011, TC-034, TC-035, TC-054,
// TC-055. Hàm thuần, không cần DB.

type Issue = { field: string; message: string };
const issuesOf = (r: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}) => (r.error?.issues ?? []).map((i): Issue => ({ field: i.path.join("."), message: i.message }));

const list = (q: Record<string, unknown>) => adminBookingsQuerySchema.safeParse(q);
const listOk = (q: Record<string, unknown>) => {
  const r = list(q);
  if (!r.success) throw new Error(JSON.stringify(issuesOf(r)));
  return r.data;
};
const listErr = (q: Record<string, unknown>) => {
  const r = list(q);
  expect(r.success).toBe(false);
  return issuesOf(r);
};

describe("TC-083: adminBookingsQuerySchema – mặc định", () => {
  it("rỗng → sort start_asc, page 1, không from / to (service điền theo now)", () => {
    expect(listOk({})).toEqual({ sort: "start_asc", page: 1 });
  });

  it("đủ trường hợp lệ; trường lạ (bookingId, userId) bị bỏ", () => {
    expect(
      listOk({
        from: "2026-11-23",
        to: "2026-11-29",
        venueId: "2",
        courtId: "5",
        status: "CONFIRMED",
        q: "0912",
        id: "123",
        recurringId: "12",
        sort: "start_desc",
        page: "2",
        bookingId: "9",
        userId: "1",
      }),
    ).toEqual({
      from: "2026-11-23",
      to: "2026-11-29",
      venueId: 2,
      courtId: 5,
      status: "CONFIRMED",
      q: "0912",
      id: 123,
      recurringId: 12,
      sort: "start_desc",
      page: 2,
    });
  });
});

describe("TC-009, Q-QA-02: biên 92 ngày, chỉ một đầu", () => {
  it("92 ngày hợp lệ; 93 → to 'Chỉ xem tối đa 92 ngày một lần'", () => {
    expect(listOk({ from: "2026-11-23", to: "2027-02-22" }).to).toBe("2027-02-22");
    expect(listErr({ from: "2026-11-23", to: "2027-02-23" })).toEqual([
      { field: "to", message: "Chỉ xem tối đa 92 ngày một lần" },
    ]);
  });

  it("chỉ from / chỉ to (quá khứ, xa hơn 92 ngày từ hôm nay) / cùng ngày → hợp lệ", () => {
    expect(list({ from: "2026-12-01" }).success).toBe(true);
    expect(list({ to: "2026-11-16" }).success).toBe(true);
    expect(list({ to: "2027-06-30" }).success).toBe(true);
    expect(list({ from: "2026-11-23", to: "2026-11-23" }).success).toBe(true);
  });
});

describe("TC-010, Q-QA-08: to < from, q, courtId thiếu venueId", () => {
  it("to < from → to 'Ngày kết thúc phải từ ngày bắt đầu trở đi'", () => {
    expect(listErr({ from: "2026-11-29", to: "2026-11-23" })).toEqual([
      { field: "to", message: "Ngày kết thúc phải từ ngày bắt đầu trở đi" },
    ]);
  });

  it.each([
    ["a", "Nhập ít nhất 2 ký tự"],
    ["  ", "Nhập ít nhất 2 ký tự"],
    ["\t\n ", "Nhập ít nhất 2 ký tự"],
    [" a ", "Nhập ít nhất 2 ký tự"],
    ["x".repeat(101), "Tối đa 100 ký tự"],
  ])("q = %j → %s", (q, message) => {
    expect(listErr({ q })).toEqual([{ field: "q", message }]);
  });

  it("q được trim + gộp khoảng trắng trước khi đếm", () => {
    expect(listOk({ q: "  An  " }).q).toBe("An");
    expect(listOk({ q: "Nguyễn   Văn" }).q).toBe("Nguyễn Văn");
    expect(listOk({ q: `  ${"x".repeat(100)}  ` }).q).toBe("x".repeat(100));
    // NFD → NFC
    expect(listOk({ q: "Nguyễn" }).q).toBe("Nguyễn");
  });

  it("courtId thiếu venueId → courtId 'Chọn cụm sân trước khi chọn sân'", () => {
    expect(listErr({ courtId: "5" })).toEqual([
      { field: "courtId", message: "Chọn cụm sân trước khi chọn sân" },
    ]);
  });
});

describe("TC-011, Q-QA-01, Q-QA-05: tham số sai dạng → lỗi đúng trường, kể cả khi có id", () => {
  it.each([
    ["from", "2026-13-01"],
    ["from", "2026-02-30"],
    ["from", "23/11/2026"],
    ["from", ""],
    ["from", ["2026-11-23", "2026-11-24"]],
    ["from", "1999-12-31"],
    ["from", "2100-01-01"],
    ["to", "0001-01-01"],
    ["to", "9999-12-31"],
  ])("%s = %j → 'Ngày không hợp lệ'", (field, value) => {
    expect(listErr({ [field]: value })).toEqual([{ field, message: "Ngày không hợp lệ" }]);
  });

  it.each([
    ["status", "abc", "Trạng thái không hợp lệ"],
    ["status", "confirmed", "Trạng thái không hợp lệ"],
    ["status", "", "Trạng thái không hợp lệ"],
    ["page", "0", "Trang không hợp lệ"],
    ["page", "-1", "Trang không hợp lệ"],
    ["page", "1.5", "Trang không hợp lệ"],
    ["page", "abc", "Trang không hợp lệ"],
    ["page", "1001", "Trang không hợp lệ"],
    ["page", " 1", "Trang không hợp lệ"],
    ["sort", "created_desc", "Sắp xếp không hợp lệ"],
    ["sort", "abc", "Sắp xếp không hợp lệ"],
    ["venueId", "0", "Mã không hợp lệ"],
    ["venueId", "abc", "Mã không hợp lệ"],
    ["venueId", "2147483648", "Mã không hợp lệ"],
    ["id", "1.5", "Mã không hợp lệ"],
    ["recurringId", "-1", "Mã không hợp lệ"],
    ["q", ["ab", "cd"], "Từ khoá tìm kiếm không hợp lệ"],
  ])("%s = %j → %s", (field, value, message) => {
    expect(listErr({ [field]: value })).toEqual([{ field, message }]);
  });

  it("page = 1000 hợp lệ; biên 2000-01-01, 2099-12-31 hợp lệ", () => {
    expect(listOk({ page: "1000" }).page).toBe(1000);
    expect(list({ from: "2000-01-01", to: "2000-01-01" }).success).toBe(true);
    expect(list({ from: "2099-12-31" }).success).toBe(true);
    expect(list({ to: "2000-01-01" }).success).toBe(true);
  });

  it("có id / recurringId mà tham số khác sai → vẫn lỗi (Q-QA-01)", () => {
    expect(listErr({ id: "5", status: "abc" })).toEqual([
      { field: "status", message: "Trạng thái không hợp lệ" },
    ]);
    expect(listErr({ id: "5", from: "2026-02-30" })).toEqual([
      { field: "from", message: "Ngày không hợp lệ" },
    ]);
    expect(listErr({ id: "5", from: "2026-11-29", to: "2026-11-23" })).toEqual([
      { field: "to", message: "Ngày kết thúc phải từ ngày bắt đầu trở đi" },
    ]);
    expect(listErr({ id: "5", page: "0" })).toEqual([
      { field: "page", message: "Trang không hợp lệ" },
    ]);
    expect(listErr({ recurringId: "12", status: "abc" })).toEqual([
      { field: "status", message: "Trạng thái không hợp lệ" },
    ]);
  });
});

describe("TC-034, Q-QA-04: cancelBodySchema – lý do huỷ", () => {
  const reasonOf = (body: unknown) => {
    const r = cancelBodySchema.safeParse(body);
    return r.success
      ? { ok: true as const, reason: r.data.reason }
      : { ok: false as const, issues: issuesOf(r) };
  };
  const BAD = { ok: false, issues: [{ field: "reason", message: REASON_MESSAGE }] };
  const nfd300 = "ệ".normalize("NFD").repeat(300);
  const nfd301 = "ệ".normalize("NFD").repeat(301);

  it.each([
    ["thiếu", {}],
    ["không có body", undefined],
    ["null", { reason: null }],
    ["số", { reason: 123 }],
    ["rỗng", { reason: "" }],
    ["khoảng trắng", { reason: "    " }],
    ["4 ký tự", { reason: "abcd" }],
    ["4 ký tự + khoảng trắng hai đầu", { reason: "  abcd  " }],
    ["301 ký tự", { reason: "x".repeat(301) }],
    ["151 emoji 🏸 (302 đơn vị UTF-16)", { reason: "🏸".repeat(151) }],
    ["301 chữ có dấu NFD (NFC = 301)", { reason: nfd301 }],
    // BUG-03: mảng / chuỗi ở gốc → lỗi ở trường reason, không ở gốc
    ["body là mảng rỗng", []],
    ["body là mảng có lý do", ["Sân 1 hỏng lưới"]],
    ["body là chuỗi", "Sân 1 hỏng lưới"],
    // T-3: mức tối thiểu 5 không tính dấu kết hợp (.length 5 nhưng chỉ hiện 4 chữ)
    ["abcd + 1 dấu kết hợp", { reason: "abcd́" }],
    ["abc + 3 dấu kết hợp rời", { reason: "áb́ć" }],
  ])("%s → 400 'Lý do huỷ cần từ 5 đến 300 ký tự'", (_name, body) => {
    expect(reasonOf(body)).toEqual(BAD);
  });

  it.each([
    ["5 ký tự", "abcde", "abcde"],
    ["300 ký tự", "x".repeat(300), "x".repeat(300)],
    ["trim", "  Sân 1 hỏng lưới  ", "Sân 1 hỏng lưới"],
    ["xuống dòng, tab gộp thành dấu cách", "Dòng 1\nDòng 2\r\n\tDòng 3", "Dòng 1 Dòng 2 Dòng 3"],
    ["NFD → NFC", "Lưới hỏng".normalize("NFD"), "Lưới hỏng".normalize("NFC")],
    ["HTML lưu nguyên văn", "<script>alert(1)</script>", "<script>alert(1)</script>"],
    // Q-QA-04 đếm đơn vị UTF-16: emoji ngoài BMP (🏸 U+1F3F8) tính 2. Lưu ý "⚽" (U+26BD) nằm
    // trong BMP nên chỉ tính 1 – test-cases ghi ⚽ là 2 đơn vị (sai ví dụ, ghi ở design 2.10).
    ["150 emoji 🏸 (300 đơn vị UTF-16)", "🏸".repeat(150), "🏸".repeat(150)],
    ["abc🏸 (.length 5)", "abc🏸", "abc🏸"],
    ["⚽ × 300 (BMP, .length 300)", "⚽".repeat(300), "⚽".repeat(300)],
    ["300 chữ NFD → 300 NFC", nfd300, "ệ".repeat(300)],
  ])("%s → hợp lệ", (_name, input, saved) => {
    expect(reasonOf({ reason: input })).toEqual({ ok: true, reason: saved });
  });

  it.each([
    ["NUL", "abc\u0000def"],
    ["khoảng trắng độ rộng 0 (Cf)", "abc​def"],
    ["RLO (Cf)", "abc‮def"],
  ])("%s → 400 trường reason", (_name, reason) => {
    const r = reasonOf({ reason });
    expect(r.ok).toBe(false);
    expect(r.ok ? [] : r.issues.map((i) => i.field)).toEqual(["reason"]);
  });

  // BUG-02, review T-3: đúng MỘT lỗi, câu "chứa ký tự không hợp lệ"
  it.each([
    ["noncharacter U+FFFF (Cn)", "Sân 1 ￿hỏng"],
    ["surrogate lẻ cao (Cs)", "abcde\ud800"],
    ["surrogate lẻ thấp (Cs)", "\udc00abcde"],
    ["vùng dùng riêng U+E000 (Co)", "abcde"],
    ["chưa gán U+0378 (Cn)", "abcde͸"],
    ["4 dấu kết hợp liên tiếp", "abcd́́́́"],
    ["295 dấu chồng một chữ (Zalgo)", "abcde" + "́".repeat(295)],
  ])("%s → 400 'Lý do huỷ chứa ký tự không hợp lệ'", (_name, reason) => {
    expect(reasonOf({ reason })).toEqual({
      ok: false,
      issues: [{ field: "reason", message: "Lý do huỷ chứa ký tự không hợp lệ" }],
    });
  });

  it.each([
    ["3 dấu kết hợp liên tiếp", "abcdx\u0301\u0302\u0303"],
    ["emoji có biến thể U+FE0F", "Tim \u2764\ufe0f sân"],
    ["keycap 1 + U+FE0F + U+20E3 (2 dấu kết hợp)", "Sân 1\ufe0f\u20e3 hỏng"],
    ["cặp surrogate đúng 🏸", "Lưới 🏸"],
    ["abcde + 1 dấu kết hợp (5 chữ hiện)", "abcde\u0301"],
  ])("%s → hợp lệ", (_name, reason) => {
    expect(reasonOf({ reason }).ok).toBe(true);
  });

  it("trường lạ (status, cancelledBy, cancelledById, userId, totalPrice) bị bỏ", () => {
    const r = cancelBodySchema.safeParse({
      reason: "Sân 1 hỏng lưới",
      status: "CONFIRMED",
      cancelledBy: "CUSTOMER",
      cancelledById: 1,
      userId: 2,
      totalPrice: "1",
    });
    expect(r.success && r.data).toEqual({ reason: "Sân 1 hỏng lưới" });
  });

  it("normalizeReason / normalizeSearch: độ dài đếm sau chuẩn hoá", () => {
    expect(normalizeReason("  a \n\n b  ").length).toBe(3);
    expect(normalizeSearch("  An   Bình  ")).toBe("An Bình");
  });
});

describe("TC-035: idParamSchema", () => {
  it.each(["abc", "0", "-1", "1.5", "1e3", "2147483648", " 1"])("%j → 400", (id) => {
    expect(idParamSchema.safeParse({ id }).success).toBe(false);
  });
  it("2147483647 hợp lệ", () => {
    expect(idParamSchema.safeParse({ id: "2147483647" }).success).toBe(true);
  });
});

describe("TC-054, TC-055: calendarQuerySchema", () => {
  it("venueId bắt buộc; week tuỳ chọn", () => {
    expect(calendarQuerySchema.safeParse({ venueId: "2" }).data).toEqual({ venueId: 2 });
    expect(calendarQuerySchema.safeParse({ venueId: "2", week: "2026-11-26" }).data).toEqual({
      venueId: 2,
      week: "2026-11-26",
    });
  });
  it.each([
    [{}, "venueId"],
    [{ venueId: "abc" }, "venueId"],
    [{ venueId: "0" }, "venueId"],
    [{ venueId: ["1", "2"] }, "venueId"],
    [{ venueId: "1", week: "2026-11-31" }, "week"],
    [{ venueId: "1", week: "23/11/2026" }, "week"],
    [{ venueId: "1", week: "2026-1-5" }, "week"],
    [{ venueId: "1", week: "" }, "week"],
    [{ venueId: "1", week: "1999-12-31" }, "week"],
    [{ venueId: "1", week: "2100-01-01" }, "week"],
  ])("%j → 400 trường %s", (q, field) => {
    const r = calendarQuerySchema.safeParse(q);
    expect(r.success).toBe(false);
    expect(issuesOf(r).map((i) => i.field)).toEqual([field]);
  });
  it("biên 2000-01-01, 2099-12-31 hợp lệ", () => {
    expect(calendarQuerySchema.safeParse({ venueId: "1", week: "2000-01-01" }).success).toBe(true);
    expect(calendarQuerySchema.safeParse({ venueId: "1", week: "2099-12-31" }).success).toBe(true);
  });
});
