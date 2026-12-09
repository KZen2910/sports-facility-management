import { describe, expect, it } from "vitest";
import { BookingStatus, BookingStatusEventKind, Role } from "../../generated/prisma/enums";
import {
  RESCHEDULE_EMAIL_DELAY_MS as MOVE_DELAY,
  UNDO_SERVER_MS as MOVE_SERVER,
  UNDO_UI_MS as MOVE_UI,
  undoNotAvailable as moveUndoNotAvailable,
} from "./booking.move.rules";
import {
  RESCHEDULE_EMAIL_DELAY_MS,
  UNDO_EMAIL_DELAY_MS,
  UNDO_SERVER_MS,
  UNDO_UI_MS,
  canUndoStatusEvent,
  undoCancelConflict,
  undoNotAvailable,
  undoUntilOf,
} from "./booking.undo.rules";

// ux-power TC-069..TC-072: hằng và quy tắc thuần của hoàn tác (không cần MySQL).

const T0 = new Date("2026-12-09T03:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

const cancelEvent = {
  id: 7,
  kind: BookingStatusEventKind.CANCEL,
  actorId: 1,
  actorRole: Role.ADMIN,
  createdAt: T0,
};
const cancelledBooking = {
  status: BookingStatus.CANCELLED,
  courtId: 5,
  startAt: at(24 * 3_600_000),
  cancelledAt: T0,
  checkedInById: null,
  checkedInAt: null,
};
type Args = Parameters<typeof canUndoStatusEvent>[0];
const cancelArgs: Args = {
  event: cancelEvent,
  latestId: 7,
  actorId: 1,
  actorRole: Role.ADMIN,
  booking: cancelledBooking,
  courtId: 5,
  now: at(10_000),
  expectedKind: "CANCEL",
};

const checkInEvent = {
  id: 9,
  kind: BookingStatusEventKind.CHECK_IN,
  actorId: 2,
  actorRole: Role.STAFF,
  createdAt: T0,
};
const checkedInBooking = {
  status: BookingStatus.CHECKED_IN,
  courtId: 5,
  startAt: at(-60_000),
  cancelledAt: null,
  checkedInById: 2,
  checkedInAt: T0,
};
const checkInArgs: Args = {
  event: checkInEvent,
  latestId: 9,
  actorId: 2,
  actorRole: Role.STAFF,
  booking: checkedInBooking,
  courtId: 5,
  now: at(10_000),
  expectedKind: "CHECK_IN",
};

describe("TC-069: canUndoStatusEvent – hoàn tác huỷ, từng điều kiện sai riêng lẻ", () => {
  it("tất cả đúng → true", () => {
    expect(canUndoStatusEvent(cancelArgs)).toBe(true);
  });

  it.each<[string, Partial<Args>]>([
    ["người làm khác", { actorId: 99 }],
    ["vai trò sai", { actorRole: Role.CUSTOMER }],
    ["không phải sự kiện mới nhất", { latestId: 8 }],
    ["chưa có sự kiện nào", { latestId: null }],
    ["sai loại sự kiện", { event: { ...cancelEvent, kind: BookingStatusEventKind.UNCANCEL } }],
    ["quá hạn", { now: at(UNDO_SERVER_MS + 1) }],
    [
      "đơn không còn CANCELLED",
      { booking: { ...cancelledBooking, status: BookingStatus.CONFIRMED } },
    ],
    ["cancelled_at lệch sự kiện", { booking: { ...cancelledBooking, cancelledAt: at(1) } }],
    ["cancelled_at NULL", { booking: { ...cancelledBooking, cancelledAt: null } }],
    ["sân khác", { courtId: 6 }],
    ["đã bắt đầu", { booking: { ...cancelledBooking, startAt: at(10_000) } }],
    ["đã qua giờ bắt đầu", { booking: { ...cancelledBooking, startAt: at(5_000) } }],
  ])("%s → false", (_name, over) => {
    expect(canUndoStatusEvent({ ...cancelArgs, ...over })).toBe(false);
  });

  it("hoàn tác check-in: tất cả đúng → true, kể cả khi đã ngoài cửa sổ check-in / đơn đã bắt đầu", () => {
    expect(canUndoStatusEvent(checkInArgs)).toBe(true);
  });

  it.each<[string, Partial<Args>]>([
    ["người làm khác", { actorId: 3 }],
    ["vai trò sai", { actorRole: Role.ADMIN }],
    ["không mới nhất", { latestId: 10 }],
    ["quá hạn", { now: at(UNDO_SERVER_MS + 1) }],
    [
      "đơn không còn CHECKED_IN",
      { booking: { ...checkedInBooking, status: BookingStatus.CONFIRMED } },
    ],
    ["checked_in_by khác", { booking: { ...checkedInBooking, checkedInById: 3 } }],
    ["checked_in_at lệch", { booking: { ...checkedInBooking, checkedInAt: at(5) } }],
    ["sai loại sự kiện", { event: { ...checkInEvent, kind: BookingStatusEventKind.CANCEL } }],
  ])("check-in: %s → false", (_name, over) => {
    expect(canUndoStatusEvent({ ...checkInArgs, ...over })).toBe(false);
  });
});

describe("TC-070: biên 30 giây", () => {
  it.each([
    [29_999, true],
    [30_000, true],
    [30_001, false],
  ])("now − createdAt = %d ms → %s", (ms, expected) => {
    expect(canUndoStatusEvent({ ...cancelArgs, now: at(ms) })).toBe(expected);
    expect(canUndoStatusEvent({ ...checkInArgs, now: at(ms) })).toBe(expected);
  });
});

describe("TC-071: hằng và hàm dùng chung", () => {
  it("giá trị đúng", () => {
    expect(UNDO_UI_MS).toBe(15_000);
    expect(UNDO_SERVER_MS).toBe(30_000);
    expect(UNDO_EMAIL_DELAY_MS).toBe(45_000);
    expect(RESCHEDULE_EMAIL_DELAY_MS).toBe(UNDO_EMAIL_DELAY_MS);
    expect(undoUntilOf(T0).getTime()).toBe(T0.getTime() + 15_000);
  });

  it("booking.move.rules vẫn re-export cùng giá trị", () => {
    expect(MOVE_UI).toBe(UNDO_UI_MS);
    expect(MOVE_SERVER).toBe(UNDO_SERVER_MS);
    expect(MOVE_DELAY).toBe(RESCHEDULE_EMAIL_DELAY_MS);
    expect(moveUndoNotAvailable).toBe(undoNotAvailable);
  });
});

describe("TC-072: lỗi hoàn tác", () => {
  it("undoCancelConflict → 409 BOOKING_CONFLICT", () => {
    const e = undoCancelConflict();
    expect(e.status).toBe(409);
    expect(e.code).toBe("BOOKING_CONFLICT");
    expect(e.message).toBe("Không hoàn tác được: khung giờ này vừa có người đặt");
  });

  it("undoNotAvailable → 422 UNDO_NOT_AVAILABLE", () => {
    const e = undoNotAvailable();
    expect(e.status).toBe(422);
    expect(e.code).toBe("UNDO_NOT_AVAILABLE");
    expect(e.message).toBe("Không thể hoàn tác thao tác này nữa");
  });
});
