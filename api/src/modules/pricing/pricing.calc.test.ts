import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { minutesToHhmm, overlaps } from "../../utils/time";
import {
  calcPriceDetail,
  calcPriceFromRules,
  findAllOverlaps,
  findGaps,
  findOverlap,
  formatRange,
  hoursText,
  isWithinHours,
  priceBreakdown,
  type PricedSlot,
  toSlot,
  withinHoursMessage,
} from "./pricing.calc";

// Hàm thuần của bảng giá (design 2.2): TC-044, TC-045, TC-070..TC-078.

const h = (hhmm: string) => {
  const [hh, mm] = hhmm.split(":").map(Number);
  return (hh ?? 0) * 60 + (mm ?? 0);
};
const rule = (start: string, end: string, price: number): PricedSlot => ({
  start: h(start),
  end: h(end),
  pricePerHour: new Prisma.Decimal(price),
});
const slot = (start: string, end: string) => ({ start: h(start), end: h(end) });
const price = (rules: PricedSlot[], start: string, end: string) =>
  calcPriceFromRules(rules, h(start), h(end))?.toString() ?? null;

// Khung chuẩn R = [06–17 @200k, 17–23 @300k]
const R = [rule("06:00", "17:00", 200_000), rule("17:00", "23:00", 300_000)];

describe("toSlot, minutesToHhmm, formatRange", () => {
  it("đổi HH:mm sang phút, 24:00 → 1440, giữ trường khác", () => {
    expect(toSlot({ startTime: "06:30", endTime: "24:00", id: 7 })).toEqual({
      startTime: "06:30",
      endTime: "24:00",
      id: 7,
      start: 390,
      end: 1440,
    });
  });

  it("phút → HH:mm, 1440 → 24:00", () => {
    expect(minutesToHhmm(0)).toBe("00:00");
    expect(minutesToHhmm(1050)).toBe("17:30");
    expect(minutesToHhmm(1440)).toBe("24:00");
  });

  it("formatRange dùng gạch ngang có khoảng trắng", () => {
    expect(formatRange(360, 1020)).toBe("06:00 – 17:00");
  });
});

describe("calcPriceFromRules (BR-07)", () => {
  it("TC-070: đơn nằm gọn trong 1 khung", () => {
    const total = calcPriceFromRules(R, h("18:00"), h("20:00"));
    expect(total).toBeInstanceOf(Prisma.Decimal);
    expect(total?.toString()).toBe("600000");
  });

  it("TC-071: đơn qua 2 khung và qua 3 khung", () => {
    expect(price(R, "16:00", "18:00")).toBe("500000");
    const three = [
      rule("06:00", "17:00", 200_000),
      rule("17:00", "18:00", 250_000),
      rule("18:00", "23:00", 300_000),
    ];
    expect(price(three, "16:00", "19:00")).toBe("750000");
  });

  it("TC-072: 90 phút 16:30–18:00 → 400.000", () => {
    expect(price(R, "16:30", "18:00")).toBe("400000");
  });

  it("TC-073: kết thúc 24:00 (1440)", () => {
    expect(calcPriceFromRules([rule("21:00", "24:00", 250_000)], 1320, 1440)?.toString()).toBe(
      "500000",
    );
  });

  it("TC-074: chạm khoảng trống → null (không tính một phần)", () => {
    expect(price([rule("06:00", "17:00", 200_000)], "16:00", "18:00")).toBeNull();
    expect(
      price([rule("06:00", "10:00", 200_000), rule("12:00", "23:00", 200_000)], "09:00", "13:00"),
    ).toBeNull();
    expect(price(R, "05:30", "06:30")).toBeNull();
    expect(price([], "18:00", "19:00")).toBeNull();
  });

  it("TC-075: đơn qua nửa đêm (end > 1440) → null", () => {
    expect(calcPriceFromRules([rule("06:00", "24:00", 200_000)], 1380, 1500)).toBeNull();
  });

  it("TC-076: làm tròn một lần ở tổng, nửa lên", () => {
    expect(price([rule("06:00", "23:00", 125_000)], "10:00", "10:30")).toBe("62500");
    expect(
      price([rule("06:00", "12:00", 10_001), rule("12:00", "23:00", 10_001)], "11:30", "12:30"),
    ).toBe("10001");
    expect(price([rule("06:00", "23:00", 10_001)], "10:00", "10:30")).toBe("5001");
  });

  it("TC-077: dữ liệu cũ chồng nhau không bị tính hai lần", () => {
    expect(
      price([rule("06:00", "17:00", 200_000), rule("16:00", "20:00", 300_000)], "16:00", "18:00"),
    ).toBe("500000");
    expect(
      price([rule("06:00", "17:00", 200_000), rule("06:00", "17:00", 200_000)], "10:00", "11:00"),
    ).toBe("200000");
  });

  it("TC-078: đầu vào chưa sắp, số lớn chính xác", () => {
    expect(price([R[1]!, R[0]!], "16:00", "18:00")).toBe("500000");
    expect(price([rule("00:00", "24:00", 10_000_000)], "10:00", "14:00")).toBe("40000000");
  });

  it("khung kề nhau đúng mốc không coi là hở; đơn rỗng → null", () => {
    expect(price(R, "16:30", "17:30")).toBe("250000");
    expect(calcPriceFromRules(R, 600, 600)).toBeNull();
  });

  it("không đổi mảng đầu vào", () => {
    const input = [R[1]!, R[0]!];
    calcPriceFromRules(input, h("16:00"), h("18:00"));
    expect(input[0]).toBe(R[1]);
  });
});

