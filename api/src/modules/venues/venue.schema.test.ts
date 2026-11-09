import { describe, expect, it } from "vitest";
import { idParamSchema, statusSchema } from "../../lib/commonSchemas";
import {
  VENUE_MESSAGES as M,
  MAX_PAGE,
  createVenueSchema,
  listVenuesQuery,
  updateVenueSchema,
} from "./venue.schema";

// Unit test schema cụm sân: TC-010..TC-023, TC-063, TC-089 (test-cases.md).

const valid = {
  name: "Sân Pickleball Ánh Dương",
  slug: "san-abc",
  address: "12 Lê Lợi, Q1",
  openTime: "06:00",
  closeTime: "23:00",
};

const errorsOf = (input: Record<string, unknown>, schema = createVenueSchema) => {
  const result = schema.safeParse({ ...valid, ...input });
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join("."), i.message]));
};

describe("name (TC-010, TC-011)", () => {
  it.each(["", "   ", undefined, null])("trống (%s) → câu bắt buộc", (name) => {
    expect(errorsOf({ name })).toEqual({ name: M.nameRequired });
  });

  it("1 và 151 ký tự → câu độ dài; 2 và 150 hợp lệ", () => {
    expect(errorsOf({ name: "A" })).toEqual({ name: M.nameLength });
    expect(errorsOf({ name: "a".repeat(151) })).toEqual({ name: M.nameLength });
    expect(errorsOf({ name: "AB" })).toEqual({});
    expect(errorsOf({ name: "a".repeat(150) })).toEqual({});
  });

  it("trim khoảng trắng hai đầu", () => {
    expect(createVenueSchema.parse({ ...valid, name: "  Sân A  " }).name).toBe("Sân A");
  });

  it("150 chữ có dấu dạng NFD vẫn hợp lệ, lưu dạng NFC (Q-QA-07)", () => {
    const nfd = "ệ".repeat(150);
    expect(createVenueSchema.parse({ ...valid, name: nfd }).name).toBe("ệ".repeat(150));
  });
});

describe("address (TC-013)", () => {
  it("trống / thiếu → câu bắt buộc", () => {
    expect(errorsOf({ address: "" })).toEqual({ address: M.addressRequired });
    expect(errorsOf({ address: undefined })).toEqual({ address: M.addressRequired });
  });

  it("4 và 256 → câu độ dài; 5 và 255 hợp lệ", () => {
    expect(errorsOf({ address: "abcd" })).toEqual({ address: M.addressLength });
    expect(errorsOf({ address: "a".repeat(256) })).toEqual({ address: M.addressLength });
    expect(errorsOf({ address: "abcde" })).toEqual({});
    expect(errorsOf({ address: "a".repeat(255) })).toEqual({});
  });
});

describe("description (TC-014)", () => {
  it.each([undefined, null, "", "   "])("%s → null", (description) => {
    expect(createVenueSchema.parse({ ...valid, description }).description).toBeNull();
  });

  it("2.000 hợp lệ, 2.001 lỗi", () => {
    expect(errorsOf({ description: "a".repeat(2000) })).toEqual({});
    expect(errorsOf({ description: "a".repeat(2001) })).toEqual({
      description: M.descriptionLength,
    });
  });

  it("thẻ HTML được giữ nguyên văn (Q-QA-03)", () => {
    const description = "<script>alert(1)</script>";
    expect(createVenueSchema.parse({ ...valid, description }).description).toBe(description);
  });
});

describe("slug (TC-015..TC-017)", () => {
  it.each(["san-abc", "abc", "a".repeat(100), "123", "san-1-2"])("'%s' hợp lệ", (slug) => {
    expect(errorsOf({ slug })).toEqual({});
  });

  it.each([
    "ab",
    "a".repeat(101),
    "sân-abc",
    "san abc",
    "san_abc",
    "san@abc",
    "-san",
    "san-",
    "san--abc",
    "san/abc",
  ])("'%s' → câu slug sai", (slug) => {
    expect(errorsOf({ slug })).toEqual({ slug: M.slugInvalid });
  });

  it("trống / thiếu → câu bắt buộc; trim + chữ thường", () => {
    expect(errorsOf({ slug: "" })).toEqual({ slug: M.slugRequired });
    expect(errorsOf({ slug: undefined })).toEqual({ slug: M.slugRequired });
    expect(createVenueSchema.parse({ ...valid, slug: "  San-ABC  " }).slug).toBe("san-abc");
  });
});

