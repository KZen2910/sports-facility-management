import { Prisma } from "../../generated/prisma/client";
import { hhmmToMinutes, minutesToHhmm } from "../../utils/time";
import {
  type Cell,
  type ColumnSpec,
  type ListValidation,
  type SheetData,
  type SheetRow,
  MONEY_FORMAT,
  moneyCell,
  textCell,
} from "../admin-exports/exports.view";
import { type XlsxWriter, writeSheet, writeXlsxToBuffer } from "../admin-exports/xlsxWriter";
import { hoursText } from "../pricing/pricing.calc";
import {
  COURT_HEADERS,
  DAY_LABELS,
  DAY_ORDER,
  EXAMPLE_COURT_NAME,
  EXAMPLE_ROW_NOTE,
  IMPORT_LIMITS,
  MIB,
  PRICE_HEADERS,
  SHEET_COURTS,
  SHEET_GUIDE,
  SHEET_PRICES,
} from "./imports.messages";
import { type StateRule, compareNames } from "./imports.plan";

// File mẫu nhập Excel (design excel-import 3.3): 3 sheet Hướng dẫn / Sân con / Bảng giá, điền sẵn dữ
// liệu hiện tại của cụm để sửa rồi nhập lại (đọc lại file mẫu nguyên vẹn phải ra "không có thay đổi").
// Mọi chữ là ô chữ (inlineStr) qua textCell; cột giờ là ô chữ ("@") để "24:00" không bị Excel đổi thành
// ngày giờ; chỉ cột tiền là ô số. Hàm thuần: nhận dữ liệu đã đọc, không chạm DB.

export type TemplateCourt = { id: number; name: string; sportName: string };
export type TemplateInput = {
  venue: { name: string; slug: string; openTime: string; closeTime: string };
  courts: readonly TemplateCourt[];
  // Tên các môn đang hoạt động (danh sách chọn ở cột Môn)
  activeSportNames: readonly string[];
  rules: readonly StateRule[];
};

export const TEMPLATE_FILE_PREFIX = "mau-nhap";

export const templateFileName = (slug: string): string => {
  const safe = slug
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120)
    .replace(/-+$/g, "");
  return `${[TEMPLATE_FILE_PREFIX, safe].filter(Boolean).join("_")}.xlsx`;
};

const guideSheet = (input: TemplateInput): SheetData => {
  const { venue } = input;
  const lines = [
    `Nhập sân con và bảng giá cho cụm "${venue.name}" (giờ mở cửa ${hoursText(venue.openTime, venue.closeTime)}).`,
    "",
    "Cách làm: sửa trực tiếp hai sheet Sân con và Bảng giá, lưu file (.xlsx) rồi tải lên trang Cụm sân để xem trước. Chỉ khi bấm Xác nhận dữ liệu mới được ghi.",
    "Sheet Sân con: mỗi dòng một sân, gồm Tên sân con và Môn (chọn từ danh sách). Sân chưa có trong cụm sẽ được tạo mới; sân đã có thì giữ nguyên, không đổi môn bằng file này.",
    "Sheet Bảng giá: mỗi dòng một khung giờ của một sân: Sân con, Thứ (Thứ 2 … Thứ 7, Chủ nhật), Bắt đầu, Kết thúc (dạng 06:00, mốc 00 hoặc 30 phút), Giá mỗi giờ (từ 10.000 đến 10.000.000, là bội số của 1.000).",
    "Sân con có ít nhất một dòng trong sheet Bảng giá: bảng giá của sân đó được THAY bằng đúng các dòng trong file, cho cả 7 ngày. Ngày không có dòng nào sẽ không còn khung giá.",
    "Xoá hết dòng của một sân con trong sheet Bảng giá = **giữ nguyên** bảng giá của sân đó, không phải xoá.",
    "Các khung của cùng một sân và cùng một thứ không được chồng nhau, và phải nằm trong giờ mở cửa của cụm.",
    "Không dùng công thức: ô có công thức chưa có kết quả sẽ bị từ chối (dán dạng giá trị).",
    `File tối đa ${IMPORT_LIMITS.maxFileBytes / MIB} MB, ${IMPORT_LIMITS.maxCourtRows} sân con và ${IMPORT_LIMITS.maxPriceRows} khung giá.`,
  ];
  const sports = input.activeSportNames;
  const rows: SheetRow[] = [];
  const count = Math.max(lines.length, sports.length);
  for (let i = 0; i < count; i++) {
    const cells: Cell[] = [textCell(lines[i]), null, null, null, null, textCell(sports[i])];
    rows.push({ cells });
  }
  return {
    name: SHEET_GUIDE,
    columns: [
      { header: "Hướng dẫn", width: 100 },
      { header: "", width: 2 },
      { header: "", width: 2 },
      { header: "", width: 2 },
      { header: "", width: 2 },
      { header: "Môn đang hoạt động", width: 24 },
    ],
    rows,
  };
};

