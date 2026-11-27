import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  boardApiQuery,
  boardHref,
  isQuickFilterOn,
  parseBoardFilters,
  readTaskId,
  toggleQuickFilter,
  withFilter,
} from "./search-params";

// tasks TC-154: tham số sai → "Tất cả", đúng giữ; taskId sai bị bỏ; href giữ tham số khác; "Xoá lọc"
// bỏ 3 lọc nhưng giữ taskId; doneLimit không lên URL.

const raw = (query: string) => new URLSearchParams(query);

describe("TC-154 search-params", () => {
  it("giữ giá trị đúng, bỏ giá trị sai", () => {
    expect(parseBoardFilters(raw("venueId=abc&assigneeId=unassigned&due=today"))).toEqual({
      assigneeId: "unassigned",
      due: "today",
    });
    expect(parseBoardFilters(raw("due=abc"))).toEqual({});
    expect(parseBoardFilters(raw("venueId=none"))).toEqual({ venueId: "none" });
    expect(parseBoardFilters(raw("assigneeId=inactive"))).toEqual({ assigneeId: "inactive" });
    expect(parseBoardFilters(raw("venueId=2&assigneeId=5"))).toEqual({ venueId: 2, assigneeId: 5 });
    expect(parseBoardFilters(raw("venueId=0&assigneeId=-1"))).toEqual({});
  });

  it("tham số lặp → bỏ", () => {
    expect(parseBoardFilters(raw("due=today&due=next7&venueId=1&venueId=2"))).toEqual({});
  });

  it("taskId", () => {
    expect(readTaskId(raw("taskId=7"))).toBe(7);
    expect(readTaskId(raw("taskId=abc"))).toBe(null);
    expect(readTaskId(raw("taskId=7&taskId=8"))).toBe(null);
    expect(readTaskId(raw(""))).toBe(null);
  });

  it("href: đổi một lọc giữ lọc khác; mở sheet; xoá lọc giữ taskId", () => {
    const filters = parseBoardFilters(raw("venueId=2&due=overdue"));
    expect(boardHref(withFilter(filters, "assigneeId", "5"))).toBe(
      "/admin/tasks?venueId=2&assigneeId=5&due=overdue",
    );
    expect(boardHref(withFilter(filters, "venueId", "all"))).toBe("/admin/tasks?due=overdue");
    expect(boardHref(withFilter(filters, "due", "abc"))).toBe("/admin/tasks?venueId=2");
    expect(boardHref(filters, 7)).toBe("/admin/tasks?venueId=2&due=overdue&taskId=7");
    expect(boardHref({}, 7)).toBe("/admin/tasks?taskId=7");
    expect(boardHref({})).toBe("/admin/tasks");
    expect(activeFilterCount(filters)).toBe(2);
  });

  it("doneLimit chỉ ở query API, không ở href", () => {
    expect(boardApiQuery({ due: "today" })).toBe("due=today");
    expect(boardApiQuery({ due: "today" }, 40)).toBe("due=today&doneLimit=40");
    expect(boardHref({ due: "today" })).not.toContain("doneLimit");
  });
});

describe("wave5 3.2 lọc nhanh", () => {
  it("bật: đặt đúng khoá; bấm lại: bỏ khoá, giữ lọc khác", () => {
    const on = toggleQuickFilter({ venueId: 2 }, "overdue");
    expect(on).toEqual({ venueId: 2, due: "overdue" });
    expect(isQuickFilterOn(on, "overdue")).toBe(true);
    expect(toggleQuickFilter(on, "overdue")).toEqual({ venueId: 2 });
  });

  it("'Quá hạn' và 'Hết hạn hôm nay' dùng chung khoá due: bật cái này thay cái kia", () => {
    const overdue = toggleQuickFilter({}, "overdue");
    const today = toggleQuickFilter(overdue, "today");
    expect(today).toEqual({ due: "today" });
    expect(isQuickFilterOn(today, "overdue")).toBe(false);
    expect(isQuickFilterOn(today, "today")).toBe(true);
  });

  it("'Chưa giao' đặt assigneeId=unassigned và không đụng hạn", () => {
    const next = toggleQuickFilter({ due: "next7" }, "unassigned");
    expect(next).toEqual({ due: "next7", assigneeId: "unassigned" });
    expect(boardApiQuery(next)).toBe("assigneeId=unassigned&due=next7");
    expect(isQuickFilterOn({ assigneeId: 5 }, "unassigned")).toBe(false);
  });
});
