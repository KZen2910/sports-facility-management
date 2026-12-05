import { describe, expect, it } from "vitest";
import { TOURS, type Tour } from "./config";
import {
  canGoNext,
  progressOf,
  reduce,
  start,
  type Effect,
  type MachineEvent,
  type MachineState,
} from "./machine";

// Máy trạng thái thuần (design 4.5): mọi cạnh của sơ đồ, không cần DOM.

const TOUR: Tour = {
  id: "book-once",
  title: "Đặt sân một lần",
  audiences: ["CUSTOMER"],
  version: 1,
  minutes: 2,
  startHref: "/venues",
  doneWhen: "booking-success",
  steps: [
    { id: "venue", path: "/venues", target: "venue-card", kind: "await-click", text: "a" },
    { id: "date", path: "/venues/[slug]", target: "date-strip", kind: "show", text: "b" },
    {
      id: "slot",
      path: "/venues/[slug]",
      target: "venue-slot-available",
      kind: "await-click",
      text: "c",
      next: { hrefFrom: "venue-slot-grid" },
    },
    { id: "time", path: "/booking/new", target: "booking-start-time", kind: "show", text: "d" },
    {
      id: "opt",
      path: "/booking/new",
      target: "booking-weeks",
      kind: "show",
      text: "e",
      optional: true,
    },
    { id: "confirm", path: "/booking/new", target: "booking-confirm", kind: "show", text: "f" },
  ],
};

const DIALOG_TOUR: Tour = {
  id: "checkin-qr",
  title: "Mã QR check-in",
  audiences: ["CUSTOMER"],
  version: 1,
  minutes: 1,
  startHref: "/account/bookings",
  steps: [
    {
      id: "code",
      path: "/account/bookings",
      target: "my-booking-code",
      kind: "await-click",
      text: "a",
    },
    {
      id: "qr",
      path: "/account/bookings",
      target: "checkin-qr-image",
      kind: "show",
      inDialog: true,
      text: "b",
      missingText: "x",
    },
    {
      id: "text",
      path: "/account/bookings",
      target: "checkin-text-code",
      kind: "show",
      inDialog: true,
      optional: true,
      text: "c",
    },
  ],
};

function run(
  tour: Tour,
  initial: { state: MachineState; effects: Effect[] },
  events: MachineEvent[],
) {
  let state = initial.state;
  const all: Effect[] = [...initial.effects];
  for (const event of events) {
    const result = reduce(state, event, tour);
    state = result.state;
    all.push(...result.effects);
  }
  return { state, effects: all };
}

const found = (state: MachineState) => reduce(state, { type: "TARGET_FOUND" }, TOUR).state;

describe("start / xem tiếp (QT-1, QT-5)", () => {
  it("đang ở trang cụm sân: bắt đầu ngay ở bước đầu của trang đó, bỏ bước chọn cụm (không tính vào n)", () => {
    const { state, effects } = start(TOUR, null, "/venues/abc");
    expect(state.phase).toBe("resolving");
    expect(state.index).toBe(1);
    expect(state.skipped).toEqual([0]);
    expect(effects).toEqual([]);
    expect(progressOf(state, TOUR)).toEqual({ k: 1, n: 5 });
  });

  it("đang ở /venues: bắt đầu bước 1, không bỏ bước nào", () => {
    const { state } = start(TOUR, null, "/venues");
    expect(state.index).toBe(0);
    expect(state.skipped).toEqual([]);
    expect(progressOf(state, TOUR)).toEqual({ k: 1, n: 6 });
  });

  it("trang lạ: đổi URL tới startHref rồi chờ (routing)", () => {
    const { state, effects } = start(TOUR, null, "/");
    expect(state.phase).toBe("routing");
    expect(state.index).toBe(0);
    expect(effects).toEqual([{ type: "navigate", href: "/venues" }]);
  });

  it("xem tiếp ở trang khớp: bắt đầu đúng bước đã lưu", () => {
    const { state } = start(TOUR, "confirm", "/booking/new");
    expect(state.index).toBe(5);
    expect(state.phase).toBe("resolving");
  });

  it("QT-5: xem tiếp bước ở trang cần tham số mà người dùng không ở đó → từ bước đầu của bài", () => {
    const { state, effects } = start(TOUR, "time", "/account/bookings");
    expect(state.index).toBe(0);
    expect(state.phase).toBe("routing");
    expect(effects).toEqual([{ type: "navigate", href: "/venues" }]);
  });
});

