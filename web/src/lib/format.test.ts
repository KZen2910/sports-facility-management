import { afterAll, describe, expect, it } from "vitest";
import {
  EMPTY_VALUE,
  formatMonthKey,
  formatPoints,
  formatSignedPercent,
  formatSignedVnd,
  formatSoldHours,
  formatCompactNumber,
  formatDate,
  formatRelativeTime,
  formatDeadline,
  formatDateString,
  formatDayMonthString,
  formatDateRangeString,
  formatMonthString,
  formatDuration,
  formatDurationLong,
  formatPhone,
  displayPhone,
  phoneHref,
  formatRangeFrom,
  formatRecurrence,
  formatSessionDates,
  formatTimeRange,
  formatTimeRangeCompact,
  formatDayMonth,
  formatWeekday,
  formatWeekdayDate,
  formatWeekdayDateOf,
  minutesToHhmm,
  formatDateTime,
  formatInteger,
  formatOpeningHours,
  formatPricePerHour,
  formatVndSpoken,
  formatTime,
  formatVnd,
  formatDateTimeVn,
  formatHours,
  formatWeekRange,
} from "./format";

// Intl.NumberFormat("vi-VN") đặt khoảng trắng không ngắt dòng (U+00A0) trước ký hiệu ₫.
const NBSP = " ";

describe("formatVnd", () => {
  it("định dạng số nguyên theo kiểu Việt Nam", () => {
    expect(formatVnd(120000)).toBe(`120.000${NBSP}₫`);
    expect(formatVnd(1500000)).toBe(`1.500.000${NBSP}₫`);
    expect(formatVnd(0)).toBe(`0${NBSP}₫`);
  });

  it("nhận chuỗi Decimal từ API", () => {
    expect(formatVnd("120000")).toBe(`120.000${NBSP}₫`);
    expect(formatVnd("120000.00")).toBe(`120.000${NBSP}₫`);
  });

  // admin-dashboard TC-127: tổng doanh thu là chuỗi số nguyên, có thể vượt Number.MAX_SAFE_INTEGER
  it("chuỗi số nguyên lớn đúng từng chữ số", () => {
    expect(formatVnd("9999999999990")).toBe(`9.999.999.999.990${NBSP}₫`);
    expect(formatVnd("99999999999999999")).toBe(`99.999.999.999.999.999${NBSP}₫`);
    expect(formatVnd("0")).toBe(`0${NBSP}₫`);
  });

  it("trả ký tự rỗng thay vì NaN khi giá trị không hợp lệ", () => {
    expect(formatVnd("abc")).toBe(EMPTY_VALUE);
    expect(formatVnd("")).toBe(EMPTY_VALUE);
    expect(formatVnd(Number.NaN)).toBe(EMPTY_VALUE);
  });
});

// Đổi múi giờ của tiến trình để chứng minh kết quả luôn theo giờ Việt Nam (UTC+7),
// dù code chạy trên máy chủ UTC hay trình duyệt ở Mỹ, Nhật.
const ORIGINAL_TZ = process.env.TZ;
// Kèm độ lệch (phút, theo getTimezoneOffset) vào ngày 09/11/2026 để kiểm tra việc đổi TZ có tác dụng.
const HOST_TIME_ZONES: Array<[string, number]> = [
  ["UTC", 0],
  ["America/Los_Angeles", 480],
  ["Asia/Tokyo", -540],
  ["Asia/Ho_Chi_Minh", -420],
];

describe.each(HOST_TIME_ZONES)("ngày giờ khi máy chạy ở múi giờ %s", (tz, offset) => {
  afterAll(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  });

  it("qua nửa đêm UTC: 17:30 UTC ngày 09/11 là 00:30 ngày 10/11 ở Việt Nam", () => {
    process.env.TZ = tz;
    const iso = "2026-11-09T17:30:00.000Z";
    // Máy đã thật sự chạy ở múi giờ tz (nếu không, test này không chứng minh được gì)
    expect(new Date(iso).getTimezoneOffset()).toBe(offset);
    expect(formatDate(iso)).toBe("10/11/2026");
    expect(formatTime(iso)).toBe("00:30");
    expect(formatDateTime(iso)).toBe("10/11/2026 00:30");
  });

  it("giờ 24h, có số 0 đứng đầu", () => {
    process.env.TZ = tz;
    expect(formatTime("2026-11-09T11:30:00Z")).toBe("18:30");
    expect(formatTime("2026-03-01T02:05:00Z")).toBe("09:05");
    expect(formatDate("2026-03-01T02:05:00Z")).toBe("01/03/2026");
  });

  it("nhận Date và epoch milliseconds", () => {
    process.env.TZ = tz;
    const date = new Date(Date.UTC(2026, 0, 31, 16, 59));
    expect(formatDateTime(date)).toBe("31/01/2026 23:59");
    expect(formatDateTime(date.getTime() + 60_000)).toBe("01/02/2026 00:00");
  });
});

