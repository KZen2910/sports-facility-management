import { describe, expect, it } from "vitest";
import { peakSlotStarts, priceGroupLabel } from "./price-groups";

// TC-115 (Q-QA-05)

describe("priceGroupLabel", () => {
  it.each([
    [[1, 2, 3, 4, 5], "Thứ 2 – Thứ 6"],
    [[6, 0], "Thứ 7, Chủ nhật"],
    [[1, 3, 5], "Thứ 2, Thứ 4, Thứ 6"],
    [[1, 2, 3, 5], "Thứ 2 – Thứ 4, Thứ 6"],
    [[1, 2, 3, 4, 5, 6, 0], "Cả tuần"],
    [[3], "Thứ 4"],
    [[1, 2, 5, 6], "Thứ 2, Thứ 3, Thứ 6, Thứ 7"],
    [[0, 1], "Thứ 2, Chủ nhật"],
    [[4, 5, 6, 0], "Thứ 5 – Chủ nhật"],
  ])("%j → %s", (days, label) => {
    expect(priceGroupLabel(days)).toBe(label);
  });

  it("thứ tự đầu vào không ảnh hưởng, bỏ giá trị lạ", () => {
    expect(priceGroupLabel([5, 4, 3, 2, 1, 9])).toBe("Thứ 2 – Thứ 6");
  });
});

// TC-529..531 (Q6): khung cao điểm của nhãn "Cao điểm" mùa Noel; tiền so bằng BigInt, không Number
describe("peakSlotStarts", () => {
  const slot = (startTime: string, pricePerHour: string) => ({ startTime, pricePerHour });

  it("TC-529 nhóm 1 khung hoặc mọi khung cùng giá → rỗng", () => {
    expect(peakSlotStarts([slot("17:00", "200000")]).size).toBe(0);
    expect(peakSlotStarts([]).size).toBe(0);
    expect(peakSlotStarts([slot("06:00", "150000"), slot("17:00", "150000")]).size).toBe(0);
  });

  it("TC-530 đánh dấu đúng khung cao nhất; nhiều khung cùng cao nhất → đánh dấu cả; nhóm độc lập", () => {
    expect([
      ...peakSlotStarts([
        slot("06:00", "120000"),
        slot("17:00", "200000"),
        slot("22:00", "150000"),
      ]),
    ]).toEqual(["17:00"]);
    expect(
      [
        ...peakSlotStarts([
          slot("06:00", "100000"),
          slot("17:00", "200000"),
          slot("19:00", "200000"),
        ]),
      ].sort(),
    ).toEqual(["17:00", "19:00"]);
    // Hai nhóm ngày (thường / cuối tuần) tính riêng: khung 200000 của nhóm thường không ảnh hưởng nhóm cuối tuần
    const weekday = [slot("06:00", "100000"), slot("17:00", "200000")];
    const weekend = [slot("06:00", "150000"), slot("17:00", "180000")];
    expect([...peakSlotStarts(weekday)]).toEqual(["17:00"]);
    expect([...peakSlotStarts(weekend)]).toEqual(["17:00"]);
    expect([...peakSlotStarts([slot("06:00", "200000"), slot("17:00", "100000")])]).toEqual([
      "06:00",
    ]);
  });

  it("TC-531 giá lớn so bằng BigInt; không so chuỗi theo chữ cái", () => {
    expect([
      ...peakSlotStarts([slot("a", "9007199254740992"), slot("b", "9007199254740993")]),
    ]).toEqual(["b"]);
    expect([...peakSlotStarts([slot("a", "99000"), slot("b", "120000")])]).toEqual(["b"]);
    // Số thập phân kiểu Decimal của API ("120000.00") vẫn so đúng
    expect([...peakSlotStarts([slot("a", "99000.00"), slot("b", "120000.00")])]).toEqual(["b"]);
  });

  it("giá sai dạng bị bỏ qua, không ném lỗi", () => {
    expect([...peakSlotStarts([slot("a", "abc"), slot("b", "100"), slot("c", "200")])]).toEqual([
      "c",
    ]);
    expect(peakSlotStarts([slot("a", "abc"), slot("b", "200")]).size).toBe(0);
  });
});
