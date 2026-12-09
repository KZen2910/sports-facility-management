import { Prisma } from "../../generated/prisma/client";
import { CancelActor } from "../../generated/prisma/enums";
import { BOOKING_STATUS_LABEL } from "../../lib/bookingStatus";
import { type DemoViewer, NOT_DEMO, hidesContactOf } from "../../lib/demoViewer";
import { maskEmail } from "../../lib/maskContact";
import { formatDate, formatWeekday } from "../../lib/vnFormat";
import {
  dayOfWeekOfDateString,
  diffMinutes,
  minutesToHhmm,
  toDbDate,
  toVietnamParts,
} from "../../utils/time";
import { adminBookingSelect, toAdminBookingItem } from "../admin-bookings/adminBookings.view";
import type { OccupancyCore } from "../admin-dashboard/dashboard.service";
import { dateList } from "../admin-dashboard/dashboard.periods";
import type { ExportQuery } from "./exports.schema";

// Hàm THUẦN của file xuất Excel (design excel-export 2.6): dữ liệu → ô. Không đọc DB, không ghi file,
// không phụ thuộc TZ của máy chạy (mọi phép tính giờ qua utils/time, chỉ getUTC*). xlsxWriter.ts là
// nơi duy nhất ghi ô ra file.

// ----- Kiểu ô -----

export const MONEY_FORMAT = '#,##0 "₫"';
export const DATE_FORMAT = "dd/mm/yyyy";
export const DATETIME_FORMAT = "dd/mm/yyyy hh:mm";
export const INT_FORMAT = "0";

export type Cell =
  | null // ô trống (không ghi "—")
  | { kind: "text"; value: string } // luôn ghi dạng inlineStr (BR-06)
  | { kind: "number"; value: number; format: string }
  | { kind: "date"; value: Date; format: string };

export type SheetRow = { cells: readonly Cell[]; bold?: boolean };
// `numFmt`: định dạng ô của cả cột (ví dụ "@" = ô chữ, để gõ "24:00" không bị đổi thành giờ); áp cho ô
// chữ của cột và cho ô người dùng gõ thêm sau này (file mẫu nhập Excel, design excel-import 3.3)
export type ColumnSpec = { header: string; width: number; numFmt?: string };
// Danh sách chọn (data validation kiểu list) cho các ô của MỘT cột, từ dòng `fromRow` tới `toRow`;
// `formula` là chuỗi danh sách cố định ("\"A,B\"") hoặc vùng ô ("'Hướng dẫn'!$F$2:$F$9")
export type ListValidation = { column: number; fromRow: number; toRow: number; formula: string };
export type SheetData = {
  name: string;
  columns: readonly ColumnSpec[];
  rows: readonly SheetRow[];
  dataValidations?: readonly ListValidation[];
};

// Ký tự cấm trong XML 1.0 (điều khiển trừ Tab / LF / CR, U+FFFE, U+FFFF) và nửa cặp surrogate lẻ
// U+FFFE, U+FFFF dựng bằng mã (không gõ thẳng vào mã nguồn)
const NON_CHARACTERS = String.fromCharCode(0xfffe, 0xffff);
const INVALID_XML = new RegExp(
  String.raw`[\u0000-\u0008\u000B\u000C\u000E-\u001F${NON_CHARACTERS}]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]`,
  "g",
);
export const MAX_CELL_CHARS = 32_767; // giới hạn của Excel cho một ô

// MỌI chuỗi (nhãn lẫn dữ liệu người dùng nhập) đi qua đây rồi mới tới file; xlsxWriter ghi thành
// ô chữ (inlineStr) – không có đường nào ghi chuỗi thô, công thức hay liên kết (BR-06). Bỏ ký tự cấm
// của XML, cắt ở giới hạn ô của Excel; rỗng → ô trống.
export const textCell = (value: string | null | undefined): Cell => {
  if (value === null || value === undefined) return null;
  const clean = value.replace(INVALID_XML, "").slice(0, MAX_CELL_CHARS);
  return clean === "" ? null : { kind: "text", value: clean };
};