describe("tìm đích → hiện bước", () => {
  it("TARGET_FOUND: showing, lưu 'Đang dở' kèm id bước", () => {
    const initial = start(TOUR, null, "/venues");
    const result = reduce(initial.state, { type: "TARGET_FOUND" }, TOUR);
    expect(result.state.phase).toBe("showing");
    expect(result.effects).toEqual([
      expect.objectContaining({ type: "save", status: "doing", stepId: "venue", k: 1, n: 6 }),
    ]);
  });

  it("TARGET_MISSING: bước bắt buộc có missingText → missingShown", () => {
    const tour = DIALOG_TOUR;
    let s = start(tour, "qr", "/account/bookings").state;
    expect(s.index).toBe(1);
    s = reduce(s, { type: "TARGET_MISSING" }, tour).state;
    expect(s.phase).toBe("missingShown");
  });

  it("TARGET_MISSING ở bước optional: bỏ, sang bước kế, n giảm 1, không bong bóng", () => {
    let s = start(TOUR, "time", "/booking/new").state;
    s = found(s);
    s = reduce(s, { type: "NEXT" }, TOUR).state;
    expect(s.index).toBe(4);
    s = reduce(s, { type: "TARGET_MISSING" }, TOUR).state;
    expect(s.index).toBe(5);
    expect(s.skipped).toContain(4);
    expect(s.phase).toBe("resolving");
    expect(progressOf(s, TOUR).n).toBe(TOUR.steps.length - s.skipped.length);
  });

  it("bỏ bước optional cuối bài → coi như xong", () => {
    let s = start(DIALOG_TOUR, "text", "/account/bookings").state;
    expect(s.index).toBe(2);
    const result = reduce(s, { type: "TARGET_MISSING" }, DIALOG_TOUR);
    expect(result.state.phase).toBe("done");
    expect(result.effects).toContainEqual({ type: "save", status: "done", stepId: null });
    s = result.state;
  });
});

describe("Tiếp / Quay lại / bấm thật", () => {
  it("NEXT ở bước 'show' cùng trang → bước kế (resolving)", () => {
    let s = found(start(TOUR, "date", "/venues/abc").state);
    s = reduce(s, { type: "NEXT" }, TOUR).state;
    expect(s.index).toBe(2);
    expect(s.phase).toBe("resolving");
  });

  it("NEXT có hrefFrom: đổi URL (effect navigate-from) rồi chờ trang", () => {
    let s = found(start(TOUR, "slot", "/venues/abc").state);
    const result = reduce(s, { type: "NEXT" }, TOUR);
    expect(result.effects).toEqual([{ type: "navigate-from", target: "venue-slot-grid" }]);
    expect(result.state.phase).toBe("routing");
    expect(result.state.index).toBe(3);
    s = reduce(result.state, { type: "PATH_CHANGED", pathname: "/booking/new" }, TOUR).state;
    expect(s.phase).toBe("resolving");
  });

  it("bước chờ bấm ở /venues không có next: 'Tiếp' bị chặn (người dùng phải bấm một cụm)", () => {
    const s = found(start(TOUR, null, "/venues").state);
    expect(canGoNext(s, TOUR)).toBe(false);
    expect(reduce(s, { type: "NEXT" }, TOUR).state).toBe(s);
  });

  it("USER_CLICKED ở bước chờ bấm sang bước kế (không phát effect đổi URL: người dùng tự bấm)", () => {
    const s = found(start(TOUR, "slot", "/venues/abc").state);
    const result = reduce(s, { type: "USER_CLICKED" }, TOUR);
    expect(result.effects).toEqual([]);
    expect(result.state.index).toBe(3);
    expect(result.state.phase).toBe("routing");
  });

  it("BR-06: 'Xong' ở bước cuối → done, lưu 'Đã xem'", () => {
    const s = found(start(TOUR, "confirm", "/booking/new").state);
    const result = reduce(s, { type: "NEXT" }, TOUR);
    expect(result.state.phase).toBe("done");
    expect(result.effects).toEqual([
      { type: "save", status: "done", stepId: null },
      { type: "finish", reason: "done", celebrate: false },
    ]);
  });

  it("BACK chỉ lùi về bước ĐÃ HIỆN gần nhất (bỏ qua bước đã bỏ)", () => {
    let s = found(start(TOUR, "time", "/booking/new").state);
    s = reduce(s, { type: "NEXT" }, TOUR).state; // sang 'opt'
    s = reduce(s, { type: "TARGET_MISSING" }, TOUR).state; // bỏ 'opt', sang 'confirm'
    s = found(s);
    expect(s.index).toBe(5);
    const back = reduce(s, { type: "BACK" }, TOUR).state;
    expect(back.index).toBe(3);
    expect(back.phase).toBe("resolving");
  });

  it("BACK ở bước đầu (chưa có bước nào trước) không làm gì", () => {
    const s = found(start(TOUR, null, "/venues").state);
    expect(reduce(s, { type: "BACK" }, TOUR).state).toBe(s);
  });

  it("BACK sang bước ở trang khác: history-back rồi chờ đổi trang", () => {
    let s = found(start(TOUR, "slot", "/venues/abc").state);
    s = reduce(s, { type: "USER_CLICKED" }, TOUR).state;
    s = reduce(s, { type: "PATH_CHANGED", pathname: "/booking/new" }, TOUR).state;
    s = found(s);
    const back = reduce(s, { type: "BACK" }, TOUR);
    expect(back.effects).toEqual([{ type: "history-back" }]);
    expect(back.state.phase).toBe("routing");
    expect(back.state.index).toBe(2);
  });
});

