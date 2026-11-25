// Thứ tự thẻ trong cột Mới / Đã giao / Đang làm (design tasks 3.2, ADR-0013). Hàm THUẦN.
// Số nguyên có khoảng cách GAP = 1024; chèn vào giữa lấy trung điểm (làm tròn xuống); hết khe (hai
// thẻ kề nhau cách < 2) hoặc sắp vượt biên INT của MySQL → đánh lại số cả cột i × GAP rồi tính lại.
// Cột luôn đọc theo (position, id) – id phân xử khi trùng nên không bao giờ mất / lặp thẻ.

export const GAP = 1024;
export const INT_MIN = -2_147_483_648;
export const INT_MAX = 2_147_483_647;
// Biên an toàn: vị trí mới phải nằm trong [INT_MIN + GAP, INT_MAX − GAP]
export const POSITION_MIN = INT_MIN + GAP;
export const POSITION_MAX = INT_MAX - GAP;

export type Slot = { id: number; position: number };

const inRange = (p: number): boolean => p >= POSITION_MIN && p <= POSITION_MAX;

// Đầu cột: cột rỗng → 0; còn lại min − GAP; vượt biên → null (cần đánh lại số)
export const topPosition = (min: number | undefined): number | null => {
  if (min === undefined) return 0;
  const p = min - GAP;
  return inRange(p) ? p : null;
};

// Cuối cột: max + GAP; vượt biên → null
export const bottomPosition = (max: number): number | null => {
  const p = max + GAP;
  return inRange(p) ? p : null;
};

// Giữa hai thẻ kề nhau a < b: trung điểm làm tròn xuống; không còn số nguyên nào ở giữa → null
export const between = (a: number, b: number): number | null => {
  if (b - a < 2) return null;
  const p = a + Math.floor((b - a) / 2);
  return inRange(p) ? p : null;
};

// Sắp cột theo (position, id) – thứ tự hiển thị
export const sortSlots = <T extends Slot>(slots: readonly T[]): T[] =>
  [...slots].sort((x, y) => x.position - y.position || x.id - y.id);

// Đánh lại số theo thứ tự hiện tại: i × GAP (i = 0..n−1). Không đổi thứ tự.
export const renumber = (slots: readonly Slot[]): Slot[] =>
  sortSlots(slots).map((s, i) => ({ id: s.id, position: i * GAP }));

// Vị trí khi đặt một thẻ vào cột `column` (KHÔNG gồm chính thẻ đó), ngay sau `afterId`
// (null / không có trong cột → đầu cột – TL-13, Q-QA-07).
const tryPlace = (sorted: readonly Slot[], afterId: number | null): number | null => {
  const idx = afterId === null ? -1 : sorted.findIndex((s) => s.id === afterId);
  if (idx === -1) return topPosition(sorted[0]?.position);
  const prev = sorted[idx]!;
  const next = sorted[idx + 1];
  return next === undefined ? bottomPosition(prev.position) : between(prev.position, next.position);
};

export type Placement = {
  position: number;
  // Danh sách vị trí mới của cả cột khi phải đánh lại số (một câu UPDATE … CASE id); null = không cần
  renumbered: Slot[] | null;
};

export const placeInColumn = (column: readonly Slot[], afterId: number | null): Placement => {
  const sorted = sortSlots(column);
  const position = tryPlace(sorted, afterId);
  if (position !== null) return { position, renumbered: null };
  const renumbered = renumber(sorted);
  const again = tryPlace(renumbered, afterId);
  // Sau khi đánh lại số luôn còn khe (GAP ≥ 2, ≤ 500 thẻ ≪ INT_MAX)
  if (again === null) throw new Error("Không tính được vị trí sau khi đánh lại số");
  return { position: again, renumbered };
};