export const intCell = (value: number): Cell => ({ kind: "number", value, format: INT_FORMAT });

// Tiền VND: ô số nguyên. Cộng bằng Decimal ở nơi gọi, chỉ đổi sang number ở ô cuối (BR-05).
export const moneyCell = (amount: Prisma.Decimal): Cell => {
  const value = Number(amount.toFixed(0));
  if (!Number.isSafeInteger(value)) throw new RangeError("Số tiền vượt giới hạn ghi an toàn vào ô");
  return { kind: "number", value, format: MONEY_FORMAT };
};

// Ngày VN dạng "yyyy-MM-dd" → ô ngày: nửa đêm UTC nên số serial Excel là số nguyên
export const dateCell = (date: string): Cell => ({
  kind: "date",
  value: toDbDate(date),
  format: DATE_FORMAT,
});

const VN_OFFSET_MS = 7 * 60 * 60_000;
// Excel không có múi giờ: dịch sẵn sang giờ VN (VN không có giờ mùa hè) [Q8]
export const dateTimeCell = (at: Date | null): Cell =>
  at === null
    ? null
    : { kind: "date", value: new Date(at.getTime() + VN_OFFSET_MS), format: DATETIME_FORMAT };

const bold = (cells: readonly Cell[]): SheetRow => ({ cells, bold: true });
const plain = (cells: readonly Cell[]): SheetRow => ({ cells });

// ----- Tên file, header tải về (BR-11) -----

export const EXPORT_FILE_PREFIX = "bao-cao-dat-san";
const MAX_SLUG_CHARS = 120;

export const exportFileName = (from: string, to: string, venueSlug?: string | null): string => {
  const slug = (venueSlug ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_CHARS)
    .replace(/-+$/g, "");
  const safeDate = (d: string) => d.replace(/[^0-9-]/g, "");
  return (
    [EXPORT_FILE_PREFIX, slug, safeDate(from), safeDate(to)].filter(Boolean).join("_") + ".xlsx"
  );
};