describe("priceBreakdown (booking TC-103, design booking 2.2)", () => {
  const detail = (rules: PricedSlot[], start: string, end: string) =>
    priceBreakdown(rules, h(start), h(end))?.map((x) => ({
      start: x.start,
      end: x.end,
      pricePerHour: x.pricePerHour.toString(),
      amount: x.amount.toString(),
    })) ?? null;

  // Ca của pricing TC-080..086 (h(25:00) = 1500: đơn qua nửa đêm)
  const cases: Array<[string, PricedSlot[], string, string]> = [
    ["16–18 qua mốc 17:00", R, "16:00", "18:00"],
    ["16:30–18:00", R, "16:30", "18:00"],
    ["18–20 một khung", R, "18:00", "20:00"],
    ["22–24", [rule("21:00", "24:00", 250_000)], "22:00", "24:00"],
    ["CN 00:30–01:30", [rule("00:00", "24:00", 100_000)], "00:30", "01:30"],
    [
      "3 khung",
      [
        rule("06:00", "12:00", 150_000),
        ...R.map((x) => ({ ...x, start: Math.max(x.start, h("12:00")) })),
      ],
      "11:00",
      "18:00",
    ],
    ["khung truyền lộn thứ tự", [R[1]!, R[0]!], "16:00", "18:00"],
    [
      "2 khung cùng giá liền nhau",
      [rule("06:00", "12:00", 200_000), rule("12:00", "23:00", 200_000)],
      "11:00",
      "13:00",
    ],
  ];

  it.each(cases)(
    "%s: Σ amount === calcPriceFromRules, mỗi dòng là số nguyên",
    (_n, rules, s, e) => {
      const items = priceBreakdown(rules, h(s), h(e));
      const total = calcPriceFromRules(rules, h(s), h(e));
      expect(items).not.toBeNull();
      expect(total).not.toBeNull();
      const sum = items!.reduce((acc, x) => acc.add(x.amount), new Prisma.Decimal(0));
      expect(sum.equals(total!)).toBe(true);
      for (const x of items!) {
        expect(x.amount).toBeInstanceOf(Prisma.Decimal);
        expect(x.pricePerHour).toBeInstanceOf(Prisma.Decimal);
        expect(x.amount.isInteger()).toBe(true);
      }
    },
  );

  it("16:00–18:00 → 2 dòng theo khung, sắp theo giờ", () => {
    expect(detail([R[1]!, R[0]!], "16:00", "18:00")).toEqual([
      { start: "16:00", end: "17:00", pricePerHour: "200000", amount: "200000" },
      { start: "17:00", end: "18:00", pricePerHour: "300000", amount: "300000" },
    ]);
  });

  it("16:30–18:00 → 100.000 + 300.000; 18:00–19:30 một dòng 450.000", () => {
    expect(detail(R, "16:30", "18:00")).toEqual([
      { start: "16:30", end: "17:00", pricePerHour: "200000", amount: "100000" },
      { start: "17:00", end: "18:00", pricePerHour: "300000", amount: "300000" },
    ]);
    expect(detail(R, "18:00", "19:30")).toEqual([
      { start: "18:00", end: "19:30", pricePerHour: "300000", amount: "450000" },
    ]);
  });

  it('kết thúc nửa đêm → end "24:00"; 2 khung cùng giá vẫn 2 dòng', () => {
    expect(detail([rule("21:00", "24:00", 250_000)], "22:00", "24:00")).toEqual([
      { start: "22:00", end: "24:00", pricePerHour: "250000", amount: "500000" },
    ]);
    expect(
      detail([rule("06:00", "12:00", 200_000), rule("12:00", "23:00", 200_000)], "11:00", "13:00"),
    ).toHaveLength(2);
  });

  it("thiếu giá, qua nửa đêm, đơn rỗng → null (như calcPriceFromRules)", () => {
    expect(detail([rule("06:00", "17:00", 200_000)], "16:00", "18:00")).toBeNull();
    expect(
      priceBreakdown([rule("00:00", "24:00", 100_000)], h("23:00"), h("23:00") + 120),
    ).toBeNull();
    expect(priceBreakdown(R, 600, 600)).toBeNull();
  });
});

