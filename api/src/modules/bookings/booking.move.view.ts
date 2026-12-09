// Hàm thuần dựng dữ liệu từ lịch sử dời `booking_moves` (design admin-calendar-dnd 2.7, 2.9). Không
// đọc DB, không phụ thuộc TZ. `moves` luôn sắp theo id TĂNG DẦN (thứ tự ghi).

type MoneyLike = { toString(): string };

export type MoveKind = "MOVE" | "UNDO";

export type MoveRecord = {
  id: number;
  kind: MoveKind;
  actorId: number;
  fromCourtId: number;
  fromStartAt: Date;
  fromEndAt: Date;
  fromPrice: MoneyLike;
  toCourtId: number;
  toStartAt: Date;
  toEndAt: Date;
  toPrice: MoneyLike;
  createdAt: Date;
  // Dấu "đã xử lý email đổi lịch" (gửi thư hoặc bỏ vì unchanged); null = chưa xử lý
  notifiedAt: Date | null;
};

// Một chỗ của đơn: sân, giờ, giá (chuỗi Decimal)
export type Spot = { courtId: number; startAt: Date; endAt: Date; price: string };

export const fromSpotOf = (m: MoveRecord): Spot => ({
  courtId: m.fromCourtId,
  startAt: m.fromStartAt,
  endAt: m.fromEndAt,
  price: m.fromPrice.toString(),
});

export const toSpotOf = (m: MoveRecord): Spot => ({
  courtId: m.toCourtId,
  startAt: m.toStartAt,
  endAt: m.toEndAt,
  price: m.toPrice.toString(),
});

export const sameSpotFull = (a: Spot, b: Spot): boolean =>
  a.courtId === b.courtId &&
  a.startAt.getTime() === b.startAt.getTime() &&
  a.endAt.getTime() === b.endAt.getTime() &&
  a.price === b.price;

// Chỗ BAN ĐẦU của đơn (TL-6): `from` của lần dời ĐẦU TIÊN. Chưa dời, hoặc đã về đúng chỗ ban đầu
// (hoàn tác / dời lại) → null. So sân + giờ bắt đầu, không so giá (giá có thể đổi theo bảng giá).
export const originOf = (
  moves: readonly MoveRecord[],
  current: { courtId: number; startAt: Date },
): Spot | null => {
  const first = moves[0];
  if (!first) return null;
  const origin = fromSpotOf(first);
  const same =
    origin.courtId === current.courtId && origin.startAt.getTime() === current.startAt.getTime();
  return same ? null : origin;
};

// Nhóm dòng cho email "đã đổi lịch" (2.7): mọi dòng MỚI HƠN dòng đã xử lý email gần nhất
// (`notifiedAt` khác null). Dùng dấu đã xử lý thay vì đo khoảng cách thời gian giữa các dòng: hai lần
// dời cách nhau 35 giây (> hạn hoàn tác 30 giây nhưng < hạn gửi thư 45 giây) vẫn là MỘT thư, "lịch cũ"
// là chỗ trước lần dời đầu của nhóm. Trả null khi không có dòng nào chờ gửi.
// `before` = chỗ trước lần dời đầu của nhóm.
export const rescheduleGroup = (
  moves: readonly MoveRecord[],
): { before: Spot; rows: MoveRecord[] } | null => {
  let start = 0;
  moves.forEach((m, i) => {
    if (m.notifiedAt !== null) start = i + 1;
  });
  const rows = moves.slice(start);
  const head = rows[0];
  if (!head) return null;
  return { before: fromSpotOf(head), rows };
};

// --- Lịch sử hiển thị (chi tiết đơn của Quản lý) -----------------------------------------------------

export type MoveSpotView = {
  courtName: string;
  startAt: string;
  endAt: string;
  totalPrice: string;
};

export type MoveHistoryItem = {
  id: number;
  kind: MoveKind;
  at: string;
  // Chỉ tên, KHÔNG id (như checkedInBy). Tài khoản đã xoá → null
  actor: { name: string } | null;
  from: MoveSpotView;
  to: MoveSpotView;
};

const spotView = (
  courtId: number,
  startAt: Date,
  endAt: Date,
  price: MoneyLike,
  courtNames: ReadonlyMap<number, string>,
): MoveSpotView => ({
  courtName: courtNames.get(courtId) ?? "",
  startAt: startAt.toISOString(),
  endAt: endAt.toISOString(),
  totalPrice: price.toString(),
});

// Theo thứ tự thời gian (id tăng dần)
export const toMoveHistory = (
  moves: readonly MoveRecord[],
  actorNames: ReadonlyMap<number, string>,
  courtNames: ReadonlyMap<number, string>,
): MoveHistoryItem[] =>
  [...moves]
    .sort((a, b) => a.id - b.id)
    .map((m) => {
      const name = actorNames.get(m.actorId);
      return {
        id: m.id,
        kind: m.kind,
        at: m.createdAt.toISOString(),
        actor: name === undefined ? null : { name },
        from: spotView(m.fromCourtId, m.fromStartAt, m.fromEndAt, m.fromPrice, courtNames),
        to: spotView(m.toCourtId, m.toStartAt, m.toEndAt, m.toPrice, courtNames),
      };
    });