// Tên file chỉ có [a-z0-9_.-] nên `filename` và `filename*` trùng giá trị; vẫn ghi cả hai để sau này
// đổi sang tên có dấu thì không phải sửa web.
export const contentDisposition = (fileName: string): string => {
  const ascii = fileName.replace(/[^a-z0-9_.-]/g, "");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(ascii)}`;
};

// ----- Sheet 1: Thông tin -----

export const SHEET_NAMES = [
  "Thông tin",
  "Doanh thu theo ngày",
  "Doanh thu theo cụm",
  "Doanh thu theo môn",
  "Lấp đầy theo khung giờ",
  "Danh sách đơn",
] as const;

export const DEMO_NOTE = "Bản demo: chỉ dữ liệu mẫu";
export const CLOSED_LABEL = "Đóng cửa";
export const TOTAL_LABEL = "Tổng";
export const AVERAGE_LABEL = "Trung bình";
export const NO_ACTIVE_COURTS_NOTE = "Không có sân đang hoạt động trong phạm vi này";

const dateRangeText = (from: string, to: string) => `${formatDate(from)} – ${formatDate(to)}`;

export type InfoContext = {
  query: Pick<ExportQuery, "from" | "to" | "venueId" | "courtId" | "status" | "q">;
  venueName: string | null;
  count: number; // số dòng của sheet "Danh sách đơn"
  now: Date;
  isDemo: boolean;
};

export const infoSheet = ({ query, venueName, count, now, isDemo }: InfoContext): SheetData => {
  const range = dateRangeText(query.from, query.to);
  const listFilters = [
    `ngày chơi ${range}`,
    `cụm sân: ${venueName ?? "tất cả"}`,
    ...(query.courtId === undefined ? [] : [`mã sân con: ${query.courtId}`]),
    ...(query.status === undefined ? [] : [`trạng thái: ${BOOKING_STATUS_LABEL[query.status]}`]),
    ...(query.q === undefined ? [] : [`từ khoá khách: ${query.q}`]),
  ];
  const time = minutesToHhmm(toVietnamParts(now).minuteOfDay);
  const kv = (key: string, value: string): SheetRow => plain([textCell(key), textCell(value)]);
  const rows = [
    kv("Báo cáo", "Báo cáo đặt sân"),
    kv("Khoảng ngày (theo ngày chơi, giờ Việt Nam)", range),
    kv("Cụm sân", venueName ?? "Tất cả cụm"),
    kv(
      "Bộ lọc áp cho các sheet Doanh thu theo ngày / cụm / môn và Lấp đầy",
      `ngày chơi ${range}; cụm sân: ${venueName ?? "tất cả"} (không áp trạng thái, từ khoá khách, sân con)`,
    ),
    kv("Bộ lọc áp cho sheet Danh sách đơn", listFilters.join("; ")),
    kv("Số đơn trong Danh sách đơn", `${count} đơn`),
    kv("Thời điểm xuất", `Xuất lúc ${formatDate(now)} ${time} (giờ Việt Nam)`),
    kv(
      "Doanh thu",
      "Tạm tính theo ngày chơi, gồm đơn chưa diễn ra; chỉ tính đơn Đã xác nhận và Đã nhận sân.",
    ),
    kv(
      "Lấp đầy",
      "Tính theo giờ mở cửa và sân con đang hoạt động hiện tại, khung 60 phút; tính cả đơn Chờ xác nhận, không tính đơn Đã huỷ.",
    ),
    ...(isDemo ? [kv("Ghi chú", DEMO_NOTE)] : []),
  ];
  return {
    name: SHEET_NAMES[0],
    columns: [
      { header: "Mục", width: 44 },
      { header: "Giá trị", width: 90 },
    ],
    rows,
  };
};

// ----- Sheet 2–4: doanh thu -----

export type AmountCount = { amount: Prisma.Decimal; count: number };
const ZERO: AmountCount = { amount: new Prisma.Decimal(0), count: 0 };

const sum = (items: readonly AmountCount[]): AmountCount => ({
  amount: items.reduce((acc, x) => acc.plus(x.amount), new Prisma.Decimal(0)),
  count: items.reduce((acc, x) => acc + x.count, 0),
});

export const dailySheet = (
  from: string,
  to: string,
  byDay: ReadonlyMap<string, AmountCount>,
): SheetData => {
  const days = dateList(from, to).map((date) => ({ date, ...(byDay.get(date) ?? ZERO) }));
  const total = sum(days);
  return {
    name: SHEET_NAMES[1],
    columns: [
      { header: "Ngày", width: 14 },
      { header: "Thứ", width: 12 },
      { header: "Số đơn", width: 10 },
      { header: "Doanh thu", width: 18 },
    ],
    rows: [
      ...days.map((d) =>
        plain([
          dateCell(d.date),
          textCell(formatWeekday(dayOfWeekOfDateString(d.date))),
          intCell(d.count),
          moneyCell(d.amount),
        ]),
      ),
      bold([textCell(TOTAL_LABEL), null, intCell(total.count), moneyCell(total.amount)]),
    ],
  };
};

export const VENUE_STATUS_LABEL = {
  active: "Đang hoạt động",
  inactive: "Ngừng hoạt động",
} as const;

export type VenueRevenue = { name: string; isActive: boolean } & AmountCount;
export type SportRevenue = { name: string } & AmountCount;

// Doanh thu giảm dần rồi theo tên (localeCompare "vi" – chủ dự án chốt)
const byRevenueThenName = <T extends { name: string } & AmountCount>(a: T, b: T): number =>
  b.amount.comparedTo(a.amount) || a.name.localeCompare(b.name, "vi");

export const venueSheet = (venues: readonly VenueRevenue[]): SheetData => {
  const sorted = [...venues].sort(byRevenueThenName);
  const total = sum(sorted);
  return {
    name: SHEET_NAMES[2],
    columns: [
      { header: "Cụm sân", width: 36 },
      { header: "Trạng thái cụm", width: 20 },
      { header: "Số đơn", width: 10 },
      { header: "Doanh thu", width: 18 },
    ],
    rows: [
      ...sorted.map((v) =>
        plain([
          textCell(v.name),
          textCell(v.isActive ? VENUE_STATUS_LABEL.active : VENUE_STATUS_LABEL.inactive),
          intCell(v.count),
          moneyCell(v.amount),
        ]),
      ),
      bold([textCell(TOTAL_LABEL), null, intCell(total.count), moneyCell(total.amount)]),
    ],
  };
};

export const sportSheet = (sports: readonly SportRevenue[]): SheetData => {
  const sorted = [...sports].sort(byRevenueThenName);
  const total = sum(sorted);
  return {
    name: SHEET_NAMES[3],
    columns: [
      { header: "Môn", width: 28 },
      { header: "Số đơn", width: 10 },
      { header: "Doanh thu", width: 18 },
    ],
    rows: [
      ...sorted.map((s) => plain([textCell(s.name), intCell(s.count), moneyCell(s.amount)])),
      bold([textCell(TOTAL_LABEL), intCell(total.count), moneyCell(total.amount)]),
    ],
  };
};

// ----- Sheet 5: lấp đầy -----

export const occupancySheet = (occupancy: OccupancyCore): SheetData => {
  const columns = [
    { header: "Khung giờ", width: 14 },
    { header: "Đã đặt (phút)", width: 16 },
    { header: "Sức chứa (phút)", width: 18 },
    { header: "Tỷ lệ (%)", width: 12 },
  ];
  if (!occupancy.hasActiveCourts) {
    return { name: SHEET_NAMES[4], columns, rows: [plain([textCell(NO_ACTIVE_COURTS_NOTE)])] };
  }
  const closed = (label: string): SheetRow =>
    plain([
      textCell(label),
      textCell(CLOSED_LABEL),
      textCell(CLOSED_LABEL),
      textCell(CLOSED_LABEL),
    ]);
  const { total } = occupancy;
  return {
    name: SHEET_NAMES[4],
    columns,
    rows: [
      ...occupancy.hours.map((h) =>
        h.rate === null
          ? closed(h.label)
          : plain([
              textCell(h.label),
              intCell(h.bookedMinutes),
              intCell(h.capacityMinutes),
              intCell(h.rate),
            ]),
      ),
      // Dòng trung bình lấy đúng total.rate của trang tổng quan (không tính lại)
      bold([
        textCell(AVERAGE_LABEL),
        intCell(total.bookedMinutes),
        intCell(total.capacityMinutes),
        total.rate === null ? textCell(CLOSED_LABEL) : intCell(total.rate),
      ]),
    ],
  };
};

// ----- Sheet 6: danh sách đơn -----

// adminBookingSelect + các cột chỉ có trong file. KHÔNG passwordHash, tokenVersion. `userId` (đã có
// trong adminBookingSelect) chỉ dùng để quyết định che, không ghi ra file (BR-07).
export const exportBookingSelect = {
  ...adminBookingSelect,
  user: { select: { name: true, phone: true, email: true } },
  checkedInAt: true,
  cancelledAt: true,
  cancelledBy: true,
  cancelledById: true,
  cancelReason: true,
} as const satisfies Prisma.BookingSelect;

export type ExportBookingRow = Prisma.BookingGetPayload<{ select: typeof exportBookingSelect }>;

export const BOOKING_LIST_COLUMNS: readonly ColumnSpec[] = [
  { header: "Mã đơn", width: 10 },
  { header: "Ngày", width: 13 },
  { header: "Thứ", width: 11 },
  { header: "Bắt đầu", width: 10 },
  { header: "Kết thúc", width: 10 },
  { header: "Thời lượng (phút)", width: 17 },
  { header: "Cụm sân", width: 30 },
  { header: "Sân con", width: 16 },
  { header: "Môn", width: 16 },
  { header: "Khách", width: 26 },
  { header: "Số điện thoại", width: 16 },
  { header: "Email", width: 30 },
  { header: "Trạng thái", width: 14 },
  { header: "Thành tiền", width: 16 },
  { header: "Định kỳ", width: 22 },
  { header: "Đặt lúc", width: 18 },
  { header: "Nhận sân lúc", width: 18 },
  { header: "Huỷ lúc", width: 18 },
  { header: "Người huỷ", width: 28 },
  { header: "Lý do huỷ", width: 40 },
];

// "Khách" / "Quản lý <tên>" / "Quản lý" (tài khoản đã xoá, hoặc người xuất là demo: không kèm tên –
// chủ dự án chốt, tên Quản lý thật không đi ra file của tài khoản demo công khai)
export const cancelledByText = (
  by: CancelActor | null,
  name: string | undefined,
  hideName: boolean,
): string | null => {
  if (by === null) return null;
  if (by === CancelActor.CUSTOMER) return "Khách";
  return name === undefined || hideName ? "Quản lý" : `Quản lý ${name}`;
};

// "Lý do huỷ" do Quản lý thật nhập có thể chứa thông tin riêng: người xuất là demo chỉ thấy lý do của
// đơn do KHÁCH huỷ hoặc do tài khoản seed huỷ; Quản lý khác (hoặc đã xoá) → để trống (bảo mật T-1).
export const cancelReasonText = (row: ExportBookingRow, viewer: DemoViewer): string | null => {
  if (!viewer.isDemo || row.cancelledBy !== CancelActor.ADMIN) return row.cancelReason;
  const bySeed = row.cancelledById !== null && viewer.seedUserIds.has(row.cancelledById);
  return bySeed ? row.cancelReason : null;
};

export const recurringText = (recurring: { id: number; index: number; weeks: number } | null) =>
  recurring ? `Chuỗi #${recurring.id} · Buổi ${recurring.index}/${recurring.weeks}` : null;