describe("ngày giờ không hợp lệ", () => {
  it("trả ký tự rỗng thay vì Invalid Date", () => {
    expect(formatDate("not-a-date")).toBe(EMPTY_VALUE);
    expect(formatTime(Number.NaN)).toBe(EMPTY_VALUE);
    expect(formatDateTime(new Date("x"))).toBe(EMPTY_VALUE);
  });
});

// TC-182 (design 4, ADR-0004)
describe("formatOpeningHours", () => {
  it("ghép giờ mở – giờ đóng, giữ nguyên 24:00", () => {
    expect(formatOpeningHours("06:00", "23:00")).toBe("06:00 – 23:00");
    expect(formatOpeningHours("05:30", "24:00")).toBe("05:30 – 24:00");
  });

  it("thiếu giá trị → ký tự trống", () => {
    expect(formatOpeningHours("", "23:00")).toBe(`${EMPTY_VALUE} – 23:00`);
  });
});

// TC-114 (BR-14, design pricing 4)
describe("formatPricePerHour", () => {
  it("giá mỗi giờ theo formatVnd, thêm hậu tố /giờ", () => {
    expect(formatPricePerHour(300000)).toBe(`300.000${NBSP}₫/giờ`);
    expect(formatPricePerHour("10000000")).toBe(`10.000.000${NBSP}₫/giờ`);
    expect(formatPricePerHour("125000")).toBe(`125.000${NBSP}₫/giờ`);
  });

  it("giá không hợp lệ → ký tự trống, không có hậu tố", () => {
    expect(formatPricePerHour("abc")).toBe(EMPTY_VALUE);
  });
});

describe("formatInteger", () => {
  it("dấu chấm ngăn cách hàng nghìn, không ký hiệu tiền", () => {
    expect(formatInteger(300000)).toBe("300.000");
    expect(formatInteger(10000)).toBe("10.000");
    expect(formatInteger(Number.NaN)).toBe("");
  });
});

// TC-120 / design venue-browse 4.3 (dòng "Còn trống 18:00 – 19:00, 12/11/2026")
describe("formatDateString", () => {
  it("yyyy-MM-dd → dd/MM/yyyy, không phụ thuộc múi giờ máy", () => {
    expect(formatDateString("2026-11-12")).toBe("12/11/2026");
    expect(formatDateString("2027-01-01")).toBe("01/01/2027");
  });

  it("sai định dạng → ký tự trống", () => {
    expect(formatDateString("12/11/2026")).toBe(EMPTY_VALUE);
    expect(formatDateString("")).toBe(EMPTY_VALUE);
  });
});

describe("formatDayMonthString", () => {
  it("yyyy-MM-dd → dd/MM", () => {
    expect(formatDayMonthString("2026-11-09")).toBe("09/11");
    expect(formatDayMonthString("2027-01-31")).toBe("31/01");
  });

  it("sai định dạng → ký tự trống", () => {
    expect(formatDayMonthString("09/11")).toBe(EMPTY_VALUE);
    expect(formatDayMonthString("")).toBe(EMPTY_VALUE);
  });
});

describe("TC-120 định dạng trang tra cứu", () => {
  it("giá giờ và giờ mở cửa", () => {
    expect(formatPricePerHour("120000")).toBe(`120.000${NBSP}₫/giờ`);
    expect(formatOpeningHours("06:00", "23:00")).toBe("06:00 – 23:00");
    expect(formatOpeningHours("05:30", "24:00")).toBe("05:30 – 24:00");
  });
});

