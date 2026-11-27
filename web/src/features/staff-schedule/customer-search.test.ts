import { describe, expect, it } from "vitest";
import { booking, court, schedule } from "./fixtures";
import { customerMatches, findCustomerBookings, foldText, queryDigits } from "./customer-search";

// design wave5 4.1: lọc khách thuần – bỏ dấu tiếng Việt, chữ số SĐT.

const an = { name: "Nguyễn Văn An", phone: "0901234567" };

describe("foldText", () => {
  it("bỏ dấu, đ → d, chữ thường, gộp khoảng trắng", () => {
    expect(foldText("  Nguyễn   Đức Ánh ")).toBe("nguyen duc anh");
    expect(foldText("ĐẶNG Thị Hương")).toBe("dang thi huong");
  });
});

describe("queryDigits", () => {
  it("bỏ khoảng trắng, dấu chấm, gạch, ngoặc", () => {
    expect(queryDigits("0901 234.567")).toBe("0901234567");
    expect(queryDigits("(090)-123")).toBe("090123");
  });
  it("có chữ → null", () => {
    expect(queryDigits("an 090")).toBeNull();
  });
});

describe("customerMatches", () => {
  it.each(["van an", "VĂN AN", "nguyen", "Nguyễn Văn", "an"])(
    "tên khớp %s (không dấu / hoa thường)",
    (q) => {
      expect(customerMatches(an, q)).toBe(true);
    },
  );

  it("tên không khớp", () => {
    expect(customerMatches(an, "binh")).toBe(false);
  });

  it.each(["0901", "234 567", "090.123.4567", "567"])("SĐT khớp %s", (q) => {
    expect(customerMatches(an, q)).toBe(true);
  });

  it("ít hơn 3 chữ số không tìm theo SĐT", () => {
    expect(customerMatches(an, "09")).toBe(false);
  });

  it("ô trống không khớp ai", () => {
    expect(customerMatches(an, "   ")).toBe(false);
  });

  it("SĐT null: chỉ khớp theo tên", () => {
    expect(customerMatches({ name: "An", phone: null }, "0901")).toBe(false);
    expect(customerMatches({ name: "An", phone: null }, "an")).toBe(true);
  });

  it("SĐT đã che: khớp đoạn số còn lại, không nối qua phần che", () => {
    const masked = { name: "Khách", phone: "090******67" };
    expect(customerMatches(masked, "090")).toBe(true);
    expect(customerMatches(masked, "09067")).toBe(false);
  });
});

describe("findCustomerBookings", () => {
  const second = booking({
    id: 102,
    startAt: "2026-11-19T09:00:00.000Z",
    startTime: "16:00",
    endTime: "17:30",
    customer: { name: "Nguyễn Văn An", phone: "0901234567", contactMasked: false },
  });
  const data = schedule({
    courts: [
      court({ id: 5, name: "Sân 2", bookings: [booking()] }),
      court({
        id: 6,
        name: "Sân 1",
        bookings: [
          second,
          booking({
            id: 103,
            customer: { name: "Lê Bình", phone: "0912345678", contactMasked: false },
          }),
        ],
      }),
    ],
  });

  it("ô trống → rỗng", () => {
    expect(findCustomerBookings(data, " ")).toEqual([]);
  });

  it("gom đơn của mọi sân, sắp theo giờ rồi tên sân", () => {
    const hits = findCustomerBookings(data, "van an");
    expect(hits.map((h) => h.booking.id)).toEqual([102, 101]);
    expect(hits.map((h) => h.courtName)).toEqual(["Sân 1", "Sân 2"]);
  });

  it("tìm theo SĐT", () => {
    expect(findCustomerBookings(data, "0912").map((h) => h.booking.id)).toEqual([103]);
  });

  it("không khớp → rỗng", () => {
    expect(findCustomerBookings(data, "zzz")).toEqual([]);
  });
});
