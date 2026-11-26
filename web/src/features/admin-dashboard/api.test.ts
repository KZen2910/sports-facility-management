import { describe, expect, it } from "vitest";
import { dashboardKeys, occupancyKeyVenueId } from "./api";

// Gợi ý review 5: placeholderData của khối lấp đầy so venueId lấy từ key, không viết cứng chỉ số.
describe("occupancyKeyVenueId", () => {
  it("đọc đúng venueId từ key lấp đầy", () => {
    expect(occupancyKeyVenueId(dashboardKeys.occupancy(5, 30))).toBe(5);
    expect(occupancyKeyVenueId(dashboardKeys.occupancy(null, 7))).toBeNull();
  });
});
