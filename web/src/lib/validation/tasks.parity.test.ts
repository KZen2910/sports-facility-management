import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import {
  DESCRIPTION_MAX,
  DUE_MESSAGES,
  TASK_SCHEMA_MESSAGES,
  TITLE_MAX,
  TITLE_MIN,
  createBodySchema,
  dueError,
  moveBodySchema,
  taskFormSchema,
  toCreateBody,
  toUpdateBody,
  transitionBodySchema,
  updateBodySchema,
  type TaskContent,
  type TaskFormValues,
} from "./tasks";

// tasks TC-156 (bắt buộc): CÙNG bộ ca TC-018..TC-021 qua schema web và schema API (tasks.schema.ts
// + validateDue của tasks.rules.ts): cùng hợp lệ / không, cùng câu, cùng dữ liệu đã chuẩn hoá.
// Thiếu api/ đã cài: máy dev bỏ qua, CI báo lỗi (apiParityReady).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const schemaPath = apiFile("modules/tasks/tasks.schema.ts");
const rulesPath = apiFile("modules/tasks/tasks.rules.ts");
const errorsPath = apiFile("modules/tasks/tasks.errors.ts");
const generatedEnums = apiFile("generated/prisma/enums.ts");
const apiZod = fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url));
const apiAvailable = apiParityReady([schemaPath, rulesPath, generatedEnums, apiZod]);

