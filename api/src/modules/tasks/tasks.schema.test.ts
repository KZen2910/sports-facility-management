import { describe, expect, it } from "vitest";
import {
  assigneeQuerySchema,
  boardQuerySchema,
  createBodySchema,
  deleteQuerySchema,
  descriptionSchema,
  dueAtSchema,
  moveBodySchema,
  titleSchema,
  transitionBodySchema,
  updateBodySchema,
} from "./tasks.schema";

const messages = (r: { success: boolean; error?: { issues: Array<{ message: string }> } }) =>
  r.success ? [] : (r.error?.issues ?? []).map((i) => i.message);
const paths = (r: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }) =>
  r.success ? [] : (r.error?.issues ?? []).map((i) => i.path.join("."));

const LEN = "Tiêu đề từ 3 đến 120 ký tự";
const BAD = "Tiêu đề chứa ký tự không hợp lệ";
const UNKNOWN = "Dữ liệu có trường không được phép";

describe("tasks TC-018: titleSchema", () => {
  it.each([
    [undefined, LEN],
    [null, LEN],
    [123, LEN],
    ["", LEN],
    ["   ", LEN],
    ["ab", LEN],
    ["  ab  ", LEN],
    ["a".repeat(121), LEN],
    ["😀".repeat(61), LEN],
    ["Abc\u0000", BAD],
    ["Abc‮def", BAD],
    ["Dòng 1\nDòng 2", BAD],
    ["Abc​def", BAD],
  ])("%j → %s", (input, msg) => {
    expect(messages(titleSchema.safeParse(input))).toEqual([msg]);
  });

  it("biên hợp lệ; gộp khoảng trắng (kể cả tab); NFC; emoji đếm .length (Q-QA-11)", () => {
    expect(titleSchema.parse("abc")).toBe("abc");
    expect(titleSchema.parse("a".repeat(120))).toHaveLength(120);
    expect(titleSchema.parse("  Thay   lưới\tsân  ")).toBe("Thay lưới sân");
    const nfd = "Thay lưới".normalize("NFD");
    expect(titleSchema.parse(nfd)).toBe("Thay lưới".normalize("NFC"));
    expect(titleSchema.parse("😀".repeat(60))).toHaveLength(120);
  });
});

describe("tasks TC-019: descriptionSchema", () => {
  it("rỗng / toàn khoảng trắng / null → null; giữ xuống dòng; \\r\\n → \\n; tab hợp lệ", () => {
    expect(descriptionSchema.parse(null)).toBeNull();
    expect(descriptionSchema.parse("")).toBeNull();
    expect(descriptionSchema.parse("   ")).toBeNull();
    expect(descriptionSchema.parse("Dòng 1\r\nDòng 2")).toBe("Dòng 1\nDòng 2");
    expect(descriptionSchema.parse("  \nA\n  ")).toBe("A");
    expect(descriptionSchema.parse("a\tb")).toBe("a\tb");
    expect(descriptionSchema.parse("<b>x</b>")).toBe("<b>x</b>");
    expect(descriptionSchema.parse("x".repeat(2000))).toHaveLength(2000);
  });
  it.each([
    ["x".repeat(2001), "Mô tả tối đa 2.000 ký tự"],
    ["a\u0007b", "Mô tả chứa ký tự không hợp lệ"],
    ["a‮b", "Mô tả chứa ký tự không hợp lệ"],
    ["á̂̃̄̅", "Mô tả chứa ký tự không hợp lệ"],
    ["a\rb", "Mô tả chứa ký tự không hợp lệ"],
    [5, "Mô tả chứa ký tự không hợp lệ"],
  ])("%j → %s", (input, msg) => {
    expect(messages(descriptionSchema.safeParse(input))).toEqual([msg]);
  });
});

describe("tasks TC-020: dueAtSchema (bước 15 phút, bắt buộc múi giờ)", () => {
  it("hợp lệ: Z và +07:00 cùng thời điểm", () => {
    expect(dueAtSchema.parse("2026-11-24T17:00:00+07:00").toISOString()).toBe(
      "2026-11-24T10:00:00.000Z",
    );
    expect(dueAtSchema.parse("2026-11-24T10:00:00Z").toISOString()).toBe(
      "2026-11-24T10:00:00.000Z",
    );
    expect(dueAtSchema.parse("2026-11-24T10:15:00.000Z").toISOString()).toBe(
      "2026-11-24T10:15:00.000Z",
    );
  });
  it.each([
    ["2026-11-24T10:10:00Z", "Hạn theo bước 15 phút"],
    ["2026-11-24T10:15:30Z", "Hạn theo bước 15 phút"],
    ["2026-11-24T10:15:00.500Z", "Hạn theo bước 15 phút"],
    ["2026-11-24T17:00:00", "Hạn không hợp lệ"],
    ["24/11/2026 17:00", "Hạn không hợp lệ"],
    [1764000000000, "Hạn không hợp lệ"],
  ])("%j → %s", (input, msg) => {
    expect(messages(dueAtSchema.safeParse(input))).toEqual([msg]);
  });
});

