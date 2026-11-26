import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import * as web from "./format";

// email FE-1 (design email 3, BR-06): api/src/lib/vnFormat.ts là bản CHÉP CÓ KIỂM của file này để
// viết nội dung email. Cùng một bảng ca biên đi qua cả hai bản; kết quả phải giống từng ký tự (kể cả
// U+00A0 trước ₫). Bản API nhận thêm Date/ISO ở formatWeekdayDate và Prisma.Decimal ở formatVnd:
// chỉ so phần chung (chuỗi "yyyy-MM-dd", số / chuỗi Decimal). vnFormat.ts không import gì nên chỉ
// cần file nguồn; thiếu api/: máy dev bỏ qua, CI báo lỗi (apiParityReady).
// Mọi giờ tính theo Asia/Ho_Chi_Minh: chạy được dưới TZ=America/New_York (kiểm bằng tay khi sửa).

const apiPath = fileURLToPath(new URL("../../../api/src/lib/vnFormat.ts", import.meta.url));
const apiAvailable = apiParityReady([apiPath]);

type DateInput = Date | string | number;
type ApiModule = {
  VN_TIME_ZONE: string;
  EMPTY_VALUE: string;
  formatVnd: (amount: number | string | { toString(): string }) => string;
  formatDate: (input: DateInput) => string;
  formatTimeRange: (startAt: DateInput, endAt: DateInput) => string;
  formatDateTimeVn: (input: DateInput) => string;
  formatRecurrence: (dayOfWeek: number, startTime: string, endTime: string) => string;
  formatWeekdayDate: (input: DateInput, separator?: string) => string;
};

let api: ApiModule;

beforeAll(async () => {
  if (!apiAvailable) return;
  api = (await import(/* @vite-ignore */ pathToFileURL(apiPath).href)) as ApiModule;
});

// --- Bảng ca biên chung ------------------------------------------------------------------------

const MONEY: (number | string)[] = [
  0,
  "0",
  "0.00",
  1,
  120000,
  "270000",
  "90000.00",
  "999999999",
  1_000_000_000,
  9_007_199_254_740_991,
  -50000,
  // Chuỗi số nguyên qua BigInt ở cả hai bản (admin-dashboard review "Nên sửa 3")
  "-50000",
  "-0",
  " 120000 ",
  "99999999999999999",
  "123456789012345678901",
  "",
  "   ",
  "abc",
  Number.NaN,
  Number.POSITIVE_INFINITY,
];

// Thời điểm UTC quanh các mốc theo giờ VN (+07:00, không có giờ mùa hè)
const INSTANTS: DateInput[] = [
  "2026-11-27T11:00:00Z", // 18:00 VN
  "2026-11-27T16:59:00Z", // 23:59 VN
  "2026-11-27T17:00:00Z", // nửa đêm VN → sang 28/11
  "2026-11-28T17:30:00Z", // 00:30 VN Chủ nhật 29/11, vẫn Thứ Bảy 28/11 theo UTC
  "2026-12-31T16:59:59Z", // 23:59 VN 31/12
  "2026-12-31T17:00:00Z", // 00:00 VN 01/01/2027
  "2026-12-31T23:00:00Z", // 06:00 VN 01/01/2027, vẫn 31/12 ở New York
  "2027-01-01T00:00:00Z", // 07:00 VN
  "2024-02-28T17:00:00Z", // 29/02/2024 (năm nhuận)
  "2026-03-08T07:00:00Z", // New York đổi giờ mùa hè (VN không đổi)
  "2026-11-01T06:00:00Z", // New York trở về giờ chuẩn
  "2026-11-27T18:00:00+07:00",
  new Date("2026-11-29T05:00:00Z"),
  Date.UTC(2026, 10, 29, 16, 0), // epoch ms
  "khong-phai-ngay",
  "",
];

const RANGES: { name: string; start: DateInput; end: DateInput }[] = [
  { name: "18:00 – 19:30", start: "2026-11-27T11:00:00Z", end: "2026-11-27T12:30:00Z" },
  { name: "23:00 – 24:00", start: "2026-11-27T16:00:00Z", end: "2026-11-27T17:00:00Z" },
  { name: "00:00 – 01:00", start: "2026-11-27T17:00:00Z", end: "2026-11-27T18:00:00Z" },
  { name: "qua năm 23:00 – 24:00", start: "2026-12-31T16:00:00Z", end: "2026-12-31T17:00:00Z" },
  { name: "qua đêm 23:30 – 00:30", start: "2026-11-27T16:30:00Z", end: "2026-11-27T17:30:00Z" },
  {
    name: "nhiều ngày, kết thúc 00:00",
    start: "2026-11-25T11:00:00Z",
    end: "2026-11-27T17:00:00Z",
  },
  { name: "Date + epoch", start: new Date("2026-11-29T01:00:00Z"), end: Date.UTC(2026, 10, 29, 2) },
  { name: "start sai", start: "x", end: "2026-11-27T12:30:00Z" },
  { name: "end sai", start: "2026-11-27T11:00:00Z", end: "" },
];

const DATE_STRINGS = [
  "2026-11-29", // Chủ nhật
  "2026-11-28", // Thứ Bảy
  "2026-11-30", // Thứ Hai
  "2026-01-01",
  "2026-12-31",
  "2027-01-03", // Chủ nhật đầu năm
  "2024-02-29", // năm nhuận
  "2026-02-29", // không có thật
  "2026-02-30",
  "2026-13-01",
  "2026-11-00",
  "2026-1-5",
  "29/11/2026",
  "",
];

