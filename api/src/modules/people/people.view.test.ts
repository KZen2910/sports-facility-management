import { describe, expect, it } from "vitest";
import { NOT_DEMO } from "../../lib/demoViewer";
import { contactOf, toCustomerDetailStats, toStaffItem } from "./people.view";

// people TC-087 (unit), Q-QA-01: hàm thuần che liên hệ và số liệu chi tiết
const demo = { isDemo: true, seedUserIds: new Set([2]) };

describe("contactOf", () => {
  it("người xem demo: che người thật, giữ seed; null giữ null; không demo → đủ", () => {
    expect(contactOf({ id: 1, email: "nguyen.an@gmail.com", phone: "0901234512" }, demo)).toEqual({
      email: "n***@gmail.com",
      phone: "09******12",
      contactMasked: true,
    });
    expect(contactOf({ id: 1, email: "a@b.cd", phone: null }, demo).phone).toBeNull();
    expect(contactOf({ id: 2, email: "seed@demo.local", phone: "0900000000" }, demo)).toEqual({
      email: "seed@demo.local",
      phone: "0900000000",
      contactMasked: false,
    });
    expect(contactOf({ id: 1, email: "a@b.cd", phone: "0901" }, NOT_DEMO).contactMasked).toBe(
      false,
    );
  });
});

describe("toStaffItem", () => {
  it("không có passwordHash / tokenVersion / role, venues giữ thứ tự", () => {
    const item = toStaffItem({
      id: 1,
      name: "A",
      email: "a@b.cd",
      phone: null,
      isActive: true,
      createdAt: new Date("2026-11-24T00:00:00.000Z"),
      staffVenues: [
        { venue: { id: 2, name: "A", isActive: true } },
        { venue: { id: 1, name: "B", isActive: false } },
      ],
    });
    expect(Object.keys(item).sort()).toEqual([
      "contactMasked",
      "createdAt",
      "email",
      "id",
      "isActive",
      "name",
      "phone",
      "venues",
    ]);
    expect(item.venues.map((v) => v.id)).toEqual([2, 1]);
  });
});

describe("toCustomerDetailStats", () => {
  it("pastCount = booked − upcoming (Q-QA-01), lastPlayedAt ISO", () => {
    expect(
      toCustomerDetailStats(
        { booked: 10, upcoming: 6, cancelled: 5, lastPlayed: new Date("2026-11-20T11:00:00Z") },
        1,
      ),
    ).toEqual({
      bookedCount: 10,
      upcomingCount: 6,
      pastCount: 4,
      cancelledCount: 5,
      activeSeriesCount: 1,
      lastPlayedAt: "2026-11-20T11:00:00.000Z",
    });
  });
});
