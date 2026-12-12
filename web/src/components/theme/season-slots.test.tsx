import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Logo } from "@/components/brand/logo";

const src = (path: string) => readFileSync(join(__dirname, "..", "..", path), "utf8");

describe("móc chủ đề theo mùa (TC-363, TC-473)", () => {
  it("Logo có khung data-season-slot=logo, không thêm nút / link", () => {
    const html = renderToStaticMarkup(<Logo />);
    expect(html).toContain('data-season-slot="logo"');
    expect(html).not.toMatch(/<(a|button)\b/);
  });

  it.each([
    ["components/layout/site-header.tsx", "nav"],
    ["components/layout/site-footer.tsx", "footer"],
    ["features/browse/components/search-form.tsx", "search"],
    ["app/page.tsx", "hero"],
    ["features/browse/components/venue-filters.tsx", "filters"],
    ["features/browse/components/venue-results.tsx", "venues-empty"],
    ["features/browse/components/venue-results.tsx", "venue-grid"],
    ["features/browse/components/featured-venues.tsx", "venue-grid"],
    ["features/browse/components/venue-photos.tsx", "venue-hero-cover"],
    ["features/booking/components/price-summary.tsx", "cost"],
    ["features/my-bookings/components/booking-card.tsx", "ticket-body"],
    ["features/my-bookings/components/booking-card.tsx", "ticket-stamp"],
    ["features/browse/components/court-grid.tsx", "gift-grid"],
    ["features/browse/components/court-table.tsx", "gift-grid"],
    ["features/booking/components/start-time-picker.tsx", "gift-grid"],
    ["features/booking/components/booking-success.tsx", "success-card"],
    ["features/booking/components/recurring-success.tsx", "success-card"],
    ["components/layout/admin/admin-shell.tsx", "sidebar"],
  ])("%s có móc %s", (file, slot) => {
    expect(src(file)).toContain(`data-season-slot="${slot}"`);
  });

  it.each([
    "features/account/components/profile-page.tsx",
    "features/staff-schedule/components/staff-schedule-page.tsx",
    "features/check-in/components/scan-page.tsx",
    "features/tasks/components/my-tasks-page.tsx",
    "features/my-bookings/components/my-bookings-heading.tsx",
  ])("TC-566 %s đánh dấu tiêu đề trang bằng season", (file) => {
    expect(src(file)).toMatch(/<PageHeader[\s\S]*?\bseason\b/);
  });

  it("TC-566 dashboard admin có page-head; empty gift ở việc của tôi và hộp thư", () => {
    expect(src("features/admin-dashboard/components/dashboard-header.tsx")).toContain(
      'data-season-slot="page-head"',
    );
    expect(src("features/live-chat/components/inbox-shell.tsx")).toContain(
      'data-season-slot="page-head"',
    );
    expect(src("features/tasks/components/my-tasks-page.tsx")).toContain('season="gift"');
    expect(src("features/live-chat/components/inbox-list.tsx")).toContain('season="gift"');
    expect(src("features/my-bookings/components/my-bookings-page.tsx")).toContain(
      'season="otter-gift"',
    );
  });

  it("pill Hero: aria-hidden, data-season-part=noel, đúng chữ, không có năm", () => {
    const page = src("app/page.tsx");
    const pill = /<span[^>]*data-season-part="noel"[^>]*>([\s\S]*?)<\/span>/.exec(page);
    expect(pill).not.toBeNull();
    expect(pill![0]).toContain('aria-hidden="true"');
    expect(pill![1].trim()).toBe("Mùa Giáng Sinh");
    expect(pill![1]).not.toMatch(/20\d\d/);
  });
});
