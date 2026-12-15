import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { apiParityReady } from "@/test/api-parity";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS } from "@/lib/expense-category";
import { vnToday } from "@/features/browse/dates";
import { EXPENSE_MESSAGES, buildExpenseFormSchema } from "./expenses";

// admin-analytics TC-1255 (design 2.2, 3.1): câu lỗi và nhãn danh mục web = API. Máy dev thiếu api/ thì
// bỏ qua, CI thì báo lỗi. LƯU Ý: giả định API export EXPENSE_MESSAGES, EXPENSE_CATEGORIES (expenses.schema.ts)
// và EXPENSE_CATEGORY_LABEL (lib/expenseCategory.ts).

const apiFile = (relative: string) =>
  fileURLToPath(new URL(`../../../../api/src/${relative}`, import.meta.url));
const schemaPath = apiFile("modules/admin-expenses/expenses.schema.ts");
const labelPath = apiFile("lib/expenseCategory.ts");
const ready = apiParityReady([
  schemaPath,
  labelPath,
  fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url)),
]);

type SafeParse = (input: unknown) => {
  success: boolean;
  error?: { issues: Array<{ path: PropertyKey[]; message: string }> };
};
let schema: {
  EXPENSE_MESSAGES: Record<string, string>;
  EXPENSE_CATEGORIES: readonly string[];
  createBodySchema: { safeParse: SafeParse };
};
let labels: { EXPENSE_CATEGORY_LABEL: Record<string, string> };

describe.skipIf(!ready)("TC-1255 parity chi phí web ↔ API", () => {
  beforeAll(async () => {
    schema = (await import(/* @vite-ignore */ pathToFileURL(schemaPath).href)) as typeof schema;
    labels = (await import(/* @vite-ignore */ pathToFileURL(labelPath).href)) as typeof labels;
  });

  it("câu lỗi giống EXPENSE_MESSAGES", () => {
    for (const [key, text] of Object.entries(EXPENSE_MESSAGES)) {
      if (key === "noteInvalidChars" && !hasNoteCharsRule()) continue;
      expect(text, key).toBe(schema.EXPENSE_MESSAGES[key]);
    }
  });

  it("8 danh mục cùng thứ tự và nhãn tiếng Việt", () => {
    expect([...EXPENSE_CATEGORIES]).toEqual([...schema.EXPENSE_CATEGORIES]);
    expect(EXPENSE_CATEGORY_LABELS).toEqual(labels.EXPENSE_CATEGORY_LABEL);
  });

  // Quy tắc ký tự của ghi chú (review T-4) do backend thêm song song; nhánh API chưa có thì bỏ qua các ca
  // đó (tự có hiệu lực khi hai nhánh gộp, không cần sửa lại test)
  const hasNoteCharsRule = () => "noteInvalidChars" in schema.EXPENSE_MESSAGES;
  const NOTE_CHARS_CASES = new Set([
    "ghi chú có ký tự vô hình (ZWSP)",
    "Khác chỉ có ký tự vô hình",
    "ghi chú có ký tự điều khiển",
  ]);
  const thisMonth = vnToday().slice(0, 7);
  const CASES: Array<[string, Record<string, string>]> = [
    ["hợp lệ", {}],
    ["số tiền trống", { amount: "" }],
    ["số tiền 0", { amount: "0" }],
    ["số tiền 10 tỷ", { amount: "10000000000" }],
    ["số tiền quá 10 tỷ", { amount: "10000000001" }],
    ["số tiền có phần lẻ", { amount: "4500.5" }],
    ["tháng ngoài phạm vi", { month: "1999-12" }],
    ["Khác không ghi chú", { category: "OTHER", note: "" }],
    ["ghi chú 201 ký tự", { note: "a".repeat(201) }],
    ["ghi chú có ký tự vô hình (ZWSP)", { note: "Hoá\u200Bđơn" }],
    ["Khác chỉ có ký tự vô hình", { category: "OTHER", note: "\u200B\u200B" }],
    ["ghi chú có ký tự điều khiển", { note: "a\u0007b" }],
    ["ghi chú quá dài và có ký tự vô hình", { note: "a".repeat(201) + "\u200B" }],
    ["danh mục lạ", { category: "FOO" }],
  ];
  it.each(CASES)("createBodySchema: %s cùng câu lỗi với form web", (name, over) => {
    if (NOTE_CHARS_CASES.has(name) && !hasNoteCharsRule()) return;
    const input = {
      month: thisMonth,
      venueId: "2",
      category: "ELECTRICITY",
      amount: "4500000",
      note: "ok",
      ...over,
    };
    const apiResult = schema.createBodySchema.safeParse({
      ...input,
      venueId: Number(input.venueId),
    });
    const apiIssues: Record<string, string> = {};
    for (const issue of apiResult.error?.issues ?? [])
      apiIssues[String(issue.path[0])] ??= issue.message;
    const webResult = buildExpenseFormSchema(vnToday()).safeParse(input);
    const webIssues: Record<string, string> = {};
    for (const issue of webResult.error?.issues ?? [])
      webIssues[String(issue.path[0])] ??= issue.message;
    expect(webIssues).toEqual(apiIssues);
  });
});

describe("danh mục chi phí", () => {
  it("8 mục, 'Khác' cuối", () => {
    expect(EXPENSE_CATEGORIES).toHaveLength(8);
    expect(EXPENSE_CATEGORIES.at(-1)).toBe("OTHER");
    expect(Object.values(EXPENSE_CATEGORY_LABELS).every((l) => l.length > 0)).toBe(true);
  });
});
