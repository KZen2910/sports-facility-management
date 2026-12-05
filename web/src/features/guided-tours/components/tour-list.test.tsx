// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTour, type Tour } from "../config";
import { TOURS_STORAGE_KEY } from "../hint-policy";
import { saveDoing, saveDone } from "../progress";
import TourList, { statusLabel } from "./tour-list";

const hoisted = vi.hoisted(() => ({ me: { value: { data: null as unknown } } }));
vi.mock("@/features/auth/hooks", () => ({ useMe: () => hoisted.me.value }));

const USER = (role: string, id = 4) => ({
  data: { id, role, name: "A", email: "a@x", phone: null },
});

beforeEach(() => {
  localStorage.clear();
  hoisted.me.value = USER("CUSTOMER");
});
afterEach(cleanup);

const renderList = (onStart = vi.fn()) => {
  render(<TourList onStart={onStart} loginHref="/login?next=%2F" />);
  return onStart;
};

describe("TourList (US-01)", () => {
  it("Khách: 4 bài, mỗi bài có 'n bước · khoảng m phút' và nhãn 'Chưa xem'", () => {
    renderList();
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("Đặt sân một lần")).toBeTruthy();
    expect(screen.getAllByText("Chưa xem")).toHaveLength(4);
    const book = getTour("book-once") as Tour;
    expect(
      screen.getByText(`${book.steps.length} bước · khoảng ${book.minutes} phút`),
    ).toBeTruthy();
    expect(screen.queryByText("Đăng nhập để xem thêm hướng dẫn")).toBeNull();
  });

  it("AC-01.4: Nhân viên / Quản lý không thấy bài Khách và ngược lại", () => {
    hoisted.me.value = USER("STAFF");
    renderList();
    expect(screen.queryByText("Đặt sân một lần")).toBeNull();
    expect(screen.getByText("Check-in khách")).toBeTruthy();
    cleanup();
    hoisted.me.value = USER("ADMIN");
    renderList();
    expect(screen.getByText("Sửa bảng giá")).toBeTruthy();
    expect(screen.queryByText("Check-in khách")).toBeNull();
    // excel-export TC-N07: Quản lý thấy 3 bài, gồm "Xuất báo cáo Excel"; vai trò khác không thấy
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Xuất báo cáo Excel")).toBeTruthy();
    cleanup();
    hoisted.me.value = USER("STAFF");
    renderList();
    expect(screen.queryByText("Xuất báo cáo Excel")).toBeNull();
    cleanup();
    hoisted.me.value = { data: null };
    renderList();
    expect(screen.queryByText("Xuất báo cáo Excel")).toBeNull();
  });

  it("AC-01.5: khách chưa đăng nhập 1 bài + dòng 'Đăng nhập để xem thêm hướng dẫn' + nút Đăng nhập", () => {
    hoisted.me.value = { data: null };
    renderList();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Tìm sân và chọn giờ")).toBeTruthy();
    expect(screen.getByText("Đăng nhập để xem thêm hướng dẫn")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Đăng nhập" }).getAttribute("href")).toBe(
      "/login?next=%2F",
    );
  });

  it("bài 'Chưa xem' / 'Đã xem': bấm là bắt đầu từ đầu", () => {
    saveDone("u:4", getTour("cancel-booking") as Tour);
    const onStart = renderList();
    expect(screen.getByText("Đã xem")).toBeTruthy();
    fireEvent.click(screen.getByText("Huỷ đơn"));
    fireEvent.click(screen.getByText("Đặt sân một lần"));
    expect(onStart).toHaveBeenNthCalledWith(1, "cancel-booking", null);
    expect(onStart).toHaveBeenNthCalledWith(2, "book-once", null);
  });

  it("bài 'Đang dở – bước k/n': hiện 2 nút 'Xem tiếp từ bước k' / 'Bắt đầu lại'", () => {
    const tour = getTour("book-once") as Tour;
    saveDoing("u:4", tour, "start-time");
    const onStart = renderList();
    expect(screen.getByText(`Đang dở – bước 4/${tour.steps.length}`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Bắt đầu lại" })).toBeNull();
    fireEvent.click(screen.getByText("Đặt sân một lần"));
    fireEvent.click(screen.getByRole("button", { name: "Xem tiếp từ bước 4" }));
    expect(onStart).toHaveBeenLastCalledWith("book-once", "start-time");
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu lại" }));
    expect(onStart).toHaveBeenLastCalledWith("book-once", null);
  });

  it("tiến độ của tài khoản khác không hiện", () => {
    saveDone("u:99", getTour("book-once") as Tour);
    renderList();
    expect(screen.queryByText("Đã xem")).toBeNull();
  });

  it("dữ liệu hỏng → mọi bài 'Chưa xem'", () => {
    localStorage.setItem(TOURS_STORAGE_KEY, "{hỏng");
    renderList();
    expect(screen.getAllByText("Chưa xem")).toHaveLength(4);
  });

  it("statusLabel", () => {
    expect(statusLabel({ kind: "new" })).toBe("Chưa xem");
    expect(statusLabel({ kind: "done" })).toBe("Đã xem");
    expect(statusLabel({ kind: "doing", stepId: "x", stepNumber: 3, total: 6 })).toBe(
      "Đang dở – bước 3/6",
    );
  });
});