const addOneHour = (hhmm: string): string => minutesToHhmm(hhmmToMinutes(hhmm) + 60);

const courtSheet = (input: TemplateInput, courts: readonly TemplateCourt[]): SheetData => {
  const columns: ColumnSpec[] = [
    { header: COURT_HEADERS[0], width: 28 },
    { header: COURT_HEADERS[1], width: 20 },
    { header: "Ghi chú", width: 34 },
  ];
  const rows: SheetRow[] = courts.map((c) => ({
    cells: [textCell(c.name), textCell(c.sportName)],
  }));
  if (courts.length === 0) {
    rows.push({
      cells: [
        textCell(EXAMPLE_COURT_NAME),
        textCell(input.activeSportNames[0]),
        textCell(EXAMPLE_ROW_NOTE),
      ],
    });
  }
  const sportEnd = Math.max(2, input.activeSportNames.length + 1);
  const validations: ListValidation[] = [
    {
      column: 2,
      fromRow: 2,
      toRow: IMPORT_LIMITS.maxCourtRows + 1,
      formula: `'${SHEET_GUIDE}'!$F$2:$F$${sportEnd}`,
    },
  ];
  return { name: SHEET_COURTS, columns, rows, dataValidations: validations };
};

const priceSheet = (input: TemplateInput, courts: readonly TemplateCourt[]): SheetData => {
  const columns: ColumnSpec[] = [
    { header: PRICE_HEADERS[0], width: 28 },
    { header: PRICE_HEADERS[1], width: 12 },
    { header: PRICE_HEADERS[2], width: 12, numFmt: "@" },
    { header: PRICE_HEADERS[3], width: 12, numFmt: "@" },
    { header: PRICE_HEADERS[4], width: 20, numFmt: MONEY_FORMAT },
    { header: "Ghi chú", width: 34 },
  ];
  const rows: SheetRow[] = [];
  const dayRank = new Map<number, number>(DAY_ORDER.map((d, i) => [d, i]));
  for (const court of courts) {
    const own = input.rules
      .filter((r) => r.courtId === court.id)
      .sort(
        (a, b) =>
          (dayRank.get(a.dayOfWeek) ?? 0) - (dayRank.get(b.dayOfWeek) ?? 0) ||
          hhmmToMinutes(a.startTime) - hhmmToMinutes(b.startTime),
      );
    for (const r of own) {
      rows.push({
        cells: [
          textCell(court.name),
          textCell(DAY_LABELS[r.dayOfWeek]),
          textCell(r.startTime),
          textCell(r.endTime),
          moneyCell(r.pricePerHour),
        ],
      });
    }
  }
  if (courts.length === 0) {
    const { openTime, closeTime } = input.venue;
    const oneHour = hhmmToMinutes(openTime) + 60 <= hhmmToMinutes(closeTime);
    rows.push({
      cells: [
        textCell(EXAMPLE_COURT_NAME),
        textCell(DAY_LABELS[1]),
        textCell(openTime),
        textCell(oneHour ? addOneHour(openTime) : closeTime),
        moneyCell(new Prisma.Decimal(100_000)),
        textCell(EXAMPLE_ROW_NOTE),
      ],
    });
  }
  const last = IMPORT_LIMITS.maxPriceRows + 1;
  const days = DAY_ORDER.map((d) => DAY_LABELS[d]).join(",");
  const validations: ListValidation[] = [
    {
      column: 1,
      fromRow: 2,
      toRow: last,
      formula: `'${SHEET_COURTS}'!$A$2:$A$${IMPORT_LIMITS.maxCourtRows + 1}`,
    },
    { column: 2, fromRow: 2, toRow: last, formula: `"${days}"` },
  ];
  return { name: SHEET_PRICES, columns, rows, dataValidations: validations };
};

export const buildTemplate = (input: TemplateInput, now: Date = new Date()): Promise<Buffer> => {
  const courts = [...input.courts].sort((a, b) => compareNames(a.name, b.name));
  return writeXlsxToBuffer((writer: XlsxWriter) => {
    writeSheet(writer, guideSheet(input));
    writeSheet(writer, courtSheet(input, courts));
    writeSheet(writer, priceSheet(input, courts));
  }, now);
};