describe("đổi trang (BR-09, AC-05.3, AC-04.7)", () => {
  it("khớp bước kế: đi tiếp (người dùng tự bấm ô giờ)", () => {
    const s = found(start(TOUR, "date", "/venues/abc").state);
    const result = reduce(s, { type: "PATH_CHANGED", pathname: "/booking/new" }, TOUR);
    expect(result.state.phase).toBe("resolving");
    expect(result.state.index).toBe(3);
    expect(result.state.skipped).toEqual(expect.arrayContaining([2]));
  });

  it("khớp bước trước đó (Back của trình duyệt): về bước cuối của trang đó", () => {
    let s = found(start(TOUR, "slot", "/venues/abc").state);
    s = reduce(s, { type: "USER_CLICKED" }, TOUR).state;
    s = reduce(s, { type: "PATH_CHANGED", pathname: "/booking/new" }, TOUR).state;
    s = found(s);
    const result = reduce(s, { type: "PATH_CHANGED", pathname: "/venues/abc" }, TOUR);
    expect(result.state.phase).toBe("resolving");
    expect(result.state.index).toBe(2);
  });

  it("trang ngoài bài: tạm dừng, lưu 'Đang dở', không đuổi theo", () => {
    const s = found(start(TOUR, "time", "/booking/new").state);
    const result = reduce(s, { type: "PATH_CHANGED", pathname: "/account/bookings" }, TOUR);
    expect(result.state.phase).toBe("paused");
    expect(result.effects).toEqual([
      expect.objectContaining({ type: "save", status: "doing", stepId: "time" }),
      { type: "finish", reason: "paused", celebrate: false },
    ]);
  });

  it("/login (hết phiên) cũng tạm dừng", () => {
    const s = found(start(TOUR, "time", "/booking/new").state);
    expect(reduce(s, { type: "PATH_CHANGED", pathname: "/login" }, TOUR).state.phase).toBe(
      "paused",
    );
  });

  it("đang routing, tới đúng trang: chuyển sang resolving", () => {
    const initial = start(TOUR, null, "/");
    const result = reduce(initial.state, { type: "PATH_CHANGED", pathname: "/venues" }, TOUR);
    expect(result.state.phase).toBe("resolving");
    expect(result.state.index).toBe(0);
  });

  it("sau paused / exited / done mọi sự kiện bị bỏ qua", () => {
    const s = found(start(TOUR, "time", "/booking/new").state);
    const paused = reduce(s, { type: "PATH_CHANGED", pathname: "/x" }, TOUR).state;
    expect(reduce(paused, { type: "NEXT" }, TOUR).state).toBe(paused);
    expect(reduce(paused, { type: "EXIT" }, TOUR).effects).toEqual([]);
  });
});