describe("calcPriceDetail: một vòng quét cho tổng và chi tiết (review gợi ý 9)", () => {
  const sum = (xs: Prisma.Decimal[]) => xs.reduce((a, x) => a.add(x), new Prisma.Decimal(0));

  it("dữ liệu chuẩn: tổng = Σ amount, khớp calcPriceFromRules / priceBreakdown", () => {
    const d = calcPriceDetail(R, h("16:30"), h("18:00"));
    expect(d?.totalPrice.toString()).toBe("400000");
    expect(d?.breakdown.map((x) => x.amount.toString())).toEqual(["100000", "300000"]);
    expect(sum(d!.breakdown.map((x) => x.amount)).equals(d!.totalPrice)).toBe(true);
    expect(d?.totalPrice.equals(calcPriceFromRules(R, h("16:30"), h("18:00"))!)).toBe(true);
    expect(d?.breakdown).toEqual(priceBreakdown(R, h("16:30"), h("18:00")));
  });

  it("giá lẻ (dữ liệu cũ): tổng làm tròn MỘT lần, mọi amount nguyên, Σ amount = tổng", () => {
    // 2 khung 30 phút giá 100.001/giờ: mỗi khung 50.000,5 → tổng 100.001 (không phải 100.002)
    const rules = [rule("18:00", "18:30", 100_001), rule("18:30", "19:00", 100_001)];
    const d = calcPriceDetail(rules, h("18:00"), h("19:00"));
    expect(d?.totalPrice.toString()).toBe("100001");
    const amounts = d!.breakdown.map((x) => x.amount);
    for (const a of amounts) expect(a.isInteger()).toBe(true);
    expect(amounts.map(String)).toEqual(["50001", "50000"]);
    expect(sum(amounts).equals(d!.totalPrice)).toBe(true);
  });

  it("giá lẻ, 3 khung, phút không chia hết: vẫn nguyên và cộng đúng", () => {
    const rules = [
      rule("06:00", "06:20", 100_003),
      rule("06:20", "06:40", 100_003),
      rule("06:40", "07:00", 100_003),
    ];
    const d = calcPriceDetail(rules, h("06:00"), h("07:00"));
    expect(d?.totalPrice.toString()).toBe("100003");
    for (const x of d!.breakdown) expect(x.amount.isInteger()).toBe(true);
    expect(sum(d!.breakdown.map((x) => x.amount)).equals(d!.totalPrice)).toBe(true);
  });

  it("thiếu giá → null", () => {
    expect(calcPriceDetail([rule("06:00", "17:00", 200_000)], h("16:00"), h("18:00"))).toBeNull();
  });
});