describe("booking TC-126 định dạng đặt sân", () => {
  afterAll(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  });

  it.each(["UTC", "America/New_York", "Asia/Ho_Chi_Minh"])("không đổi theo TZ=%s", (tz) => {
    process.env.TZ = tz;
    expect(formatWeekdayDate("2026-11-12")).toBe("Thứ Năm 12/11/2026");
    expect(formatWeekdayDate("2026-11-15")).toBe("Chủ nhật 15/11/2026");
    expect(formatWeekdayDate("2026-11-16")).toBe("Thứ Hai 16/11/2026");
    expect(formatSessionDates(["2026-12-01", "2026-12-08"])).toBe(
      "Thứ Ba 01/12/2026, Thứ Ba 08/12/2026",
    );
    expect(formatSessionDates([])).toBe("");
    expect(formatVnd("500000")).toBe(`500.000${NBSP}₫`);
    // 23:00 – 24:00 VN ngày 25/11 = 16:00Z – 17:00Z
    expect(formatTimeRange("2026-11-25T16:00:00.000Z", "2026-11-25T17:00:00.000Z")).toBe(
      "23:00 – 24:00",
    );
    expect(formatTimeRange("2026-11-12T11:00:00.000Z", "2026-11-12T12:30:00.000Z")).toBe(
      "18:00 – 19:30",
    );
    // Bắt đầu 00:00 VN không phải "24:00"
    expect(formatTimeRange("2026-11-12T17:00:00.000Z", "2026-11-12T18:30:00.000Z")).toBe(
      "00:00 – 01:30",
    );
  });

  it("formatRangeFrom: 23:00 + 60 phút → 24:00, không 00:00", () => {
    expect(formatRangeFrom("23:00", 60)).toBe("23:00 – 24:00");
    expect(formatRangeFrom("18:00", 90)).toBe("18:00 – 19:30");
    expect(formatRangeFrom("16:00", 120)).toBe("16:00 – 18:00");
    expect(formatRangeFrom("18:15x", 60)).toBe(EMPTY_VALUE);
    expect(minutesToHhmm(1440)).toBe("24:00");
    expect(minutesToHhmm(0)).toBe("00:00");
  });

  it("minutesToHhmm: bản duy nhất, dùng chung cho đặt sân và bảng giá (review Nên sửa 6)", () => {
    expect(minutesToHhmm(1440)).toBe("24:00");
    expect(minutesToHhmm(1410)).toBe("23:30");
    expect(minutesToHhmm(1050)).toBe("17:30");
    expect(minutesToHhmm(30)).toBe("00:30");
    // Quá 24:00 (cộng thời lượng qua nửa đêm) quay vòng, chỉ đúng 1440 là "24:00"
    expect(minutesToHhmm(1470)).toBe("00:30");
  });

  it("formatDurationLong ghi đủ đơn vị phút", () => {
    expect(formatDurationLong(90)).toBe("1 giờ 30 phút");
    expect(formatDurationLong(60)).toBe("1 giờ");
    expect(formatDurationLong(45)).toBe("45 phút");
    expect(formatDurationLong(150)).toBe("2 giờ 30 phút");
    expect(formatDurationLong(0)).toBe(formatDuration(0));
  });

  it("formatDuration và ngày sai", () => {
    expect(formatDuration(60)).toBe("1 giờ");
    expect(formatDuration(90)).toBe("1 giờ 30");
    expect(formatDuration(240)).toBe("4 giờ");
    expect(formatWeekdayDate("2026-02-30")).toBe(EMPTY_VALUE);
    expect(formatWeekdayDate("12/11/2026")).toBe(EMPTY_VALUE);
  });
});

// my-account TC-113: hạn huỷ, "Đã huỷ lúc …" theo giờ VN, không đổi theo múi giờ máy.
describe("formatDeadline (my-account 4.4)", () => {
  afterAll(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  });

  it.each(["UTC", "America/New_York", "Asia/Ho_Chi_Minh"])("không đổi theo TZ=%s", (tz) => {
    process.env.TZ = tz;
    expect(formatDeadline("2026-11-13T11:00:00.000Z")).toBe("18:00 Thứ Sáu 13/11/2026");
    // 17:00Z = 00:00 VN ngày hôm sau: ngày và thứ theo VN
    expect(formatDeadline("2026-11-13T17:00:00.000Z")).toBe("00:00 Thứ Bảy 14/11/2026");
    expect(formatDeadline("2026-11-14T17:30:00.000Z")).toBe("00:30 Chủ nhật 15/11/2026");
    expect(formatTimeRange("2026-11-14T16:00:00.000Z", "2026-11-14T17:00:00.000Z")).toBe(
      "23:00 – 24:00",
    );
    expect(formatWeekdayDate("2026-11-14")).toBe("Thứ Bảy 14/11/2026");
    expect(formatWeekdayDate("2026-11-15")).toBe("Chủ nhật 15/11/2026");
  });

  it("giá trị sai → —", () => {
    expect(formatDeadline("abc")).toBe(EMPTY_VALUE);
  });
});

