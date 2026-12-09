import { Prisma } from "../../generated/prisma/client";
import { minutesToHhmm } from "../../utils/time";
import { COURT_MESSAGES, courtSchema } from "../courts/court.schema";
import {
  END_TIME_PATTERN,
  MAX_PRICE,
  MIN_PRICE,
  PRICE_STEP,
  PRICING_MESSAGES,
  START_TIME_PATTERN,
} from "../pricing/pricing.schema";
import { IMPORT_LIMITS, ROW_MESSAGES } from "./imports.messages";
import type { RawCell } from "./xlsxReader";

// Ô → giá trị (design excel-import 3.6): hàm THUẦN, không DB, không Date, không phụ thuộc múi giờ.
// Mọi câu lỗi dùng đúng câu của pricing / courts (PRICING_MESSAGES, COURT_MESSAGES) khi cùng quy tắc.
//   - KHÔNG BAO GIỜ tính công thức: chỉ đọc kết quả Excel đã lưu; không có kết quả thì báo lỗi dòng.
//   - Tiền: chuỗi số gốc → Prisma.Decimal, không qua Float / Number.
//   - Giờ là "giờ VN trong ngày" dạng chuỗi HH:mm (ADR-0004), không đổi qua Date.

export type CellResult<T> = { ok: true; value: T } | { ok: false; message: string };
const ok = <T>(value: T): CellResult<T> => ({ ok: true, value });
const fail = (message: string): CellResult<never> => ({ ok: false, message });

// Chữ của ô (NFC + trim); null khi ô trống. Số lưu trong <v> trả về CHUỖI SỐ GỐC.
export const cellText = (cell: RawCell | null | undefined): CellResult<string | null> => {
  if (!cell) return ok(null);
  if (cell.kind === "error") return fail(ROW_MESSAGES.cellFormulaError);
  if (cell.kind === "invalid" || cell.kind === "boolean" || cell.kind === "date") {
    return fail(ROW_MESSAGES.cellInvalidType);
  }
  if (cell.formula && cell.text === null) return fail(ROW_MESSAGES.cellFormulaNoValue);
  if (cell.text === null) return ok(null);
  const text = cell.text.normalize("NFC").trim();
  if (text === "") return ok(null);
  if (text.length > IMPORT_LIMITS.maxCellChars) return fail(ROW_MESSAGES.cellTooLong);
  return ok(text);
};

// ----- Tên sân con, môn -----

// Cùng schema và câu lỗi với form sân con (courtSchema.shape.name: NFC, 1–50 ký tự)
export const parseCourtName = (cell: RawCell | null | undefined): CellResult<string> => {
  const text = cellText(cell);
  if (!text.ok) return text;
  const parsed = courtSchema.shape.name.safeParse(text.value ?? "");
  return parsed.success ? ok(parsed.data) : fail(parsed.error.issues[0]?.message ?? "");
};

// Tên môn gõ trong ô (chưa tra bảng sports); trống → "Vui lòng chọn môn" (QA-11)
export const parseSportName = (cell: RawCell | null | undefined): CellResult<string> => {
  const text = cellText(cell);
  if (!text.ok) return text;
  return text.value === null ? fail(COURT_MESSAGES.sportRequired) : ok(text.value);
};

// ----- Thứ -----

const DAY_BY_NAME: ReadonlyMap<string, number> = new Map([
  ["thứ 2", 1],
  ["thứ 3", 2],
  ["thứ 4", 3],
  ["thứ 5", 4],
  ["thứ 6", 5],
  ["thứ 7", 6],
  ["chủ nhật", 0],
]);

// "Thứ 2".."Thứ 7" → 1..6, "Chủ nhật" → 0 (pricing BR-02); không phân biệt hoa thường
export const parseDay = (cell: RawCell | null | undefined): CellResult<number> => {
  const text = cellText(cell);
  if (!text.ok) return text;
  const day = DAY_BY_NAME.get((text.value ?? "").toLocaleLowerCase("vi"));
  return day === undefined ? fail(ROW_MESSAGES.dayInvalid) : ok(day);
};

