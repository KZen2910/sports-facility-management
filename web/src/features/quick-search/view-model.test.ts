import { describe, expect, it } from "vitest";
import { catalogFor } from "./catalog";
import { booking, emptyData, person, venue } from "./fixtures";
import type { RecentItem } from "./recent";
import { SEE_ALL_LABEL, buildGroups, countResults } from "./view-model";

// ux-power TC-169, TC-176: thứ tự nhóm, "Xem tất cả", ẩn nhóm null của Nhân viên.

const pages = catalogFor("ADMIN", "page").slice(0, 2);
const actions = catalogFor("ADMIN", "action").slice(0, 1);

describe("buildGroups", () => {
  it("thứ tự Đơn → Khách hàng → Nhân viên → Cụm sân → Trang → Hành động", () => {
    const data = emptyData({
      bookings: { items: [booking()], hasMore: false },
      customers: { items: [person()], hasMore: false },
      staff: { items: [person({ id: 9 })], hasMore: false },
      venues: { items: [venue()], hasMore: false },
    });
    const groups = buildGroups({ role: "ADMIN", q: "an", data, pages, actions, recent: [] });
    expect(groups.map((g) => g.id)).toEqual([
      "bookings",
      "customers",
      "staff",
      "venues",
      "pages",
      "actions",
    ]);
  });

  it("nhóm rỗng bị ẩn; chưa có dữ liệu máy chủ thì chỉ còn Trang / Hành động", () => {
    const groups = buildGroups({
      role: "ADMIN",
      q: "a",
      data: undefined,
      pages,
      actions,
      recent: [],
    });
    expect(groups.map((g) => g.id)).toEqual(["pages", "actions"]);
  });

  it("Gần đây đứng đầu khi ô trống", () => {
    const recent: RecentItem[] = [
      { type: "booking", id: "1", label: "Đơn #000001", href: "/admin/bookings?bookingId=1" },
    ];
    const groups = buildGroups({ role: "ADMIN", q: "", data: undefined, pages, actions, recent });
    expect(groups[0]?.id).toBe("recent");
    expect(groups[0]?.rows[0]).toMatchObject({ kind: "recent", label: "Đơn #000001" });
  });

  it("Nhân viên: customers / staff null → ẩn nhóm; đơn trỏ tới lịch hôm nay của cụm", () => {
    const data = emptyData({
      bookings: { items: [booking({ matchedBy: "name" })], hasMore: true },
      customers: null,
      staff: null,
    });
    const groups = buildGroups({
      role: "STAFF",
      q: "an",
      data,
      pages: catalogFor("STAFF", "page"),
      actions: [],
      recent: [],
    });
    expect(groups.map((g) => g.id)).toEqual(["bookings", "pages"]);
    expect(groups[0]?.rows[0]?.href).toBe("/staff?venue=sao-mai&bookingId=123");
    // Nhân viên không có trang danh sách đơn: không có "Xem tất cả", chỉ nhắc gõ cụ thể hơn
    expect(groups[0]?.moreHint).toBe(true);
    expect(groups[0]?.rows.some((r) => r.kind === "seeAll")).toBe(false);
  });

  it("hasMore → thêm dòng 'Xem tất cả kết quả' trỏ danh sách có sẵn kèm ?q=", () => {
    const data = emptyData({
      customers: { items: [person()], hasMore: true },
      staff: { items: [person({ id: 9 })], hasMore: true },
      venues: { items: [venue()], hasMore: true },
    });
    const groups = buildGroups({
      role: "ADMIN",
      q: "an",
      data,
      pages: [],
      actions: [],
      recent: [],
    });
    const seeAll = (id: string) => groups.find((g) => g.id === id)?.rows.at(-1);
    expect(seeAll("customers")).toMatchObject({
      kind: "seeAll",
      label: SEE_ALL_LABEL,
      href: "/admin/customers?q=an",
    });
    expect(seeAll("staff")?.href).toBe("/admin/staff?q=an");
    expect(seeAll("venues")?.href).toBe("/admin/venues?q=an");
  });

  it("khớp đúng mã đơn đứng đầu nhóm Đơn", () => {
    const data = emptyData({
      bookings: {
        items: [booking({ id: 1, matchedBy: "name" }), booking({ id: 2, matchedBy: "code" })],
        hasMore: false,
      },
    });
    const groups = buildGroups({ role: "STAFF", q: "2", data, pages: [], actions: [], recent: [] });
    expect(groups[0]?.rows.map((r) => r.value)).toEqual(["booking-2", "booking-1"]);
  });

  it("'Gần đây' của đơn / khách chỉ có mã, không có tên", () => {
    const data = emptyData({
      bookings: { items: [booking()], hasMore: false },
      customers: { items: [person({ name: "Trần Thị Bích" })], hasMore: false },
    });
    const groups = buildGroups({ role: "ADMIN", q: "x", data, pages: [], actions: [], recent: [] });
    const labels = groups.flatMap((g) => g.rows.map((r) => r.recent?.label));
    expect(labels).toEqual(["Đơn #000123", "Khách hàng #45"]);
  });

  it("countResults không tính 'Xem tất cả'", () => {
    const data = emptyData({ customers: { items: [person(), person({ id: 46 })], hasMore: true } });
    const groups = buildGroups({ role: "ADMIN", q: "an", data, pages, actions, recent: [] });
    expect(countResults(groups)).toBe(2 + pages.length + actions.length);
  });

  it("C-1: mọi RecentItem.href không chứa q= (chuỗi gõ có thể là SĐT / email)", () => {
    const data = emptyData({
      bookings: { items: [booking()], hasMore: true },
      customers: { items: [person()], hasMore: true },
      staff: { items: [person({ id: 9, matchedBy: "phone" })], hasMore: true },
      venues: { items: [venue()], hasMore: true },
    });
    for (const role of ["ADMIN", "STAFF"] as const) {
      const groups = buildGroups({
        role,
        q: "0901234567",
        data,
        pages: catalogFor(role, "page"),
        actions: catalogFor(role, "action"),
        recent: [],
      });
      const hrefs = groups.flatMap((g) => g.rows.flatMap((r) => (r.recent ? [r.recent.href] : [])));
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) expect(href).not.toMatch(/[?&]q=/);
      expect(JSON.stringify(hrefs)).not.toContain("0901234567");
    }
    const staff = buildGroups({ role: "ADMIN", q: "an", data, pages: [], actions: [], recent: [] })
      .find((g) => g.id === "staff")
      ?.rows.find((r) => r.kind === "staff");
    expect(staff?.href).toBe("/admin/staff?q=an");
    expect(staff?.recent?.href).toBe("/admin/staff");
  });

  it("mục có hiệu ứng (hướng dẫn) không vào 'Gần đây'", () => {
    const actions = catalogFor("STAFF", "action").filter((a) => a.effect === "tour");
    expect(actions).toHaveLength(1);
    const groups = buildGroups({
      role: "STAFF",
      q: "",
      data: undefined,
      pages: [],
      actions,
      recent: [],
    });
    expect(groups[0]?.rows[0]).toMatchObject({ kind: "action", recent: null, effect: "tour" });
  });
});
