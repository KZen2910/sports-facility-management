import { describe, expect, it } from "vitest";
import { type MoveRecord, originOf, rescheduleGroup, toMoveHistory } from "./booking.move.view";

// admin-calendar-dnd TC-046..TC-048: hàm thuần từ lịch sử booking_moves.
const T0 = new Date("2026-12-07T03:00:00.000Z");
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const day = (d: string) => new Date(`${d}T11:00:00.000Z`);
let nextId = 1;
const rec = (
  kind: "MOVE" | "UNDO",
  from: { courtId: number; date: string; price?: string },
  to: { courtId: number; date: string; price?: string },
  seconds: number,
  actorId = 9,
): MoveRecord => ({
  id: nextId++,
  kind,
  actorId,
  fromCourtId: from.courtId,
  fromStartAt: day(from.date),
  fromEndAt: new Date(day(from.date).getTime() + 90 * 60_000),
  fromPrice: from.price ?? "300000",
  toCourtId: to.courtId,
  toStartAt: day(to.date),
  toEndAt: new Date(day(to.date).getTime() + 90 * 60_000),
  toPrice: to.price ?? "300000",
  createdAt: at(seconds),
});

const S1 = { courtId: 1, date: "2026-12-09" };
const S2 = { courtId: 2, date: "2026-12-10" };
const S3 = { courtId: 3, date: "2026-12-11" };

describe("TC-046: originOf", () => {
  const cur = (s: { courtId: number; date: string }) => ({
    courtId: s.courtId,
    startAt: day(s.date),
  });
  it("chưa dời → null", () => {
    expect(originOf([], cur(S1))).toBeNull();
  });
  it("dời 1 lần → from của lần đó", () => {
    expect(originOf([rec("MOVE", S1, S2, 0)], cur(S2))?.courtId).toBe(1);
  });
  it("dời 2 lần → from của lần ĐẦU", () => {
    const moves = [rec("MOVE", S1, S2, 0), rec("MOVE", S2, S3, 100)];
    expect(originOf(moves, cur(S3))?.startAt).toEqual(day("2026-12-09"));
  });
  it("dời rồi hoàn tác về chỗ cũ → null", () => {
    const moves = [rec("MOVE", S1, S2, 0), rec("UNDO", S2, S1, 5)];
    expect(originOf(moves, cur(S1))).toBeNull();
  });
  it("dời, hoàn tác, dời lại → chỗ gốc", () => {
    const moves = [rec("MOVE", S1, S2, 0), rec("UNDO", S2, S1, 5), rec("MOVE", S1, S3, 10)];
    expect(originOf(moves, cur(S3))?.courtId).toBe(1);
  });
});

describe("TC-047: rescheduleGroup", () => {
  it("không có dòng → null", () => {
    expect(rescheduleGroup([])).toBeNull();
  });
  it("2 dòng cách 20 giây → 1 nhóm, before = from của dòng đầu", () => {
    const g = rescheduleGroup([rec("MOVE", S1, S2, 0), rec("MOVE", S2, S3, 20)]);
    expect(g?.rows).toHaveLength(2);
    expect(g?.before.courtId).toBe(1);
  });
  it("cách 31 giây → 2 nhóm (nhóm trước đã gửi thư)", () => {
    const g = rescheduleGroup([rec("MOVE", S1, S2, 0), rec("MOVE", S2, S3, 31)]);
    expect(g?.rows).toHaveLength(1);
    expect(g?.before.courtId).toBe(2);
  });
  it("đúng 30 giây vẫn cùng nhóm", () => {
    expect(rescheduleGroup([rec("MOVE", S1, S2, 0), rec("MOVE", S2, S3, 30)])?.rows).toHaveLength(
      2,
    );
  });
  it("dời + hoàn tác trong nhóm → ban đầu = cuối", () => {
    const g = rescheduleGroup([rec("MOVE", S1, S2, 0), rec("UNDO", S2, S1, 4)]);
    expect(g?.before.courtId).toBe(1);
    expect(g?.before.startAt).toEqual(day("2026-12-09"));
  });
});

describe("TC-048: toMoveHistory", () => {
  it("thứ tự thời gian, tên Quản lý, tên sân, giá cũ → mới; actor bị xoá → null", () => {
    const moves = [rec("UNDO", S2, S1, 5, 77), rec("MOVE", S1, S2, 0, 9)];
    moves[0]!.id = 2;
    moves[1]!.id = 1;
    const view = toMoveHistory(
      moves,
      new Map([[9, "Nguyễn Văn Quản"]]),
      new Map([
        [1, "Sân 1"],
        [2, "Sân 2"],
      ]),
    );
    expect(view.map((v) => v.kind)).toEqual(["MOVE", "UNDO"]);
    expect(view[0]).toMatchObject({
      actor: { name: "Nguyễn Văn Quản" },
      from: { courtName: "Sân 1", totalPrice: "300000" },
      to: { courtName: "Sân 2", totalPrice: "300000" },
    });
    expect(view[1]?.actor).toBeNull();
  });
});
