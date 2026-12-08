import { formatInteger, formatVnd } from "@/lib/format";
import { dayLabel, isDayOfWeek } from "@/features/pricing/days";
import type {
  ConfirmResult,
  PlanWarning,
  PreviewCourt,
  PreviewData,
  PreviewDay,
  PreviewSummary,
  RowError,
} from "./types";

// Câu chữ ghép từ dữ liệu xem trước (requirements AC-02.1, AC-04.1, QA-2, QA-14). Hàm thuần, chỉ ghép
// theo phần CÓ THẬT: không bao giờ có "0 sân con" hay "Thêm 0".

const n = (value: number): string => formatInteger(value);

/** "Thêm 1 sân con · Thay bảng giá của 2 sân con (28 khung giá) · 1 sân con giữ nguyên". */
export function summarySentence(summary: PreviewSummary): string {
  const parts: string[] = [];
  if (summary.courtsCreated > 0) parts.push(`Thêm ${n(summary.courtsCreated)} sân con`);
  if (summary.courtsReplaced > 0) {
    parts.push(
      `Thay bảng giá của ${n(summary.courtsReplaced)} sân con (${n(summary.rulesWritten)} khung giá)`,
    );
  }
  if (summary.courtsUnchanged > 0) parts.push(`${n(summary.courtsUnchanged)} sân con giữ nguyên`);
  return parts.join(" · ");
}

/** "N cảnh báo · vẫn xác nhận được" hoặc null khi không có cảnh báo. */
export function warningLine(count: number): string | null {
  return count > 0 ? `${n(count)} cảnh báo · vẫn xác nhận được` : null;
}

/** "Có 5 dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file". */
export const errorBanner = (errorCount: number): string =>
  `Có ${n(errorCount)} dòng lỗi, chưa nhập được. Sửa trong Excel rồi tải lại file`;

/** Số dòng khác nhau trong danh sách lỗi (một dòng có thể có nhiều lỗi). */
export const distinctRows = (errors: readonly RowError[]): number =>
  new Set(errors.map((e) => e.row)).size;