describe("thoát, hộp thoại lạ, mất đích, mốc hoàn tất", () => {
  it("EXIT: lưu 'Đang dở' tại bước hiện tại (kể cả bước cuối: 'Đang dở – bước n/n')", () => {
    const s = found(start(TOUR, "confirm", "/booking/new").state);
    const result = reduce(s, { type: "EXIT" }, TOUR);
    expect(result.state.phase).toBe("exited");
    expect(result.effects).toEqual([
      expect.objectContaining({ type: "save", status: "doing", stepId: "confirm" }),
      { type: "finish", reason: "exit", celebrate: false },
    ]);
  });

  it("hộp thoại lạ mở → hidden, đóng → trở lại đúng trạng thái", () => {
    const s = found(start(TOUR, "time", "/booking/new").state);
    const hidden = reduce(s, { type: "FOREIGN_DIALOG", open: true }, TOUR).state;
    expect(hidden.phase).toBe("hidden");
    const back = reduce(hidden, { type: "FOREIGN_DIALOG", open: false }, TOUR).state;
    expect(back.phase).toBe("showing");
  });

  it("mất đích ở bước trong hộp thoại → về bước chờ bấm gần nhất phía trước", () => {
    let s = found(start(DIALOG_TOUR, "code", "/account/bookings").state);
    s = reduce(s, { type: "USER_CLICKED" }, DIALOG_TOUR).state;
    s = reduce(s, { type: "TARGET_FOUND" }, DIALOG_TOUR).state;
    expect(s.index).toBe(1);
    const lost = reduce(s, { type: "TARGET_LOST" }, DIALOG_TOUR).state;
    expect(lost.index).toBe(0);
    expect(lost.phase).toBe("resolving");
    expect(lost.shown).toEqual([]);
  });

  it("DONE_MARKER (người dùng tự đặt thành công) → done, celebrate, lưu 'Đã xem'", () => {
    const s = found(start(TOUR, "confirm", "/booking/new").state);
    const result = reduce(s, { type: "DONE_MARKER" }, TOUR);
    expect(result.state.phase).toBe("done");
    expect(result.effects).toEqual([
      { type: "save", status: "done", stepId: null },
      { type: "finish", reason: "done", celebrate: true },
    ]);
  });

  it("HREF_UNSAFE: coi như phần tử không thấy (câu thay thế), không đổi trang, 'Tiếp' bị khoá ở bước đó", () => {
    const s = found(start(TOUR, "slot", "/venues/abc").state);
    expect(canGoNext(s, TOUR)).toBe(true);
    const result = reduce(s, { type: "HREF_UNSAFE" }, TOUR);
    expect(result.state.phase).toBe("missingShown");
    expect(result.effects).toEqual([]);
    expect(canGoNext(result.state, TOUR)).toBe(false);
    // bấm Tiếp lần nữa cũng không đi đâu (không navigate)
    expect(reduce(result.state, { type: "NEXT" }, TOUR).effects).toEqual([]);
  });

  it("save 'doing' mang k/n của bong bóng (bước đã bỏ đã trừ khỏi n)", () => {
    let s = start(TOUR, "time", "/booking/new").state;
    const first = reduce(s, { type: "TARGET_FOUND" }, TOUR);
    expect(first.effects).toEqual([{ type: "save", status: "doing", stepId: "time", k: 4, n: 6 }]);
    s = first.state;
    const exit = reduce(s, { type: "EXIT" }, TOUR);
    expect(exit.effects[0]).toEqual({ type: "save", status: "doing", stepId: "time", k: 4, n: 6 });
  });
});

describe("đếm bước k/n", () => {
  it("k tính trên bước đã hiện, n bớt bước đã bỏ", () => {
    let s = start(TOUR, "time", "/booking/new").state;
    expect(progressOf(s, TOUR)).toEqual({ k: 4, n: 6 });
    s = found(s);
    expect(progressOf(s, TOUR)).toEqual({ k: 4, n: 6 });
    s = reduce(s, { type: "NEXT" }, TOUR).state;
    expect(progressOf(s, TOUR)).toEqual({ k: 5, n: 6 });
  });
});

