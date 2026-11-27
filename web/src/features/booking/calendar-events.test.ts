import { describe, expect, it } from "vitest";
import { bookingIcsEvent, recurringIcsEvents } from "./calendar-events";
import { buildIcs } from "./ics";
import { makeRecurringView } from "./test-fixtures";
import type { Booking } from "./types";

const BOOKING: Booking = {
  id: 123,
  courtId: 5,
  startAt: "2026-12-02T11:00:00.000Z",
  endAt: "2026-12-02T12:30:00.000Z",
  totalPrice: "450000",
  status: "CONFIRMED",
  court: { id: 5, name: "Sân 1", sport: { id: 2, name: "Pickleball" } },
  venue: { id: 1, slug: "sao-mai", name: "CLB Sao Mai", address: "12 Đường A, Quận 3" },
};

describe("bookingIcsEvent", () => {
  it("UID ổn định theo mã đơn, tên sân + địa chỉ cụm trong LOCATION", () => {
    const event = bookingIcsEvent(BOOKING);
    expect(event.uid).toBe("booking-000123@sports-facility.local");
    expect(event.location).toBe("Sân 1 – CLB Sao Mai, 12 Đường A, Quận 3");
    expect(event.summary).toBe("Đặt sân: Sân 1 – CLB Sao Mai");
    expect(event.description).toContain("#000123");
    expect(bookingIcsEvent(BOOKING).uid).toBe(event.uid);
  });

  it("file .ics có đúng giờ UTC của đơn (18:00 giờ VN = 11:00Z)", () => {
    const ics = buildIcs([bookingIcsEvent(BOOKING)], new Date("2026-11-28T00:00:00Z"));
    expect(ics).toContain("DTSTART:20261202T110000Z");
    expect(ics).toContain("DTEND:20261202T123000Z");
  });
});

describe("recurringIcsEvents", () => {
  it("mỗi buổi chưa huỷ một sự kiện, UID theo mã buổi, bỏ buổi đã huỷ", () => {
    const view = makeRecurringView(4);
    view.sessions[1] = { ...view.sessions[1], status: "CANCELLED" };
    const events = recurringIcsEvents(view);
    expect(events).toHaveLength(3);
    expect(new Set(events.map((e) => e.uid)).size).toBe(3);
    expect(events.map((e) => e.startAt)).toEqual(
      view.sessions.filter((s) => s.status !== "CANCELLED").map((s) => s.startAt),
    );
    expect(events[0].location).toContain("Sân 1");
    expect(events[0].description).toContain("Buổi 1/4");
  });
});