export type RowContext = {
  viewer?: DemoViewer;
  names?: ReadonlyMap<number, string>; // id người huỷ → tên (không có khi người xuất là demo)
};

export const bookingRowCells = (
  row: ExportBookingRow,
  { viewer = NOT_DEMO, names = new Map() }: RowContext = {},
): Cell[] => {
  // toAdminBookingItem: ngày VN, giờ HH:mm ("24:00"), che SĐT nếu viewer là demo và khách không phải seed
  const item = toAdminBookingItem(row, viewer);
  const masked = hidesContactOf(viewer, row.userId);
  const cancelledName = row.cancelledById === null ? undefined : names.get(row.cancelledById);
  return [
    intCell(row.id),
    dateCell(item.date),
    textCell(formatWeekday(dayOfWeekOfDateString(item.date))),
    textCell(item.startTime),
    textCell(item.endTime),
    intCell(diffMinutes(row.startAt, row.endAt)),
    textCell(item.venue.name),
    textCell(item.court.name),
    textCell(item.sport.name),
    textCell(item.customer.name),
    textCell(item.customer.phone),
    textCell(masked ? maskEmail(row.user.email) : row.user.email),
    textCell(BOOKING_STATUS_LABEL[row.status]),
    moneyCell(row.totalPrice),
    textCell(recurringText(item.recurring)),
    dateTimeCell(row.createdAt),
    dateTimeCell(row.checkedInAt),
    dateTimeCell(row.cancelledAt),
    textCell(cancelledByText(row.cancelledBy, cancelledName, viewer.isDemo)),
    textCell(cancelReasonText(row, viewer)),
  ];
};

export const bookingListSheetHead = (): Omit<SheetData, "rows"> => ({
  name: SHEET_NAMES[5],
  columns: BOOKING_LIST_COLUMNS,
});