describe("findGaps (TC-044, BR-09)", () => {
  const open = 360; // 06:00
  const close = 1380; // 23:00

  it("không có khung → cả giờ mở cửa", () => {
    expect(findGaps([], open, close)).toEqual([slot("06:00", "23:00")]);
  });

  it("phủ kín → rỗng; kề đúng mốc không tạo khoảng [x, x)", () => {
    expect(findGaps([slot("06:00", "17:00"), slot("17:00", "23:00")], open, close)).toEqual([]);
  });

  it("hở đầu, giữa, cuối", () => {
    expect(findGaps([slot("08:00", "23:00")], open, close)).toEqual([slot("06:00", "08:00")]);
    expect(findGaps([slot("06:00", "10:00"), slot("12:00", "23:00")], open, close)).toEqual([
      slot("10:00", "12:00"),
    ]);
    expect(findGaps([slot("06:00", "17:00")], open, close)).toEqual([slot("17:00", "23:00")]);
    expect(findGaps([slot("10:00", "12:00"), slot("08:00", "09:00")], open, close)).toEqual([
      slot("06:00", "08:00"),
      slot("09:00", "10:00"),
      slot("12:00", "23:00"),
    ]);
  });

  it("khung vượt ngoài giờ mở cửa chỉ tính phần bên trong", () => {
    expect(findGaps([slot("05:00", "07:00"), slot("21:00", "24:00")], open, close)).toEqual([
      slot("07:00", "21:00"),
    ]);
    expect(findGaps([slot("00:00", "05:00")], open, close)).toEqual([slot("06:00", "23:00")]);
    expect(findGaps([slot("23:00", "24:00")], open, close)).toEqual([slot("06:00", "23:00")]);
  });

  it("dữ liệu cũ chồng nhau không làm sai kết quả", () => {
    expect(
      findGaps(
        [slot("06:00", "17:00"), slot("08:00", "10:00"), slot("16:00", "20:00")],
        open,
        close,
      ),
    ).toEqual([slot("20:00", "23:00")]);
  });

  it("đóng cửa 24:00 (1440)", () => {
    expect(findGaps([slot("06:00", "23:00")], h("05:30"), 1440)).toEqual([
      slot("05:30", "06:00"),
      { start: 1380, end: 1440 },
    ]);
  });
});

describe("isWithinHours (TC-045)", () => {
  it("chạm hai mép vẫn trong giờ", () => {
    expect(isWithinHours({ start: 360, end: 1380 }, 360, 1380)).toBe(true);
  });

  it("ra ngoài một mép → false", () => {
    expect(isWithinHours({ start: 330, end: 1380 }, 360, 1380)).toBe(false);
    expect(isWithinHours({ start: 360, end: 1410 }, 360, 1380)).toBe(false);
  });
});