describe("hành vi không phụ thuộc thứ tự sự kiện thừa", () => {
  it("TARGET_FOUND khi không ở resolving bị bỏ qua", () => {
    const s = found(start(TOUR, "time", "/booking/new").state);
    expect(reduce(s, { type: "TARGET_FOUND" }, TOUR).state).toBe(s);
  });

  it("chuỗi đầy đủ: bắt đầu giữa bài → Tiếp tới cuối → Xong", () => {
    const initial = start(TOUR, "time", "/booking/new");
    const { state, effects } = run(TOUR, initial, [
      { type: "TARGET_FOUND" },
      { type: "NEXT" },
      { type: "TARGET_MISSING" },
      { type: "TARGET_FOUND" },
      { type: "NEXT" },
    ]);
    expect(state.phase).toBe("done");
    expect(effects.filter((e) => e.type === "save" && e.status === "done")).toHaveLength(1);
  });
});

describe("xem tiếp: k/n khớp danh sách; unsafeAt; (review lần 2)", () => {
  it("xem tiếp từ bước 4/6: các bước trước tính là đã hiện → 'Bước 4/6', không phải 1/3", () => {
    const initial = start(TOUR, "time", "/booking/new");
    expect(initial.state.skipped).toEqual([]);
    expect(progressOf(initial.state, TOUR)).toEqual({ k: 4, n: 6 });
  });

  it("bắt đầu mới ở trang cụm sân vẫn bỏ bước chọn cụm (k = 1, n = 5)", () => {
    expect(progressOf(start(TOUR, null, "/venues/abc").state, TOUR)).toEqual({ k: 1, n: 5 });
  });

  it("QT-5: xem tiếp bước ở trang cần tham số mà người dùng ở trang khác → như bắt đầu mới (không offset)", () => {
    const s = start(TOUR, "slot", "/booking/new").state;
    expect(s.offset).toBe(0);
    expect(s.skipped).toEqual([0, 1, 2]);
    expect(progressOf(s, TOUR)).toEqual({ k: 1, n: 3 });
  });

  it("TARGET_FOUND sau HREF_UNSAFE xoá khoá 'Tiếp' (bước tìm lại được đích)", () => {
    let s = found(start(TOUR, "slot", "/venues/abc").state);
    s = reduce(s, { type: "HREF_UNSAFE" }, TOUR).state;
    expect(s.unsafeAt).toBe(2);
    s = reduce(s, { type: "BACK" }, TOUR).state; // về bước đã hiện gần nhất (nếu có) hoặc giữ nguyên
    const resolving = { ...s, phase: "resolving" as const, index: 2 };
    const again = reduce(resolving, { type: "TARGET_FOUND" }, TOUR).state;
    expect(again.unsafeAt).toBeNull();
    expect(canGoNext(again, TOUR)).toBe(true);
  });
});

// excel-export TC-N08 (AC-06.2): bài "Xuất báo cáo Excel" chạy được cả khi mọi đích có mặt lẫn khi
// không đích nào có mặt (không kẹt, câu thay thế ≤ 160 ký tự).
describe("bài admin-export (TC-N08)", () => {
  const exportTour = (TOURS as readonly Tour[]).find((t) => t.id === "admin-export") as Tour;

  it("(a) mọi đích tìm thấy: k chạy 1..4 rồi kết thúc 'done'", () => {
    let s = start(exportTour, null, "/admin/bookings").state;
    const seen: number[] = [];
    for (let i = 0; i < exportTour.steps.length; i += 1) {
      s = reduce(s, { type: "TARGET_FOUND" }, exportTour).state;
      expect(s.phase).toBe("showing");
      seen.push(progressOf(s, exportTour).k);
      s = reduce(s, { type: "NEXT" }, exportTour).state;
    }
    expect(seen).toEqual([1, 2, 3, 4]);
    expect(s.phase).toBe("done");
  });

  it("(b) không đích nào thấy: bước nào cũng có câu thay thế hoặc là bước giữa màn hình, không kẹt", () => {
    let s = start(exportTour, null, "/admin/bookings").state;
    for (let i = 0; i < exportTour.steps.length; i += 1) {
      const step = exportTour.steps[i];
      if (step.target === null) {
        s = reduce(s, { type: "TARGET_FOUND" }, exportTour).state;
      } else {
        s = reduce(s, { type: "TARGET_MISSING" }, exportTour).state;
        expect(s.phase).toBe("missingShown");
      }
      s = reduce(s, { type: "NEXT" }, exportTour).state;
    }
    expect(s.phase).toBe("done");
  });
});