/** ["A", "B", "C"] → "A, B và C"; quá `max` tên thì "A, B, C và 2 sân khác". */
export function joinNames(names: readonly string[], max = 3): string {
  if (names.length === 0) return "";
  const shown = names.slice(0, max);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(", ")} và ${n(rest)} sân khác`;
  if (shown.length === 1) return shown[0];
  return `${shown.slice(0, -1).join(", ")} và ${shown[shown.length - 1]}`;
}

/** Phần "Thêm N sân con" / "thay bảng giá của N sân con" của câu hỏi trong hộp thoại. */
export function confirmTitle(summary: PreviewSummary): string {
  const created = summary.courtsCreated > 0 ? `Thêm ${n(summary.courtsCreated)} sân con` : null;
  const replaced =
    summary.courtsReplaced > 0 ? `thay bảng giá của ${n(summary.courtsReplaced)} sân con` : null;
  if (created && replaced) return `${created} và ${replaced}?`;
  if (created) return `${created}?`;
  if (replaced) return `${replaced.charAt(0).toUpperCase()}${replaced.slice(1)}?`;
  return "Nhập dữ liệu từ file?";
}

export const CONFIRM_NOTE = "Đơn đã đặt giữ nguyên giá.";

/** Câu phụ: "Thay bảng giá 7 ngày của Sân 1 và Sân 3. Sân 2 không đổi." (bỏ vế không có thật). */
export function confirmDetail(courts: readonly PreviewCourt[]): string | null {
  const written = courts
    .filter((c) => c.status === "REPLACE" || (c.status === "NEW" && c.ruleCountAfter > 0))
    .map((c) => c.name);
  const unchanged = courts.filter((c) => c.status === "UNCHANGED").map((c) => c.name);
  const parts: string[] = [];
  if (written.length > 0) parts.push(`Thay bảng giá 7 ngày của ${joinNames(written)}.`);
  if (unchanged.length > 0) parts.push(`${joinNames(unchanged)} không đổi.`);
  return parts.length > 0 ? parts.join(" ") : null;
}

/** "Đã nhập: 1 sân con mới, bảng giá của 2 sân con". */
export function doneTitle(result: ConfirmResult): string {
  const parts: string[] = [];
  if (result.courtsCreated > 0) parts.push(`${n(result.courtsCreated)} sân con mới`);
  if (result.courtsReplaced > 0) parts.push(`bảng giá của ${n(result.courtsReplaced)} sân con`);
  return `Đã nhập: ${parts.join(", ")}`;
}

export const doneDetail = (result: ConfirmResult): string =>
  `${n(result.rulesWritten)} khung giá đã được ghi.`;

/** Meta dưới tên sân: "Pickleball · thay 21 khung bằng 14 khung". */
export function courtMeta(court: PreviewCourt): string {
  const { sportName, status, ruleCountBefore, ruleCountAfter } = court;
  if (status === "NEW") {
    return `${sportName} · ${ruleCountAfter > 0 ? `mới, ${n(ruleCountAfter)} khung` : "mới, chưa có bảng giá"}`;
  }
  if (status === "REPLACE") {
    return `${sportName} · thay ${n(ruleCountBefore)} khung bằng ${n(ruleCountAfter)} khung`;
  }
  return `${sportName} · không có dòng trong sheet Bảng giá, giữ nguyên bảng giá`;
}

export const BADGE_LABEL = {
  NEW: "Mới",
  REPLACE: "Thay bảng giá",
  UNCHANGED: "Không đổi",
} as const;

export const rangeText = (start: string, end: string): string => `${start} – ${end}`;

/** "2 khung · 200.000 ₫ – 300.000 ₫" (sân mới); rỗng thì "Chưa có khung". */
export function newDaySummary(day: PreviewDay): string {
  if (day.rules.length === 0) return "Chưa có khung";
  const prices = day.rules.map((r) => Number(r.pricePerHour));
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = min === max ? formatVnd(min) : `${formatVnd(min)} – ${formatVnd(max)}`;
  return `${n(day.rules.length)} khung · ${range}`;
}

/** "Trước 3 khung · Sau 2 khung"; chưa biết "Trước" (đang tải bảng giá hiện tại) thì chỉ có "Sau". */
export function replaceDaySummary(before: number | null, after: number): string {
  const sau = `Sau ${n(after)} khung`;
  return before === null ? sau : `Trước ${n(before)} khung · ${sau}`;
}

export const dayName = (dayOfWeek: number): string =>
  isDayOfWeek(dayOfWeek) ? dayLabel(dayOfWeek) : `Ngày ${dayOfWeek}`;

/** Cảnh báo của một sân (bỏ cảnh báo của cả cụm có courtName rỗng). */
export const warningsOf = (
  warnings: readonly PlanWarning[],
  courtName: string,
): readonly PlanWarning[] => warnings.filter((w) => w.courtName === courtName);

/** Cảnh báo không thuộc sân nào của danh sách (cảnh báo cả cụm). */
export const venueWarnings = (data: Pick<PreviewData, "warnings" | "courts">): PlanWarning[] =>
  data.warnings.filter((w) => !data.courts.some((c) => c.name === w.courtName));

/** Lỗi nhóm theo sheet, sắp theo dòng rồi theo thứ tự API (giữ ổn định). */
export function groupErrors(
  errors: readonly RowError[],
): { sheet: RowError["sheet"]; rows: number; items: RowError[] }[] {
  const sheets: RowError["sheet"][] = ["Sân con", "Bảng giá"];
  return sheets
    .map((sheet) => {
      const items = errors.filter((e) => e.sheet === sheet).sort((a, b) => a.row - b.row);
      return { sheet, rows: distinctRows(items), items };
    })
    .filter((group) => group.items.length > 0);
}

/** NFC + bỏ khoảng thừa + chữ thường: khớp tên sân như API (venues BR-11). */
export const nameKey = (name: string): string => name.normalize("NFC").trim().toLowerCase();