type SafeParse = (input: unknown) => {
  success: boolean;
  data?: unknown;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
type Schema = { safeParse: SafeParse };
type ApiSchemas = {
  TASK_SCHEMA_MESSAGES: Record<string, string>;
  TITLE_MIN: number;
  TITLE_MAX: number;
  DESCRIPTION_MAX: number;
  createBodySchema: Schema;
  updateBodySchema: Schema;
  moveBodySchema: Schema;
  transitionBodySchema: Schema;
};
type ApiRules = {
  validateDue: (
    due: Date,
    now: Date,
    previous?: Date | null,
  ) => { details?: Array<{ field: string; message: string }> } | null;
};
type ApiErrors = { TASK_MESSAGES: Record<string, string> };

let api: ApiSchemas;
let rules: ApiRules;
let errors: ApiErrors;

const outcome = (schema: Schema, input: unknown) => {
  const result = schema.safeParse(input);
  if (result.success) return { ok: true, data: result.data, issues: [] as string[][] };
  const issues = (result.error?.issues ?? []).map((i) => [i.path.join("."), i.message]);
  return { ok: false, data: undefined, issues };
};

const emoji = "🏸";
const TITLE_CASES: Array<[string, unknown]> = [
  ["rỗng", ""],
  ["toàn khoảng trắng", "   "],
  ["2 ký tự", "ab"],
  ["'  ab  '", "  ab  "],
  ["3 ký tự", "abc"],
  ["120 ký tự", "a".repeat(120)],
  ["121 ký tự", "a".repeat(121)],
  ["gộp khoảng trắng + tab", "  Thay   lưới\tsân  "],
  ["NUL", "Thay\u0000lưới"],
  ["RLO", "Thay‮lưới"],
  ["xuống dòng", "Thay\nlưới"],
  ["NFD", "Thay lưới".normalize("NFD")],
  ["60 emoji", emoji.repeat(60)],
  ["61 emoji", emoji.repeat(61)],
  ["số", 123],
  ["null", null],
];

const DESCRIPTION_CASES: Array<[string, unknown]> = [
  ["null", null],
  ["rỗng", ""],
  ["toàn khoảng trắng", "   "],
  ["2000 ký tự", "a".repeat(2000)],
  ["2001 ký tự", "a".repeat(2001)],
  ["CRLF", "Dòng 1\r\nDòng 2"],
  ["cắt hai đầu", "  \nA\n  "],
  ["tab", "A\tB"],
  ["BEL", "A\u0007B"],
  ["RLO", "A‮B"],
  ["Zalgo", "á́́́́"],
  ["HTML", "<b>x</b>"],
];

const N0 = Date.parse("2026-11-24T02:00:00.000Z"); // 09:00 VN
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const DUE_CASES: Array<[string, unknown]> = [
  ["N0 − 15'", new Date(N0 - 15 * MIN).toISOString()],
  ["= N0 (+07:00)", "2026-11-24T09:00:00+07:00"],
  ["N0 + 15'", new Date(N0 + 15 * MIN).toISOString()],
  ["N0 + 90 ngày", new Date(N0 + 90 * DAY).toISOString()],
  ["N0 + 90 ngày + 15'", new Date(N0 + 90 * DAY + 15 * MIN).toISOString()],
  ["phút 10", "2026-11-25T02:10:00.000Z"],
  ["giây 30", "2026-11-25T02:00:30.000Z"],
  ["mili giây", "2026-11-25T02:00:00.500Z"],
  ["không offset", "2026-11-24T17:00:00"],
  ["dd/MM/yyyy", "24/11/2026 17:00"],
  ["Z", "2026-11-25T10:00:00Z"],
  ["+07:00", "2026-11-25T17:00:00+07:00"],
  ["null", null],
];

describe.skipIf(!apiAvailable)("tasks TC-156 parity validate web ↔ API", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as ApiSchemas;
    rules = (await import(/* @vite-ignore */ pathToFileURL(rulesPath).href)) as ApiRules;
    errors = (await import(/* @vite-ignore */ pathToFileURL(errorsPath).href)) as ApiErrors;
  });

  it("cùng bảng câu, cùng giới hạn", () => {
    expect(TASK_SCHEMA_MESSAGES).toEqual(api.TASK_SCHEMA_MESSAGES);
    expect([TITLE_MIN, TITLE_MAX, DESCRIPTION_MAX]).toEqual([
      api.TITLE_MIN,
      api.TITLE_MAX,
      api.DESCRIPTION_MAX,
    ]);
    expect(DUE_MESSAGES.dueInPast).toBe(errors.TASK_MESSAGES.dueInPast);
    expect(DUE_MESSAGES.dueTooFar).toBe(errors.TASK_MESSAGES.dueTooFar);
  });

  it.each(TITLE_CASES)("TC-018 tiêu đề: %s", (_, title) => {
    const web = outcome(createBodySchema, { title });
    expect(web).toEqual(outcome(api.createBodySchema, { title }));
  });

  it.each(DESCRIPTION_CASES)("TC-019 mô tả: %s", (_, description) => {
    const body = { title: "Thay lưới", description };
    expect(outcome(createBodySchema, body)).toEqual(outcome(api.createBodySchema, body));
  });

  it.each(DUE_CASES)("TC-020 hạn (schema + validateDue): %s", (_, dueAt) => {
    const body = { title: "Thay lưới", dueAt };
    const web = outcome(createBodySchema, body);
    const apiResult = outcome(api.createBodySchema, body);
    expect(web).toEqual(apiResult);
    if (!web.ok || typeof dueAt !== "string") return;
    const due = new Date(dueAt);
    const apiError = rules.validateDue(due, new Date(N0));
    expect(dueError(due, N0)).toBe(apiError?.details?.[0]?.message ?? null);
    // Giữ đúng hạn cũ → không kiểm lại ở cả hai phía
    expect(dueError(due, N0, dueAt)).toBe(null);
    expect(rules.validateDue(due, new Date(N0), due)).toBe(null);
  });

  it.each([
    ["sân và đơn", { courtId: 4, bookingId: 1024 }],
    ["sân, đơn null", { courtId: 4, bookingId: null }],
    ["cả hai null", { courtId: null, bookingId: null }],
    ["mã chuỗi", { courtId: "4" }],
    ["mã 0", { assigneeId: 0 }],
    ["trường lạ", { status: "DONE" }],
  ])("TC-021 / D-1 gắn kèm, mã: %s", (_, patch) => {
    const body = { title: "Thay lưới", ...patch };
    expect(outcome(createBodySchema, body)).toEqual(outcome(api.createBodySchema, body));
  });

  it.each([
    ["chỉ version", { version: 1 }],
    ["version chuỗi", { version: "1", title: "abc" }],
    ["đổi tiêu đề", { version: 1, title: "Thay lưới" }],
    ["bỏ hạn", { version: 1, dueAt: null }],
  ])("PATCH: %s", (_, body) => {
    expect(outcome(updateBodySchema, body)).toEqual(outcome(api.updateBodySchema, body));
  });

  it.each([
    ["về Mới kèm người", { version: 1, status: "NEW", assigneeId: null }],
    ["sang Đang làm", { version: 1, status: "IN_PROGRESS", afterId: 12 }],
    ["trạng thái lạ", { version: 1, status: "X" }],
  ])("move: %s", (_, body) => {
    expect(outcome(moveBodySchema, body)).toEqual(outcome(api.moveBodySchema, body));
  });

  it.each([
    ["Bắt đầu", { version: 0, status: "IN_PROGRESS" }],
    ["về Mới", { version: 0, status: "NEW" }],
  ])("transition: %s", (_, body) => {
    expect(outcome(transitionBodySchema, body)).toEqual(outcome(api.transitionBodySchema, body));
  });

  it("body web tạo từ form được API nhận nguyên vẹn", () => {
    const content = taskFormSchema({ now: N0 }).parse(form({ dueDate: "2026-11-25" }));
    const body = toCreateBody(content);
    expect(api.createBodySchema.safeParse(body).success).toBe(true);
  });
});