describe("tasks TC-021, TC-025, TC-027, TC-103: createBodySchema", () => {
  it("sân + đơn cùng lúc → path bookingId", () => {
    const r = createBodySchema.safeParse({ title: "Abc", courtId: 1, bookingId: 2 });
    expect(paths(r)).toEqual(["bookingId"]);
    expect(messages(r)).toEqual(["Chỉ gắn một sân hoặc một đơn"]);
    expect(createBodySchema.safeParse({ title: "Abc", courtId: 1, bookingId: null }).success).toBe(
      true,
    );
    expect(
      createBodySchema.safeParse({ title: "Abc", courtId: null, bookingId: null }).success,
    ).toBe(true);
  });

  it.each([
    "status",
    "position",
    "createdById",
    "version",
    "completedAt",
    "id",
    "createdAt",
    "assignee",
    "isAdmin",
    "userId",
    "constructor",
  ])("trường lạ %s → %s", (key) => {
    const r = createBodySchema.safeParse({ title: "Abc", [key]: 1 });
    expect(messages(r)).toEqual([UNKNOWN]);
  });

  it("__proto__ trong JSON thô → trường lạ", () => {
    const body: unknown = JSON.parse('{"__proto__":{"status":"DONE"},"title":"Abc"}');
    expect(messages(createBodySchema.safeParse(body))).toEqual([UNKNOWN]);
  });

  it.each(["1", 0, -1, 1.5, 2147483648, true])(
    "courtId / bookingId / assigneeId = %j → 400",
    (v) => {
      for (const key of ["courtId", "bookingId", "assigneeId"]) {
        const r = createBodySchema.safeParse({ title: "Abc", [key]: v });
        expect(paths(r)).toEqual([key]);
      }
    },
  );

  it("body không phải object → câu JSON", () => {
    expect(messages(createBodySchema.safeParse([]))).toEqual(["Dữ liệu gửi lên phải là JSON"]);
    expect(messages(createBodySchema.safeParse(undefined))).toEqual([
      "Dữ liệu gửi lên phải là JSON",
    ]);
  });
});

describe("tasks TC-036, TC-038, TC-040: updateBodySchema", () => {
  it("chỉ có version → Không có thay đổi; thiếu / sai version → path version", () => {
    expect(messages(updateBodySchema.safeParse({ version: 1 }))).toEqual(["Không có thay đổi"]);
    for (const version of [undefined, "3", -1, 1.5, 2147483648]) {
      expect(paths(updateBodySchema.safeParse({ version, title: "Abc" }))).toContain("version");
    }
  });
  it("vắng ≠ null (giữ / bỏ); trường lạ status → 400", () => {
    expect(updateBodySchema.parse({ version: 1, dueAt: null })).toEqual({
      version: 1,
      dueAt: null,
    });
    expect(updateBodySchema.parse({ version: 1, description: null })).toEqual({
      version: 1,
      description: null,
    });
    expect(updateBodySchema.parse({ version: 1, title: "Abc" })).toEqual({
      version: 1,
      title: "Abc",
    });
    expect(messages(updateBodySchema.safeParse({ version: 1, status: "DONE" }))).toEqual([UNKNOWN]);
    expect(paths(updateBodySchema.safeParse({ version: 1, courtId: 1, bookingId: 2 }))).toEqual([
      "bookingId",
    ]);
  });
});

describe("tasks TC-055, TC-058: moveBodySchema", () => {
  it("afterId mặc định null; về Mới kèm assigneeId (kể cả null) → 400 (Q-QA-06)", () => {
    expect(moveBodySchema.parse({ version: 1, status: "ASSIGNED" })).toEqual({
      version: 1,
      status: "ASSIGNED",
      afterId: null,
    });
    for (const assigneeId of [5, null]) {
      const r = moveBodySchema.safeParse({ version: 1, status: "NEW", assigneeId });
      expect(paths(r)).toEqual(["assigneeId"]);
      expect(messages(r)).toEqual(["Việc ở Mới không có người làm"]);
    }
  });
  it.each([
    [{ version: 1, status: "abc" }, "status"],
    [{ version: 1, status: "done" }, "status"],
    [{ version: 1 }, "status"],
    [{ status: "DONE" }, "version"],
    [{ version: "3", status: "DONE" }, "version"],
    [{ version: 1, status: "DONE", afterId: 0 }, "afterId"],
    [{ version: 1, status: "DONE", afterId: "5" }, "afterId"],
    [{ version: 1, status: "DONE", afterId: 1.5 }, "afterId"],
    [{ version: 1, status: "DONE", position: 0 }, ""],
    [{ version: 1, status: "DONE", title: "Abc" }, ""],
  ])("%j → lỗi ở %s", (body, path) => {
    expect(paths(moveBodySchema.safeParse(body))).toContain(path);
  });
});