// recurring TC-102 (design 4.6)
describe("formatWeekday, formatRecurrence", () => {
  afterAll(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ;
    else process.env.TZ = ORIGINAL_TZ;
  });

  it.each(["UTC", "America/New_York"])("không đổi theo TZ=%s", (tz) => {
    process.env.TZ = tz;
    expect([0, 1, 2, 3, 4, 5, 6].map(formatWeekday)).toEqual([
      "Chủ nhật",
      "Thứ Hai",
      "Thứ Ba",
      "Thứ Tư",
      "Thứ Năm",
      "Thứ Sáu",
      "Thứ Bảy",
    ]);
    expect(formatRecurrence(2, "18:00", "19:30")).toBe("Thứ Ba hằng tuần, 18:00 – 19:30");
    expect(formatRecurrence(0, "06:00", "07:00")).toBe("Chủ nhật hằng tuần, 06:00 – 07:00");
    expect(formatRecurrence(2, "23:00", "24:00")).toBe("Thứ Ba hằng tuần, 23:00 – 24:00");
  });

  it("thứ sai → —", () => {
    expect(formatWeekday(7)).toBe(EMPTY_VALUE);
  });
});

// staff-schedule TC-083 (BR-04, Q-QA-07): số điện thoại khách cho nhân viên
describe("formatPhone / phoneHref", () => {
  it("10 chữ số bắt đầu 0 → nhóm 4-3-3; tel: bỏ khoảng trắng", () => {
    expect(formatPhone("0901234567")).toBe("0901 234 567");
    expect(phoneHref("0901234567")).toBe("tel:0901234567");
    expect(phoneHref(formatPhone("0901234567"))).toBe("tel:0901234567");
  });

  it("dạng khác giữ nguyên văn, không ném lỗi", () => {
    expect(formatPhone("+84901234567")).toBe("+84901234567");
    expect(formatPhone("12345")).toBe("12345");
    expect(formatPhone("090123456")).toBe("090123456");
    expect(formatPhone("09012345678")).toBe("09012345678");
    expect(phoneHref("+84 901 234 567")).toBe("tel:+84901234567");
    expect(phoneHref("12345")).toBe("tel:12345");
  });
});

// admin-bookings 2.11 (C-1): chuỗi đã che trên bản demo không định dạng lại
describe("displayPhone", () => {
  it("không che → formatPhone; đã che → nguyên văn", () => {
    expect(displayPhone("0901234567", false)).toBe("0901 234 567");
    expect(displayPhone("09******67", true)).toBe("09******67");
    expect(displayPhone("0901234567", true)).toBe("0901234567");
    expect(displayPhone("******", true)).toBe("******");
  });
});

describe("formatWeekdayDate với dấu ngăn cách (tiêu đề lịch nhân viên)", () => {
  it('", " → "Thứ Năm, 19/11/2026"; mặc định giữ khoảng trắng', () => {
    expect(formatWeekdayDate("2026-11-19", ", ")).toBe("Thứ Năm, 19/11/2026");
    expect(formatWeekdayDate("2026-11-22", ", ")).toBe("Chủ nhật, 22/11/2026");
    expect(formatWeekdayDate("2026-11-19")).toBe("Thứ Năm 19/11/2026");
  });
});

// admin-bookings TC-104 (BR-12, design 4.2)
describe("formatWeekRange, formatDateTimeVn", () => {
  it("tuần trong một năm: ghi năm một lần", () => {
    expect(formatWeekRange("2026-11-23")).toBe("23/11 – 29/11/2026");
  });
  it("tuần qua năm: ghi năm hai đầu", () => {
    expect(formatWeekRange("2026-12-28")).toBe("28/12/2026 – 03/01/2027");
  });
  it("sai định dạng / ngày không có thật → —", () => {
    expect(formatWeekRange("abc")).toBe(EMPTY_VALUE);
    expect(formatWeekRange("2026-02-30")).toBe(EMPTY_VALUE);
  });
  it("tiền tạm tính, số điện thoại của lịch tổng", () => {
    expect(formatVnd("15300000")).toBe(`15.300.000${NBSP}₫`);
    expect(formatPhone("0901234567")).toBe("0901 234 567");
  });
  it("giờ trước ngày theo giờ VN: 03:15Z → 10:15 20/11/2026; 17:00Z → 00:00 ngày sau", () => {
    expect(formatDateTimeVn("2026-11-20T03:15:00.000Z")).toBe("10:15 20/11/2026");
    expect(formatDateTimeVn("2026-11-20T17:00:00.000Z")).toBe("00:00 21/11/2026");
    expect(formatDateTimeVn("x")).toBe(EMPTY_VALUE);
  });
});

