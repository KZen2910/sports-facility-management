import { describe, expect, it } from "vitest";
import { COURT_NOTES, courtNote, sortCourts } from "./court-note";

const court = (patch: Partial<Parameters<typeof courtNote>[0]> = {}) => ({
  isActive: true,
  bookable: true,
  venueActive: true,
  sport: { isActive: true },
  ...patch,
});

// Q-QA-06, AC-05.6, FE-9
describe("courtNote", () => {
  it("sân nhận đơn → không chú thích", () => {
    expect(courtNote(court())).toBeNull();
  });

  it("sân con đang ngừng → không chú thích (badge đã nói)", () => {
    expect(courtNote(court({ isActive: false, bookable: false }))).toBeNull();
  });

  it("môn đang ngừng", () => {
    expect(courtNote(court({ bookable: false, sport: { isActive: false } }))).toBe(
      COURT_NOTES.sportInactive,
    );
  });

  it("cụm đang ngừng", () => {
    expect(courtNote(court({ bookable: false, venueActive: false }))).toBe(
      COURT_NOTES.venueInactive,
    );
  });
});

describe("sortCourts (TC-218)", () => {
  it('"Sân 2" đứng trước "Sân 10", không phân biệt hoa thường', () => {
    const names = ["Sân 10", "sân 1", "Sân 2", "Sân cầu lông 2", "Sân cầu lông 1"];
    const sorted = sortCourts(names.map((name, id) => ({ id, name }))).map((c) => c.name);
    expect(sorted).toEqual(["sân 1", "Sân 2", "Sân 10", "Sân cầu lông 1", "Sân cầu lông 2"]);
  });
});
