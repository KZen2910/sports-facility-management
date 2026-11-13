import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { describe, expect, it } from "vitest";
import type { Slot } from "@/lib/validation/pricing";
import {
  findGaps,
  formatTimeRange,
  gapWarning,
  previewGapRanges,
  previewGaps,
  suggestNewRow,
} from "./coverage";

// TC-113 (design 4, TL-2): findGaps của web ra cùng kết quả với findGaps của API trên bộ ca TC-044.

const s = (start: number, end: number): Slot => ({ start, end });
const H = (h: number) => h * 60;

type GapCase = [string, Slot[], number, number, Slot[]];

const CASES: GapCase[] = [
  ["rỗng", [], 360, 1380, [s(360, 1380)]],
  ["kín", [s(360, 1020), s(1020, 1380)], 360, 1380, []],
  ["hở đầu", [s(H(8), 1380)], 360, 1380, [s(360, H(8))]],
  ["hở giữa", [s(360, H(10)), s(H(12), 1380)], 360, 1380, [s(H(10), H(12))]],
  ["hở cuối", [s(360, 1020)], 360, 1380, [s(1020, 1380)]],
  ["kề nhau đúng mốc", [s(360, 600), s(600, 1380)], 360, 1380, []],
  ["vượt ngoài giờ mở cửa", [s(300, 420), s(1320, 1440)], 360, 1380, [s(420, 1320)]],
  ["khung chồng (dữ liệu cũ)", [s(360, 1020), s(960, 1200)], 360, 1380, [s(1200, 1380)]],
  ["khung lồng", [s(360, 1380), s(600, 700)], 360, 1380, []],
  ["đóng 24:00", [s(360, 1380)], 330, 1440, [s(330, 360), s(1380, 1440)]],
  ["chỉ ngoài giờ", [s(0, 300)], 360, 1380, [s(360, 1380)]],
  ["lộn thứ tự", [s(H(12), 1380), s(360, H(10))], 360, 1380, [s(H(10), H(12))]],
];

describe("findGaps (web)", () => {
  it.each(CASES)("%s", (_, rules, open, close, expected) => {
    expect(findGaps(rules, open, close)).toEqual(expected);
  });
});

const apiCalcPath = fileURLToPath(
  new URL("../../../../api/src/modules/pricing/pricing.calc.ts", import.meta.url),
);
const apiClientPath = fileURLToPath(
  new URL("../../../../api/src/generated/prisma/client.ts", import.meta.url),
);
const apiAvailable = apiParityReady([apiCalcPath, apiClientPath]);

describe.skipIf(!apiAvailable)("findGaps cùng kết quả với API (TL-2)", () => {
  it.each(CASES)("%s", async (_, rules, open, close) => {
    const api = (await import(/* @vite-ignore */ pathToFileURL(apiCalcPath).href)) as {
      findGaps: (rules: Slot[], open: number, close: number) => Slot[];
    };
    expect(findGaps(rules, open, close)).toEqual(api.findGaps(rules, open, close));
  });
});

describe("xem trước khoảng chưa có giá trong dialog (BR-09)", () => {
  it("liệt kê từng khoảng", () => {
    const rows = [
      { startTime: "06:00", endTime: "10:00" },
      { startTime: "12:00", endTime: "17:00" },
    ];
    const gaps = previewGaps(rows, "06:00", "23:00");
    expect(gaps).toEqual(["10:00 – 12:00", "17:00 – 23:00"]);
    expect(gapWarning(gaps)).toBe("Chưa có giá: 10:00 – 12:00, 17:00 – 23:00");
  });

  it("bỏ qua dòng giờ chưa hợp lệ, giữ 24:00", () => {
    const rows = [
      { startTime: "06:00", endTime: "05:00" },
      { startTime: "", endTime: "" },
      { startTime: "05:30", endTime: "22:00" },
    ];
    expect(previewGaps(rows, "05:30", "24:00")).toEqual(["22:00 – 24:00"]);
  });

  it("phủ kín → không cảnh báo", () => {
    expect(
      gapWarning(previewGaps([{ startTime: "06:00", endTime: "23:00" }], "06:00", "23:00")),
    ).toBeNull();
  });
});

describe('previewGapRanges (giá trị cho "Thêm khung")', () => {
  it("trả giờ bắt đầu / kết thúc, không cần cắt chuỗi", () => {
    const rows = [
      { startTime: "06:00", endTime: "10:00" },
      { startTime: "12:00", endTime: "17:00" },
    ];
    expect(previewGapRanges(rows, "06:00", "23:00")).toEqual([
      { startTime: "10:00", endTime: "12:00" },
      { startTime: "17:00", endTime: "23:00" },
    ]);
  });

  it("giữ 24:00 và mốc 30 phút", () => {
    expect(previewGapRanges([{ startTime: "06:00", endTime: "22:00" }], "05:30", "24:00")).toEqual([
      { startTime: "05:30", endTime: "06:00" },
      { startTime: "22:00", endTime: "24:00" },
    ]);
  });

  it("chưa có dòng → cả giờ mở cửa; phủ kín → rỗng", () => {
    expect(previewGapRanges([], "06:00", "23:00")).toEqual([
      { startTime: "06:00", endTime: "23:00" },
    ]);
    expect(previewGapRanges([{ startTime: "06:00", endTime: "23:00" }], "06:00", "23:00")).toEqual(
      [],
    );
  });
});

describe('suggestNewRow (nút "Thêm khung")', () => {
  it("chưa có dòng → cả giờ mở cửa", () => {
    expect(suggestNewRow([], "06:00", "23:00")).toEqual({ startTime: "06:00", endTime: "23:00" });
  });

  it("nối tiếp dòng cuối tới giờ đóng cửa", () => {
    expect(suggestNewRow([{ startTime: "06:00", endTime: "17:00" }], "06:00", "23:00")).toEqual({
      startTime: "17:00",
      endTime: "23:00",
    });
  });

  it("dòng cuối đã tới giờ đóng cửa → khoảng chưa có giá đầu tiên", () => {
    const rows = [
      { startTime: "06:00", endTime: "10:00" },
      { startTime: "12:00", endTime: "24:00" },
    ];
    expect(suggestNewRow(rows, "05:30", "24:00")).toEqual({ startTime: "05:30", endTime: "06:00" });
  });

  it("đã phủ kín → giữ giờ đóng cửa (người dùng tự chọn)", () => {
    expect(suggestNewRow([{ startTime: "06:00", endTime: "23:00" }], "06:00", "23:00")).toEqual({
      startTime: "23:00",
      endTime: "23:00",
    });
  });

  it("formatTimeRange", () => {
    expect(formatTimeRange({ startTime: "17:00", endTime: "24:00" })).toBe("17:00 – 24:00");
  });
});
