import { describe, expect, it } from "vitest";
import {
  contentOf,
  dueDateOptions,
  formValuesOf,
  TIME_OPTIONS,
  updateBodyOf,
  vnDateTimeOf,
} from "./form-values";
import { task } from "./fixtures";

// tasks FE-7: giá trị form, ô hạn theo giờ VN bước 15 phút (TC-160, TC-175).

const NOW = Date.parse("2026-11-24T17:30:00.000Z"); // 00:30 VN 25/11

describe("form-values", () => {
  it("96 mốc giờ bước 15 phút", () => {
    expect(TIME_OPTIONS).toHaveLength(96);
    expect(TIME_OPTIONS.slice(0, 3)).toEqual(["00:00", "00:15", "00:30"]);
    expect(TIME_OPTIONS.at(-1)).toBe("23:45");
  });

  it("ISO → ngày + giờ VN", () => {
    expect(vnDateTimeOf("2026-11-24T10:00:00.000Z")).toEqual({ date: "2026-11-24", time: "17:00" });
    expect(vnDateTimeOf("2026-11-24T17:15:00.000Z")).toEqual({ date: "2026-11-25", time: "00:15" });
  });

  it("ngày hạn: hôm nay VN .. +90, nhãn dd/MM/yyyy; hạn cũ đã qua vẫn có", () => {
    const options = dueDateOptions(NOW);
    expect(options).toHaveLength(91);
    expect(options[0]).toEqual({ value: "2026-11-25", label: "25/11/2026" });
    expect(options.at(-1)?.value).toBe("2027-02-23");
    expect(dueDateOptions(NOW, "2026-11-20")[0].value).toBe("2026-11-20");
  });

  it("việc → form và nội dung", () => {
    const t = task({ dueAt: "2026-11-24T10:00:00.000Z", description: "A\nB" });
    expect(formValuesOf(t)).toEqual({
      title: "Thay lưới sân 2",
      description: "A\nB",
      attach: "court",
      venueId: "2",
      courtId: "4",
      bookingId: "",
      dueDate: "2026-11-24",
      dueTime: "17:00",
      assigneeId: "5",
    });
    expect(contentOf(t)).toEqual({
      title: "Thay lưới sân 2",
      description: "A\nB",
      courtId: 4,
      bookingId: null,
      dueAt: "2026-11-24T10:00:00.000Z",
      assigneeId: 5,
    });
    const booked = task({
      assignee: null,
      attachment: {
        type: "BOOKING",
        booking: { id: 1024, startAt: "x", endAt: "y", cancelled: false },
        court: { id: 4, name: "Sân 2", isActive: true },
        venue: { id: 2, name: "Sao Mai", isActive: true },
      },
    });
    expect(formValuesOf(booked)).toMatchObject({
      attach: "booking",
      bookingId: "1024",
      venueId: "",
    });
    expect(contentOf(booked)).toMatchObject({ bookingId: 1024, courtId: null, assigneeId: null });
  });
});

describe("updateBodyOf (M-3 mô tả bị ẩn)", () => {
  const content = (t: ReturnType<typeof task>, patch: Partial<ReturnType<typeof contentOf>>) => ({
    ...contentOf(t),
    ...patch,
  });

  it("mô tả thấy được: đổi mô tả → gửi; không đổi gì → null", () => {
    const t = task({ description: "Cũ" });
    expect(updateBodyOf(t, content(t, { description: "Mới" }))).toEqual({
      version: 3,
      description: "Mới",
    });
    expect(updateBodyOf(t, contentOf(t))).toBeNull();
  });

  it("mô tả bị ẩn: không bao giờ gửi description, kể cả khi form có chữ", () => {
    const t = task({ description: null, descriptionHidden: true });
    expect(updateBodyOf(t, content(t, { description: "ghi đè" }))).toBeNull();
    expect(updateBodyOf(t, content(t, { title: "Tiêu đề mới", description: null }))).toEqual({
      version: 3,
      title: "Tiêu đề mới",
    });
  });
});