describe("tasks TC-064: deleteQuerySchema", () => {
  it.each([
    {},
    { version: "abc" },
    { version: "-1" },
    { version: "1.5" },
    { version: "2147483648" },
    { version: "" },
    { version: ["1", "2"] },
  ])("%j → 400 version", (q) => {
    expect(paths(deleteQuerySchema.safeParse(q))).toEqual(["version"]);
  });
  it("chuỗi chữ số → số", () => {
    expect(deleteQuerySchema.parse({ version: "2" })).toEqual({ version: 2 });
    expect(deleteQuerySchema.parse({ version: "0", foo: "x" })).toEqual({ version: 0 });
  });
});

describe("tasks TC-079: transitionBodySchema", () => {
  it("NEW → 400; trường lạ → 400; 3 trạng thái hợp lệ", () => {
    expect(paths(transitionBodySchema.safeParse({ version: 1, status: "NEW" }))).toEqual([
      "status",
    ]);
    expect(paths(transitionBodySchema.safeParse({ status: "DONE" }))).toEqual(["version"]);
    for (const key of ["title", "assigneeId", "dueAt", "position", "courtId"]) {
      expect(
        messages(transitionBodySchema.safeParse({ version: 1, status: "DONE", [key]: 1 })),
      ).toEqual([UNKNOWN]);
    }
    for (const status of ["ASSIGNED", "IN_PROGRESS", "DONE"]) {
      expect(transitionBodySchema.safeParse({ version: 0, status }).success).toBe(true);
    }
  });
});

describe("tasks TC-008, TC-009, TC-104: boardQuerySchema – sai bị bỏ qua, không 400 (TL-8)", () => {
  it.each([
    { due: "abc" },
    { due: "OVERDUE" },
    { venueId: "0" },
    { venueId: "abc" },
    { venueId: "-1" },
    { venueId: "2147483648" },
    { venueId: "1.5" },
    { venueId: "" },
    { assigneeId: "foo" },
    { assigneeId: "0" },
    { due: ["today", "none"] },
  ])("%j → Tất cả", (q) => {
    const r = boardQuerySchema.safeParse(q);
    expect(r.success).toBe(true);
    expect(r.data).toEqual({ doneLimit: 20 });
  });
  it("giá trị đúng giữ; tham số lạ bị bỏ", () => {
    expect(
      boardQuerySchema.parse({ venueId: "5", assigneeId: "unassigned", due: "overdue", foo: "1" }),
    ).toEqual({ venueId: 5, assigneeId: "unassigned", due: "overdue", doneLimit: 20 });
    expect(boardQuerySchema.parse({ venueId: "none", assigneeId: "inactive" })).toMatchObject({
      venueId: "none",
      assigneeId: "inactive",
    });
    expect(boardQuerySchema.parse({ due: "overdue", venueId: "abc" })).toEqual({
      due: "overdue",
      doneLimit: 20,
    });
  });
  it.each([
    [undefined, 20],
    ["20", 20],
    ["40", 40],
    ["500", 500],
    ["21", 20],
    ["0", 20],
    ["520", 20],
    ["-20", 20],
    ["abc", 20],
    ["20.0", 20],
    ["1e2", 20],
  ])("doneLimit %j → %d", (doneLimit, n) => {
    expect(boardQuerySchema.parse({ doneLimit }).doneLimit).toBe(n);
  });
});

describe("tasks TC-070: assigneeQuerySchema – venueId sai → 400 (Q-QA-12)", () => {
  it("abc / 0 → lỗi; vắng / đúng → hợp lệ; tham số lạ bỏ", () => {
    expect(assigneeQuerySchema.safeParse({ venueId: "abc" }).success).toBe(false);
    expect(assigneeQuerySchema.safeParse({ venueId: "0" }).success).toBe(false);
    expect(assigneeQuerySchema.parse({})).toEqual({});
    expect(assigneeQuerySchema.parse({ venueId: "7", foo: "1" })).toEqual({ venueId: 7 });
  });
});