// ----- Số -----

// Chuỗi số thập phân / khoa học do Excel ghi (3E5, 0.75, 300000.0); không nhận hex, NaN, Infinity
// Phần nguyên viết `\d+(?:\.\d*)?` (KHÔNG phải `\d+\.?\d*`: hai nhóm số liền nhau gây backtrack bậc 2, ReDoS).
const NUMBER_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
// Số Excel ghi tối đa ~25 ký tự; dài hơn là không hợp lệ, chặn TRƯỚC khi chạy regex
export const MAX_NUMBER_CHARS = 40;

const toDecimal = (text: string): Prisma.Decimal | null => {
  if (text.length > MAX_NUMBER_CHARS || !NUMBER_PATTERN.test(text)) return null;
  try {
    const d = new Prisma.Decimal(text);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
};

// ----- Giờ -----

export type TimeKind = "start" | "end";

const TIME_TEXT = /^(\d{1,2}):(\d{2})$/;
const EPSILON = new Prisma.Decimal("0.000001");
const MINUTES_PER_DAY = new Prisma.Decimal(1440);

// Ô giờ chữ H:mm / HH:mm hoặc ô giờ kiểu số (phần của ngày, 0.75 = 18:00) → "HH:mm". Sai mốc / sai
// định dạng đều dùng câu "Giờ phải là mốc 00 hoặc 30 phút" (QA-5). Kiểm "kết thúc sau bắt đầu" cần cả
// hai giờ nên nằm ở imports.plan.ts.
export const parseTime = (cell: RawCell | null | undefined, kind: TimeKind): CellResult<string> => {
  const text = cellText(cell);
  if (!text.ok) return text;
  if (text.value === null) return fail(PRICING_MESSAGES.timeStep);
  const pattern = kind === "start" ? START_TIME_PATTERN : END_TIME_PATTERN;

  let hhmm: string | null = null;
  if (cell?.kind === "number") {
    const d = toDecimal(text.value);
    if (d === null || d.lt(0) || d.gt(1)) return fail(PRICING_MESSAGES.timeStep);
    const minutes = d.mul(MINUTES_PER_DAY);
    const nearest = minutes.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
    // Không đoán: chỉ nhận khi cách phút nguyên < 1e-6 (sai số dấu phẩy động của Excel)
    if (minutes.sub(nearest).abs().gte(EPSILON)) return fail(PRICING_MESSAGES.timeStep);
    hhmm = minutesToHhmm(nearest.toNumber());
  } else {
    const match = TIME_TEXT.exec(text.value);
    if (match) hhmm = `${(match[1] ?? "").padStart(2, "0")}:${match[2] ?? ""}`;
  }
  return hhmm !== null && pattern.test(hhmm) ? ok(hhmm) : fail(PRICING_MESSAGES.timeStep);
};

// ----- Giá -----

const MIN = new Prisma.Decimal(MIN_PRICE);
const MAX = new Prisma.Decimal(MAX_PRICE);
const STEP = new Prisma.Decimal(PRICE_STEP);

// Chỉ nhận ô SỐ (Q8): ô chữ "300.000" → "Giá phải là ô số". Giá hợp lệ: nguyên, 10.000–10.000.000,
// bội số 1.000 – cùng câu giới hạn với pricing. Đọc thẳng từ chuỗi gốc, 300000.0000000001 bị từ chối
// chứ không bị làm tròn.
export const parsePrice = (cell: RawCell | null | undefined): CellResult<Prisma.Decimal> => {
  const text = cellText(cell);
  if (!text.ok) return text;
  if (text.value === null) return fail(PRICING_MESSAGES.priceRequired);
  if (cell?.kind !== "number") return fail(ROW_MESSAGES.priceNotNumber);
  const d = toDecimal(text.value);
  if (d === null || !d.isInteger() || d.lt(MIN) || d.gt(MAX) || !d.mod(STEP).isZero()) {
    return fail(PRICING_MESSAGES.priceRange);
  }
  return ok(d);
};