describe("findOverlap (TC-045, BR-04)", () => {
  it("kề nhau → null; mảng rỗng → null", () => {
    expect(findOverlap([slot("06:00", "17:00"), slot("17:00", "23:00")])).toBeNull();
    expect(findOverlap([])).toBeNull();
  });

  it("chồng → index là khung bắt đầu sau, theo chỉ số mảng gốc", () => {
    expect(findOverlap([slot("06:00", "17:00"), slot("16:00", "20:00")])).toEqual({
      index: 1,
      otherIndex: 0,
    });
    expect(findOverlap([slot("16:00", "20:00"), slot("06:00", "17:00")])).toEqual({
      index: 0,
      otherIndex: 1,
    });
  });

  it("khung lồng và khung y hệt", () => {
    expect(findOverlap([slot("06:00", "17:00"), slot("08:00", "10:00")])).toEqual({
      index: 1,
      otherIndex: 0,
    });
    expect(findOverlap([slot("06:00", "17:00"), slot("06:00", "17:00")])).toEqual({
      index: 1,
      otherIndex: 0,
    });
  });

  it("3 khung, chỉ khung 2–3 chồng → đúng cặp đó", () => {
    expect(
      findOverlap([slot("06:00", "10:00"), slot("10:00", "15:00"), slot("14:00", "18:00")]),
    ).toEqual({ index: 2, otherIndex: 1 });
  });

  it("khung dài phía trước chồng với khung sau một khung ngắn", () => {
    // 06–20 chứa 08–09 và 10–11: cặp đầu tiên theo giờ bắt đầu là (08–09, 06–20)
    expect(
      findOverlap([slot("10:00", "11:00"), slot("06:00", "20:00"), slot("08:00", "09:00")]),
    ).toEqual({ index: 2, otherIndex: 1 });
  });
});

// excel-import TC-N02: findAllOverlaps (mọi cặp chồng nhau) và câu giờ mở cửa dùng chung
describe("excel-import TC-N02: findAllOverlaps", () => {
  const brute = (rules: { start: number; end: number }[]): [number, number][] => {
    const out: [number, number][] = [];
    for (let i = 0; i < rules.length; i++) {
      for (let j = i + 1; j < rules.length; j++) {
        const a = rules[i];
        const b = rules[j];
        if (a && b && overlaps(a.start, a.end, b.start, b.end)) out.push([i, j]);
      }
    }
    return out;
  };

  it("kề nhau không tính; hai khung giống hệt là chồng; khung dài chứa khung ngắn", () => {
    expect(findAllOverlaps([])).toEqual([]);
    expect(
      findAllOverlaps([
        { start: 360, end: 1020 },
        { start: 1020, end: 1380 },
      ]),
    ).toEqual([]);
    expect(
      findAllOverlaps([
        { start: 360, end: 600 },
        { start: 360, end: 600 },
      ]),
    ).toEqual([[0, 1]]);
    expect(
      findAllOverlaps([
        { start: 360, end: 1380 },
        { start: 600, end: 660 },
      ]),
    ).toEqual([[0, 1]]);
  });

  it("3 khung chồng đôi một → đủ 3 cặp, không dừng ở cặp đầu", () => {
    expect(
      findAllOverlaps([
        { start: 360, end: 720 },
        { start: 600, end: 900 },
        { start: 660, end: 780 },
      ]),
    ).toEqual([
      [0, 1],
      [0, 2],
      [1, 2],
    ]);
  });

  it("200 mảng ngẫu nhiên (seed cố định) cho đúng tập cặp của phép vét cạn", () => {
    let seed = 20261208;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let round = 0; round < 200; round++) {
      const n = next() % 12;
      const rules = Array.from({ length: n }, () => {
        const start = (next() % 47) * 30;
        const end = Math.min(1440, start + (1 + (next() % 8)) * 30);
        return { start, end };
      });
      expect(findAllOverlaps(rules)).toEqual(brute(rules));
    }
  });

  it("withinHoursMessage / hoursText giữ nguyên câu cũ", () => {
    expect(hoursText("06:00", "23:00")).toBe("06:00 – 23:00");
    expect(withinHoursMessage("06:00", "23:00")).toBe(
      "Khung giờ phải nằm trong giờ mở cửa 06:00 – 23:00",
    );
  });
});
