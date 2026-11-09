import { describe, expect, it } from "vitest";
import { endTimeOptions, startTimeOptions } from "./time-options";

// TC-139 (design 4): ô giờ chỉ có mốc 30 phút trong giờ mở cửa (+ giá trị hiện tại nếu ngoài giờ).
describe("lựa chọn giờ của dialog sửa ngày", () => {
  it("mốc 30 phút trong giờ mở cửa", () => {
    const start = startTimeOptions("06:00", "23:00");
    expect(start[0]).toBe("06:00");
    expect(start.at(-1)).toBe("22:30");
    expect(start).toHaveLength(34);
    const end = endTimeOptions("06:00", "23:00");
    expect(end[0]).toBe("06:30");
    expect(end.at(-1)).toBe("23:00");
  });

  it("cụm đóng 24:00 → giờ kết thúc có 24:00", () => {
    expect(endTimeOptions("05:30", "24:00").at(-1)).toBe("24:00");
    expect(startTimeOptions("05:30", "24:00").at(-1)).toBe("23:30");
  });

  it("giá trị hiện tại ngoài giờ mở cửa vẫn có trong danh sách, đúng thứ tự", () => {
    const start = startTimeOptions("07:00", "22:00", "06:00");
    expect(start[0]).toBe("06:00");
    expect(start[1]).toBe("07:00");
    expect(endTimeOptions("07:00", "22:00", "23:00").at(-1)).toBe("23:00");
    expect(startTimeOptions("07:00", "22:00", "08:00").filter((t) => t === "08:00")).toHaveLength(
      1,
    );
  });
});