describe("formatTimeRangeCompact, formatDayMonth (tasks – dòng gắn đơn)", () => {
  it("dải giờ không khoảng trắng, 24:00 khi hết ngày; ngày dd/MM theo giờ VN", () => {
    expect(formatTimeRangeCompact("2026-11-25T11:00:00.000Z", "2026-11-25T12:30:00.000Z")).toBe(
      "18:00–19:30",
    );
    expect(formatTimeRangeCompact("2026-11-25T16:00:00.000Z", "2026-11-25T17:00:00.000Z")).toBe(
      "23:00–24:00",
    );
    // 17:30 UTC ngày 24/11 là 00:30 ngày 25/11 ở Việt Nam
    expect(formatDayMonth("2026-11-24T17:30:00.000Z")).toBe("25/11");
    expect(formatDayMonth("2026-03-01T02:05:00Z")).toBe("01/03");
  });

  it("không hợp lệ → —", () => {
    expect(formatTimeRangeCompact("x", "2026-11-25T12:30:00.000Z")).toBe(EMPTY_VALUE);
    expect(formatDayMonth("x")).toBe(EMPTY_VALUE);
  });
});

// admin-dashboard TC-137: bảng lấp đầy ghi số giờ, 1 chữ số thập phân kiểu vi-VN
describe("formatHours", () => {
  it.each([
    [630, "10,5"],
    [840, "14"],
    [0, "0"],
    [4116, "68,6"],
    [100, "1,7"],
  ])("%d phút → %s giờ", (minutes, text) => {
    expect(formatHours(minutes)).toBe(text);
  });

  it("giá trị sai → —", () => {
    expect(formatHours(Number.NaN)).toBe(EMPTY_VALUE);
  });
});

describe("formatDateRangeString, formatMonthString", () => {
  it("dải ngày cùng năm chỉ ghi ngày/tháng", () => {
    expect(formatDateRangeString("2026-11-23", "2026-11-29")).toBe("23/11 – 29/11");
    expect(formatDateRangeString("2026-10-28", "2026-11-26")).toBe("28/10 – 26/11");
  });

  it("dải ngày vắt năm ghi đủ năm hai đầu", () => {
    expect(formatDateRangeString("2026-12-28", "2027-01-03")).toBe("28/12/2026 – 03/01/2027");
  });

  it("dải ngày sai định dạng → —", () => {
    expect(formatDateRangeString("abc", "2026-11-29")).toBe(EMPTY_VALUE);
    expect(formatDateRangeString("2026-11-23", "")).toBe(EMPTY_VALUE);
  });

  it("nhãn tháng MM/yyyy", () => {
    expect(formatMonthString("2026-11-01")).toBe("11/2026");
    expect(formatMonthString("2027-01-31")).toBe("01/2027");
    expect(formatMonthString("11/2026")).toBe(EMPTY_VALUE);
  });
});

describe("formatWeekdayDateOf (ux-power, TC-170)", () => {
  it("ISO UTC → thứ + ngày theo giờ Việt Nam (đổi ngày lúc 00:00 giờ VN)", () => {
    expect(formatWeekdayDateOf("2026-12-12T11:00:00Z")).toBe("Thứ Bảy 12/12/2026");
    // 17:30Z = 00:30 ngày hôm sau (giờ VN)
    expect(formatWeekdayDateOf("2026-12-12T17:30:00Z")).toBe("Chủ nhật 13/12/2026");
    expect(formatWeekdayDateOf("không phải ngày")).toBe("—");
  });
});