const RECURRENCES: [number, string, string][] = [
  [0, "18:00", "19:30"], // Chủ nhật
  [2, "18:00", "19:30"],
  [6, "23:00", "24:00"],
  [1, "00:00", "01:00"],
  [7, "18:00", "19:00"], // ngoài 0–6
  [-1, "18:00", "19:00"],
];

// --- So hai bản ---------------------------------------------------------------------------------

describe.skipIf(!apiAvailable)("parity web/src/lib/format.ts ↔ api/src/lib/vnFormat.ts", () => {
  it("hằng số", () => {
    expect(api.VN_TIME_ZONE).toBe(web.VN_TIME_ZONE);
    expect(api.EMPTY_VALUE).toBe(web.EMPTY_VALUE);
  });

  it.each(MONEY.map((m) => [String(m), m] as const))("formatVnd(%s)", (_, amount) => {
    expect(api.formatVnd(amount)).toBe(web.formatVnd(amount));
  });

  it("formatVnd: đối tượng có toString() (như Prisma.Decimal) = chuỗi Decimal của web", () => {
    for (const raw of ["0", "270000", "90000.00", "999999999"]) {
      expect(api.formatVnd({ toString: () => raw })).toBe(web.formatVnd(raw));
    }
  });

  it.each(INSTANTS.map((i) => [String(i), i] as const))("formatDate(%s)", (_, input) => {
    expect(api.formatDate(input)).toBe(web.formatDate(input));
  });

  it.each(INSTANTS.map((i) => [String(i), i] as const))("formatDateTimeVn(%s)", (_, input) => {
    expect(api.formatDateTimeVn(input)).toBe(web.formatDateTimeVn(input));
  });

  it.each(RANGES)("formatTimeRange: $name", ({ start, end }) => {
    expect(api.formatTimeRange(start, end)).toBe(web.formatTimeRange(start, end));
  });

  it.each(DATE_STRINGS)("formatWeekdayDate(%j)", (date) => {
    expect(api.formatWeekdayDate(date)).toBe(web.formatWeekdayDate(date));
    expect(api.formatWeekdayDate(date, ", ")).toBe(web.formatWeekdayDate(date, ", "));
  });

  it.each(RECURRENCES)("formatRecurrence(%i, %s, %s)", (day, start, end) => {
    expect(api.formatRecurrence(day, start, end)).toBe(web.formatRecurrence(day, start, end));
  });

  it("formatWeekdayDate của API: thời điểm đổi sang ngày VN trước, khớp web với ngày VN tương ứng", () => {
    // Phần chỉ API có, so với web qua ngày VN (formatDate → yyyy-MM-dd)
    for (const input of INSTANTS) {
      const vn = web.formatDate(input);
      if (vn === web.EMPTY_VALUE) {
        expect(api.formatWeekdayDate(input)).toBe(web.EMPTY_VALUE);
        continue;
      }
      const [d, m, y] = vn.split("/");
      expect(api.formatWeekdayDate(input)).toBe(web.formatWeekdayDate(`${y}-${m}-${d}`));
    }
  });
});

// --- Kỳ vọng cố định: hai bản cùng trôi theo một hướng vẫn bị bắt --------------------------------

describe("format.ts: ca biên cố định (không cần API)", () => {
  it("tiền", () => {
    expect(web.formatVnd(0)).toBe("0 ₫");
    expect(web.formatVnd("90000.00")).toBe("90.000 ₫");
    expect(web.formatVnd(1_000_000_000)).toBe("1.000.000.000 ₫");
    expect(web.formatVnd("")).toBe("—");
  });

  it("ngày giờ theo giờ VN, không theo múi giờ máy", () => {
    expect(web.formatDate("2026-12-31T17:00:00Z")).toBe("01/01/2027");
    expect(web.formatDate("2026-12-31T23:00:00Z")).toBe("01/01/2027");
    expect(web.formatDateTimeVn("2026-11-27T17:00:00Z")).toBe("00:00 28/11/2026");
    expect(web.formatDateTimeVn("2026-03-08T07:00:00Z")).toBe("14:00 08/03/2026");
  });

  it("24:00 và qua đêm", () => {
    expect(web.formatTimeRange("2026-11-27T16:00:00Z", "2026-11-27T17:00:00Z")).toBe(
      "23:00 – 24:00",
    );
    expect(web.formatTimeRange("2026-12-31T16:00:00Z", "2026-12-31T17:00:00Z")).toBe(
      "23:00 – 24:00",
    );
    expect(web.formatTimeRange("2026-11-27T16:30:00Z", "2026-11-27T17:30:00Z")).toBe(
      "23:30 – 00:30",
    );
  });

  it("Chủ nhật viết 'Chủ nhật' (email D-3, booking Q-QA-01)", () => {
    expect(web.formatWeekdayDate("2026-11-29")).toBe("Chủ nhật 29/11/2026");
    expect(web.formatWeekdayDate("2027-01-03", ", ")).toBe("Chủ nhật, 03/01/2027");
    expect(web.formatWeekdayDate("2026-02-29")).toBe("—");
    expect(web.formatRecurrence(0, "18:00", "19:30")).toBe("Chủ nhật hằng tuần, 18:00 – 19:30");
  });
});