describe("openTime / closeTime (TC-018..TC-023)", () => {
  it.each(["00:00", "06:00", "06:30", "23:00"])("openTime '%s' hợp lệ", (openTime) => {
    expect(errorsOf({ openTime, closeTime: "24:00" })).toEqual({});
  });

  it.each([
    "6:00",
    "06:15",
    "06:45",
    "06:59",
    "23:30",
    "24:00",
    "25:00",
    "ab:cd",
    "06:00:00",
    " 06:00",
    600,
  ])("openTime '%s' → lỗi", (openTime) => {
    expect(errorsOf({ openTime })).toEqual({ openTime: M.openTimeInvalid });
  });

  it.each(["01:00", "23:30", "24:00"])("closeTime '%s' hợp lệ", (closeTime) => {
    expect(errorsOf({ openTime: "00:00", closeTime })).toEqual({});
  });

  it("closeTime 24:00 giữ nguyên chuỗi", () => {
    expect(createVenueSchema.parse({ ...valid, closeTime: "24:00" }).closeTime).toBe("24:00");
  });

  it.each(["24:30", "24:01", "00:00", "00:30", "23:15", "25:00"])(
    "closeTime '%s' → lỗi",
    (closeTime) => {
      expect(errorsOf({ closeTime })).toEqual({ closeTime: M.closeTimeInvalid });
    },
  );

  it.each([
    ["10:00", "10:00"],
    ["10:00", "09:00"],
    ["22:00", "06:00"],
  ])("%s / %s → giờ đóng phải sau giờ mở", (openTime, closeTime) => {
    expect(errorsOf({ openTime, closeTime })).toEqual({ closeTime: M.closeNotAfterOpen });
  });

  it("khung dưới 1 giờ lỗi; đúng 1 giờ và cả ngày hợp lệ", () => {
    expect(errorsOf({ openTime: "10:00", closeTime: "10:30" })).toEqual({
      closeTime: M.minOpenDuration,
    });
    expect(errorsOf({ openTime: "23:00", closeTime: "23:30" })).toEqual({
      closeTime: M.minOpenDuration,
    });
    expect(errorsOf({ openTime: "10:00", closeTime: "11:00" })).toEqual({});
    expect(errorsOf({ openTime: "23:00", closeTime: "24:00" })).toEqual({});
    expect(errorsOf({ openTime: "00:00", closeTime: "24:00" })).toEqual({});
  });
});

describe("bỏ trường lạ, confirmOutsideHours (TC-026, TC-089)", () => {
  it("không nhận isActive / id từ body", () => {
    const parsed = createVenueSchema.parse({ ...valid, isActive: false, id: 9 });
    expect(parsed).not.toHaveProperty("isActive");
    expect(parsed).not.toHaveProperty("id");
  });

  it("confirmOutsideHours mặc định false, chuỗi 'true' → lỗi", () => {
    expect(updateVenueSchema.parse(valid).confirmOutsideHours).toBe(false);
    expect(
      updateVenueSchema.parse({ ...valid, confirmOutsideHours: true }).confirmOutsideHours,
    ).toBe(true);
    expect(errorsOf({ confirmOutsideHours: "true" }, updateVenueSchema)).toEqual({
      confirmOutsideHours: M.confirmInvalid,
    });
  });
});

describe("listVenuesQuery (TC-063)", () => {
  it("mặc định", () => {
    expect(listVenuesQuery.parse({})).toEqual({ status: "all", page: 1, pageSize: 20 });
  });

  it("ép kiểu và trim q; q rỗng → không lọc", () => {
    expect(
      listVenuesQuery.parse({ q: "  sao  ", page: "2", pageSize: "50", status: "active" }),
    ).toEqual({ q: "sao", status: "active", page: 2, pageSize: 50 });
    expect(listVenuesQuery.parse({ q: "   " }).q).toBeUndefined();
  });

  it.each([
    { status: "foo" },
    { status: "ACTIVE" },
    { page: "0" },
    { page: "-1" },
    { page: "abc" },
    { page: "1.5" },
    { page: "10001" },
    { page: "2147483647" },
    { pageSize: "0" },
    { pageSize: "51" },
    { q: "a".repeat(101) },
  ])("%o → lỗi", (query) => {
    expect(listVenuesQuery.safeParse(query).success).toBe(false);
  });
});

describe("listVenuesQuery – page tối đa, q chuẩn hoá NFC", () => {
  it("page = MAX_PAGE hợp lệ; vượt → câu 'Số trang không hợp lệ'", () => {
    expect(listVenuesQuery.parse({ page: String(MAX_PAGE) }).page).toBe(10000);
    const r = listVenuesQuery.safeParse({ page: "10001" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(M.pageInvalid);
  });

  it("q dạng NFD được chuẩn hoá NFC và cắt khoảng trắng", () => {
    const nfd = "  Sân Việt  ".normalize("NFD");
    expect(listVenuesQuery.parse({ q: nfd }).q).toBe("Sân Việt".normalize("NFC"));
  });

  it("q NFD đếm độ dài theo NFC: 100 chữ 'ệ' (NFD 300 mã) vẫn hợp lệ", () => {
    const q = "ệ".repeat(100).normalize("NFD");
    expect(listVenuesQuery.safeParse({ q }).success).toBe(true);
  });

  it("q chỉ có khoảng trắng → bỏ qua", () => {
    expect(listVenuesQuery.parse({ q: "   " }).q).toBeUndefined();
  });
});

describe("idParamSchema, statusSchema", () => {
  it.each(["abc", "0", "-1", "1.5", "99999999999"])("id '%s' → lỗi", (id) => {
    expect(idParamSchema.safeParse({ id }).success).toBe(false);
  });

  it("id hợp lệ", () => {
    expect(idParamSchema.parse({ id: "2147483647" })).toEqual({ id: 2147483647 });
  });

  it.each([{}, { isActive: "false" }, { isActive: 0 }, { isActive: null }])(
    "status %o → lỗi",
    (body) => {
      expect(statusSchema.safeParse(body).success).toBe(false);
    },
  );
});