const form = (patch: Partial<TaskFormValues> = {}): TaskFormValues => ({
  title: "  Thay   lưới sân 2 ",
  description: "",
  attach: "none",
  venueId: "",
  courtId: "",
  bookingId: "",
  dueDate: "",
  dueTime: "17:00",
  assigneeId: "",
  ...patch,
});

describe("form của sheet (không cần api/)", () => {
  const schema = taskFormSchema({ now: N0 });
  const issues = (values: TaskFormValues) => outcome(schema, values).issues;

  it("chuẩn hoá tiêu đề, hạn giờ VN → ISO UTC", () => {
    expect(schema.parse(form({ dueDate: "2026-11-24", dueTime: "17:00" }))).toEqual({
      title: "Thay lưới sân 2",
      description: null,
      courtId: null,
      bookingId: null,
      dueAt: "2026-11-24T10:00:00.000Z",
      assigneeId: null,
    });
  });

  it("lỗi gắn đúng ô", () => {
    expect(issues(form({ title: "ab" }))).toEqual([["title", "Tiêu đề từ 3 đến 120 ký tự"]]);
    expect(issues(form({ attach: "court" }))).toEqual([
      ["venueId", "Chọn cụm sân"],
      ["courtId", "Chọn sân"],
    ]);
    expect(issues(form({ attach: "booking" }))).toEqual([["bookingId", "Nhập mã đơn"]]);
    expect(issues(form({ attach: "booking", bookingId: "abc" }))).toEqual([
      ["bookingId", "Mã đơn không hợp lệ"],
    ]);
    expect(issues(form({ dueDate: "2026-11-24", dueTime: "08:00" }))).toEqual([
      ["dueDate", "Hạn phải sau thời điểm hiện tại"],
    ]);
    expect(issues(form({ dueDate: "2027-03-01" }))).toEqual([
      ["dueDate", "Hạn không được xa quá 90 ngày"],
    ]);
    expect(issues(form({ dueDate: "2026-11-25", dueTime: "" }))).toEqual([["dueTime", "Chọn giờ"]]);
    expect(issues(form({ description: "x".repeat(2001) }))).toEqual([
      ["description", "Mô tả tối đa 2.000 ký tự"],
    ]);
  });

  it("mã đơn có '#' đầu vẫn nhận; hạn cũ đã qua giữ nguyên thì không báo", () => {
    expect(schema.parse(form({ attach: "booking", bookingId: " #1024 " })).bookingId).toBe(1024);
    const keep = taskFormSchema({ now: N0, previousDue: "2026-11-23T10:00:00.000Z" });
    expect(keep.parse(form({ dueDate: "2026-11-23", dueTime: "17:00" })).dueAt).toBe(
      "2026-11-23T10:00:00.000Z",
    );
  });

  it("toUpdateBody chỉ gửi trường đã đổi (Q-QA-03)", () => {
    const initial: TaskContent = {
      title: "Thay lưới",
      description: null,
      courtId: 4,
      bookingId: null,
      dueAt: "2026-11-24T10:00:00.000Z",
      assigneeId: 5,
    };
    expect(toUpdateBody(initial, { ...initial }, 3)).toBe(null);
    expect(toUpdateBody(initial, { ...initial, title: "Thay lưới mới" }, 3)).toEqual({
      version: 3,
      title: "Thay lưới mới",
    });
    expect(toUpdateBody(initial, { ...initial, courtId: null, bookingId: 9 }, 3)).toEqual({
      version: 3,
      bookingId: 9,
    });
    expect(toUpdateBody(initial, { ...initial, courtId: null }, 3)).toEqual({
      version: 3,
      courtId: null,
    });
    expect(toUpdateBody(initial, { ...initial, dueAt: null, assigneeId: null }, 3)).toEqual({
      version: 3,
      dueAt: null,
      assigneeId: null,
    });
  });
});
