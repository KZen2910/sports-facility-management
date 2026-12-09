import { describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { allText, loadWorkbook, sheetRows, unzipParts } from "../../../test/xlsx";
import { EXAMPLE_COURT_NAME, EXAMPLE_ROW_NOTE } from "./imports.messages";
import { type VenueState, buildPlan } from "./imports.plan";
import { type TemplateInput, buildTemplate, templateFileName } from "./imports.template";
import { readXlsx } from "./xlsxReader";

// excel-import TC-D01..D11 (unit): file mẫu, kể cả vòng ghi → đọc lại ra "không có thay đổi".

const rule = (id: number, courtId: number, dow: number, a: string, b: string, p: string) => ({
  id,
  courtId,
  dayOfWeek: dow,
  startTime: a,
  endTime: b,
  pricePerHour: new Prisma.Decimal(p),
});

const input = (over: Partial<TemplateInput> = {}): TemplateInput => ({
  venue: { name: "CLB Sao Mai", slug: "clb-sao-mai", openTime: "06:00", closeTime: "23:00" },
  courts: [
    { id: 10, name: "Sân 10", sportName: "Pickleball" },
    { id: 2, name: "Sân 2", sportName: "Cầu lông" },
    { id: 1, name: "Sân 1", sportName: "Pickleball" },
  ],
  activeSportNames: ["Pickleball", "Cầu lông"],
  rules: [
    rule(1, 1, 0, "06:00", "23:00", "250000"),
    rule(2, 1, 1, "17:00", "23:00", "300000"),
    rule(3, 1, 1, "06:00", "17:00", "200000"),
    rule(4, 2, 6, "06:00", "24:00".replace("24:00", "23:00"), "150000"),
    rule(5, 10, 2, "06:00", "23:00", "120000"),
  ],
  ...over,
});

const NOW = new Date("2026-12-05T03:00:00.000Z");

describe("excel-import TC-D: file mẫu", () => {
  it("TC-D01: 3 sheet đúng tên và thứ tự", async () => {
    const wb = await loadWorkbook(await buildTemplate(input(), NOW));
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Hướng dẫn", "Sân con", "Bảng giá"]);
  });

  it("TC-D02: sân sắp theo tên (số tự nhiên), khung sắp Thứ 2 → CN rồi theo giờ", async () => {
    const wb = await loadWorkbook(await buildTemplate(input(), NOW));
    const courts = sheetRows(wb, "Sân con");
    expect(courts.slice(1).map((r) => r[0])).toEqual(["Sân 1", "Sân 2", "Sân 10"]);
    const prices = sheetRows(wb, "Bảng giá").slice(1);
    expect(prices.map((r) => `${r[0]}|${r[1]}|${r[2]}`)).toEqual([
      "Sân 1|Thứ 2|06:00",
      "Sân 1|Thứ 2|17:00",
      "Sân 1|Chủ nhật|06:00",
      "Sân 2|Thứ 7|06:00",
      "Sân 10|Thứ 3|06:00",
    ]);
  });

  it("TC-D03: giờ là ô chữ, tiền là ô số định dạng ₫", async () => {
    const buf = await buildTemplate(input(), NOW);
    const parts = await unzipParts(buf);
    const prices = Object.entries(parts).find(([k]) => k === "xl/worksheets/sheet3.xml")?.[1] ?? "";
    expect(prices).toContain('t="inlineStr"');
    expect(prices).toMatch(/<v>250000<\/v>/);
    const styles = parts["xl/styles.xml"] ?? "";
    expect(styles).toContain("₫");
    expect(styles).toContain('numFmtId="49"');
  });

  it("TC-D04: danh sách chọn Môn / Thứ / Sân con", async () => {
    const parts = await unzipParts(await buildTemplate(input(), NOW));
    const courts = parts["xl/worksheets/sheet2.xml"] ?? "";
    const prices = parts["xl/worksheets/sheet3.xml"] ?? "";
    expect(courts).toContain("dataValidation");
    expect(courts).toContain("&apos;Hướng dẫn&apos;!$F$2:$F$3");
    expect(courts).toContain('sqref="B2:B51"');
    expect(courts.match(/<dataValidation /g)).toHaveLength(1);
    expect(prices).toContain("&apos;Sân con&apos;!$A$2:$A$51");
    expect(prices).toContain('sqref="A2:A2001"');
    expect(prices.match(/<dataValidation /g)).toHaveLength(2);
    expect(prices).toContain("Thứ 2,Thứ 3,Thứ 4,Thứ 5,Thứ 6,Thứ 7,Chủ nhật");
  });

  it("TC-D05: sheet Hướng dẫn có câu về xoá hết dòng = giữ nguyên, và danh sách môn đang hoạt động", async () => {
    const wb = await loadWorkbook(await buildTemplate(input(), NOW));
    const text = allText(wb);
    expect(text).toContain("giữ nguyên");
    expect(text).toContain("Xoá hết dòng của một sân con trong sheet Bảng giá");
    const guide = sheetRows(wb, "Hướng dẫn");
    expect(guide.map((r) => r[5]).filter(Boolean)).toEqual([
      "Môn đang hoạt động",
      "Pickleball",
      "Cầu lông",
    ]);
  });

  it("TC-D06: cụm chưa có sân → một dòng ví dụ ở mỗi sheet kèm ghi chú", async () => {
    const wb = await loadWorkbook(await buildTemplate(input({ courts: [], rules: [] }), NOW));
    const courts = sheetRows(wb, "Sân con");
    expect(courts).toHaveLength(2);
    expect(courts[1]?.[0]).toBe(EXAMPLE_COURT_NAME);
    expect(courts[1]?.[2]).toBe(EXAMPLE_ROW_NOTE);
    const prices = sheetRows(wb, "Bảng giá");
    expect(prices[1]?.[0]).toBe(EXAMPLE_COURT_NAME);
    expect(prices[1]?.[5]).toBe(EXAMPLE_ROW_NOTE);
  });

  it("TC-D07: cụm đã có sân → không có dòng ví dụ", async () => {
    const wb = await loadWorkbook(await buildTemplate(input(), NOW));
    expect(allText(wb)).not.toContain(EXAMPLE_COURT_NAME);
  });

  it("TC-D08: đọc lại file mẫu nguyên vẹn ra NO_CHANGES (cụm có sân, cụm 24/7)", async () => {
    const cases: [TemplateInput, VenueState][] = [];
    const base = input();
    cases.push([base, stateOf(base)]);
    const open24 = input({
      venue: { name: "A", slug: "a", openTime: "00:00", closeTime: "24:00" },
      rules: [rule(1, 1, 1, "00:00", "24:00", "100000")],
    });
    cases.push([open24, stateOf(open24)]);
    for (const [tpl, state] of cases) {
      const parsed = await readXlsx(await buildTemplate(tpl, NOW));
      const plan = buildPlan(parsed, state);
      expect(plan.errors).toEqual([]);
      expect(plan.hasChanges).toBe(false);
    }
  });

  it("TC-D09: cụm chưa có sân, giữ nguyên dòng ví dụ → lỗi 'Dòng ví dụ'", async () => {
    const tpl = input({ courts: [], rules: [] });
    const plan = buildPlan(await readXlsx(await buildTemplate(tpl, NOW)), stateOf(tpl));
    expect(plan.errors.map((e) => e.message)).toEqual([
      "Dòng ví dụ, vui lòng xoá trước khi nhập",
      "Dòng ví dụ, vui lòng xoá trước khi nhập",
    ]);
  });

  it("TC-D10: dữ liệu người dùng độc hại vẫn là ô chữ, không thành công thức", async () => {
    const evil = input({
      courts: [{ id: 1, name: '=HYPERLINK("http://x.y","a")', sportName: "+1+1" }],
      rules: [],
    });
    const parts = await unzipParts(await buildTemplate(evil, NOW));
    const all = Object.values(parts).join("\n");
    expect(all).not.toMatch(/<f[ >]/);
    expect(all).not.toContain("<hyperlink");
  });

  it("TC-D11: tên file chỉ [a-z0-9_.-]", () => {
    expect(templateFileName("clb-sao-mai")).toBe("mau-nhap_clb-sao-mai.xlsx");
    expect(templateFileName("../Đặt Sân/x y")).toMatch(/^mau-nhap_[a-z0-9-]*.xlsx$/);
    expect(templateFileName("")).toBe("mau-nhap.xlsx");
  });
});

function stateOf(tpl: TemplateInput): VenueState {
  return {
    venue: { id: 1, ...tpl.venue, isActive: true },
    courts: tpl.courts.map((c) => ({
      id: c.id,
      name: c.name,
      sportId: tpl.activeSportNames.indexOf(c.sportName) + 1,
      isActive: true,
    })),
    sports: tpl.activeSportNames.map((name, i) => ({ id: i + 1, name, isActive: true })),
    rules: [...tpl.rules],
    upcomingBookings: new Map(),
  };
}
