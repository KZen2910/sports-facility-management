import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PreviewCourt, PreviewData, PreviewDay } from "./types";

// Dữ liệu và khung dùng chung cho test của excel-import: bản xem trước F-OK (Sân 1 thay giá, Sân 3 mới,
// Sân 2 không đổi, 28 khung giá) và bản có lỗi F-ERR (6 lỗi trên 5 dòng).

export const makeClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

export function withClient(client: QueryClient = makeClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

export const xlsxFile = (name = "gia.xlsx", size = 100): File =>
  new File([new Uint8Array(size)], name, {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

const day = (
  dayOfWeek: number,
  rules: [string, string, string][],
  gaps: [string, string][] = [],
): PreviewDay => ({
  dayOfWeek,
  rules: rules.map(([startTime, endTime, pricePerHour]) => ({ startTime, endTime, pricePerHour })),
  gaps: gaps.map(([startTime, endTime]) => ({ startTime, endTime })),
});

const week = (
  rules: [string, string, string][],
  sundayGaps: [string, string][] = [],
): PreviewDay[] => [0, 1, 2, 3, 4, 5, 6].map((d) => day(d, rules, d === 0 ? sundayGaps : []));

export const COURT_1: PreviewCourt = {
  name: "Sân 1",
  sportName: "Pickleball",
  isActive: true,
  status: "REPLACE",
  ruleCountBefore: 21,
  ruleCountAfter: 14,
  upcomingBookingCount: 5,
  days: week([
    ["06:00", "17:00", "200000"],
    ["17:00", "24:00", "300000"],
  ]),
};
export const COURT_3: PreviewCourt = {
  name: "Sân 3",
  sportName: "Pickleball",
  isActive: true,
  status: "NEW",
  ruleCountAfter: 14,
  ruleCountBefore: 0,
  upcomingBookingCount: 0,
  days: week(
    [
      ["06:00", "17:00", "200000"],
      ["17:00", "21:00", "300000"],
    ],
    [],
  ).map((d) =>
    d.dayOfWeek === 0 ? { ...d, gaps: [{ startTime: "21:00", endTime: "23:00" }] } : d,
  ),
};
export const COURT_2: PreviewCourt = {
  name: "Sân 2",
  sportName: "Pickleball",
  isActive: true,
  status: "UNCHANGED",
  ruleCountBefore: 14,
  ruleCountAfter: 14,
  upcomingBookingCount: 0,
  days: [],
};

export const PREVIEW_OK: PreviewData = {
  previewId: "abcdefghijklmnopqrstuv",
  // Còn 30 phút kể từ lúc nạp file; test cần mốc cố định thì ghi đè (03:30Z = 10:30 giờ VN)
  expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  venue: {
    id: 7,
    name: "CLB Pickleball Sao Mai",
    slug: "clb-pickleball-sao-mai",
    openTime: "06:00",
    closeTime: "23:00",
    isActive: true,
  },
  summary: {
    courtsCreated: 1,
    courtsReplaced: 2,
    rulesWritten: 28,
    courtsUnchanged: 1,
    errorCount: 0,
    warningCount: 2,
  },
  courts: [COURT_1, COURT_2, COURT_3],
  errors: [],
  errorsTruncated: 0,
  readOnly: false,
  warnings: [
    {
      courtName: "Sân 1",
      dayOfWeek: null,
      code: "UPCOMING_BOOKINGS",
      message: "Sân 1 có 5 đơn sắp tới, giữ nguyên giá đã đặt",
    },
    {
      courtName: "Sân 3",
      dayOfWeek: 0,
      code: "PRICE_GAP",
      message: "Sân 3 – Chủ nhật: Chưa có giá 21:00 – 23:00",
    },
  ],
};

export const PREVIEW_ERRORS: PreviewData = {
  ...PREVIEW_OK,
  previewId: null,
  expiresAt: null,
  courts: [],
  warnings: [],
  summary: { ...PREVIEW_OK.summary, errorCount: 5, warningCount: 0 },
  errors: [
    { sheet: "Sân con", row: 4, column: "Môn", message: "Vui lòng chọn môn" },
    {
      sheet: "Bảng giá",
      row: 12,
      column: "Giá mỗi giờ",
      message: "Giá từ 10.000 ₫ đến 10.000.000 ₫ mỗi giờ, là bội số của 1.000 ₫",
    },
    { sheet: "Bảng giá", row: 15, column: "Bắt đầu", message: "Giờ phải là mốc 00 hoặc 30 phút" },
    {
      sheet: "Bảng giá",
      row: 15,
      column: "Kết thúc",
      message: "Giờ kết thúc phải sau giờ bắt đầu",
    },
    {
      sheet: "Bảng giá",
      row: 20,
      column: "Sân con",
      message: "Không tìm thấy sân con 'Sân 9' trong cụm hoặc trong sheet Sân con",
    },
    { sheet: "Bảng giá", row: 3, column: null, message: "Dòng bị lỗi" },
  ],
};

export const PREVIEW_NO_CHANGE: PreviewData = {
  ...PREVIEW_OK,
  previewId: null,
  expiresAt: null,
  courts: [{ ...COURT_2 }],
  warnings: [],
  summary: {
    ...PREVIEW_OK.summary,
    courtsCreated: 0,
    courtsReplaced: 0,
    rulesWritten: 0,
    warningCount: 0,
  },
};