// admin-analytics TC-1217 (BR-17, AC-04.3): tiền có dấu âm U+2212, BigInt, tháng, giờ đã bán, điểm %
describe("định dạng thống kê (TC-1217)", () => {
  const nbsp = "\u00a0";
  it("formatSignedVnd dùng dấu trừ U+2212 và BigInt", () => {
    expect(formatSignedVnd("-3800000")).toBe(`\u22123.800.000${nbsp}₫`);
    expect(formatSignedVnd("3800000")).toBe(`3.800.000${nbsp}₫`);
    expect(formatSignedVnd("0")).toBe(`0${nbsp}₫`);
    expect(formatSignedVnd("-120000000000000000001")).toBe(
      `\u2212120.000.000.000.000.000.001${nbsp}₫`.replace("001", "001"),
    );
    expect(formatSignedVnd("-3800000")).not.toContain("-");
  });
  it("formatMonthKey, formatSoldHours, formatPoints, formatSignedPercent", () => {
    expect(formatMonthKey("2026-12")).toBe("12/2026");
    expect(formatMonthKey("2026-13")).toBe(EMPTY_VALUE);
    expect(formatSoldHours(7290)).toBe("121,5 giờ");
    expect(formatSoldHours(Number.NaN)).toBe(EMPTY_VALUE);
    expect(formatPoints(-3)).toBe("\u22123 điểm %");
    expect(formatPoints(2)).toBe("2 điểm %");
    expect(formatSignedPercent(-119)).toBe("\u2212119%");
    expect(formatSignedPercent(42)).toBe("42%");
  });
});

describe("formatCompactNumber (nhãn trục)", () => {
  it("số nhỏ dùng dấu phẩy kiểu vi-VN, không dấu chấm kiểu Anh", () => {
    expect(formatCompactNumber(0.5)).toBe("0,5");
    expect(formatCompactNumber(0)).toBe("0");
    expect(formatCompactNumber(-12)).toBe("−12");
    expect(formatCompactNumber(1_500_000)).toBe("1,5 tr");
  });
});

describe("formatVndSpoken (ui-polish-2)", () => {
  it("số có dấu chấm ngăn nghìn + 'đồng', không ký hiệu ₫", () => {
    expect(formatVndSpoken("120000")).toBe("120.000 đồng");
    expect(formatVndSpoken(300000)).toBe("300.000 đồng");
    expect(formatVndSpoken("120000.00")).toBe("120.000 đồng");
  });
  it("số rất lớn đi qua BigInt; sai dạng → ký tự trống", () => {
    expect(formatVndSpoken("9007199254740993")).toBe("9.007.199.254.740.993 đồng");
    expect(formatVndSpoken("abc")).toBe(EMPTY_VALUE);
    expect(formatVndSpoken("")).toBe(EMPTY_VALUE);
  });
});

describe("formatRelativeTime (notification-center TC-1835)", () => {
  const now = new Date("2026-12-25T10:00:00Z");
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const SEC = 1000;
  const MIN = 60 * SEC;
  const HOUR = 60 * MIN;

  it("dưới 1 phút: Vừa xong", () => {
    expect(formatRelativeTime(ago(30 * SEC), now)).toBe("Vừa xong");
    expect(formatRelativeTime(ago(59 * SEC), now)).toBe("Vừa xong");
    expect(formatRelativeTime(ago(0), now)).toBe("Vừa xong");
  });
  it("từ 1 phút đến dưới 60 phút: n phút trước", () => {
    expect(formatRelativeTime(ago(MIN), now)).toBe("1 phút trước");
    expect(formatRelativeTime(ago(5 * MIN), now)).toBe("5 phút trước");
    expect(formatRelativeTime(ago(59 * MIN), now)).toBe("59 phút trước");
  });
  it("từ 60 phút đến dưới 24 giờ: n giờ trước", () => {
    expect(formatRelativeTime(ago(60 * MIN), now)).toBe("1 giờ trước");
    expect(formatRelativeTime(ago(3 * HOUR), now)).toBe("3 giờ trước");
    expect(formatRelativeTime(ago(23 * HOUR + 59 * MIN), now)).toBe("23 giờ trước");
  });
  it("từ 24 giờ: dd/MM/yyyy HH:mm theo giờ Việt Nam", () => {
    // 10:00Z ngày 25/12 = 17:00 giờ VN; lùi 24 giờ = 17:00 ngày 24/12
    expect(formatRelativeTime(ago(24 * HOUR), now)).toBe("24/12/2026 17:00");
    expect(formatRelativeTime(ago(72 * HOUR), now)).toBe("22/12/2026 17:00");
    // 17:00Z là 00:00 ngày hôm sau theo giờ Việt Nam
    expect(formatRelativeTime("2026-12-20T17:00:00Z", now)).toBe("21/12/2026 00:00");
  });
  it("nhận chuỗi ISO; thời điểm ở tương lai hoặc sai dạng không ném lỗi", () => {
    expect(formatRelativeTime("2026-12-25T09:55:00.000Z", now)).toBe("5 phút trước");
    expect(formatRelativeTime("2026-12-25T10:05:00Z", now)).toBe("Vừa xong");
    expect(formatRelativeTime("không phải ngày", now)).toBe(EMPTY_VALUE);
  });
});
