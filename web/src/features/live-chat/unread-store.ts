import { useSyncExternalStore } from "react";

// Kho nhỏ dùng chung cho huy hiệu tin chưa đọc (design live-chat 4.1). File lá, KHÔNG import gì ngoài
// React: nút nổi (tầng 0, nằm trong JS ban đầu của mọi trang) và thanh điều hướng đọc từ đây, còn watcher /
// khung chat nhân viên / StaffRealtimeProvider (tải sau) ghi vào. Giữ file này nhỏ để khỏi phình tầng 0.

type State = {
  /** Số tin của nhân viên chưa đọc (khách). */
  customerUnread: number;
  /** Cuộc đang mở của khách (null = không có): watcher chỉ mở SSE khi khác null. */
  openConversationId: number | null;
  /** Khung chat đang hiện cuộc và tab đang xem: tin mới đọc ngay, huy hiệu không nhảy. */
  viewing: boolean;
  /** Số CUỘC có tin khách chưa đọc (nhân viên / Quản lý). */
  staffUnread: number;
  /** Tăng mỗi lần đăng nhập / đăng ký (startSession): luồng SSE đã "hết phiên" được mở lại không cần tải trang. */
  sessionEpoch: number;
};

const INITIAL: State = {
  customerUnread: 0,
  openConversationId: null,
  viewing: false,
  staffUnread: 0,
  sessionEpoch: 0,
};

let state: State = INITIAL;
const listeners = new Set<() => void>();

function patch(next: Partial<State>): void {
  const merged = { ...state, ...next };
  if ((Object.keys(merged) as (keyof State)[]).every((key) => merged[key] === state[key])) return;
  state = merged;
  listeners.forEach((listener) => listener());
}

export const getChatState = (): State => state;
export const subscribeChatState = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const setCustomerUnread = (count: number) =>
  patch({ customerUnread: Math.max(0, Math.floor(count)) });
export const bumpCustomerUnread = () => {
  if (!state.viewing) patch({ customerUnread: state.customerUnread + 1 });
};
export const setOpenConversationId = (id: number | null) => patch({ openConversationId: id });
export const setChatViewing = (viewing: boolean) => patch({ viewing });
export const setStaffUnread = (count: number) =>
  patch({ staffUnread: Math.max(0, Math.floor(count)) });
/** Gọi khi vừa đăng nhập: xoá số đếm của người trước và báo cho luồng SSE mở lại nếu đang ở trạng thái hết phiên. */
export const startChatSession = () => {
  state = { ...INITIAL, sessionEpoch: state.sessionEpoch + 1 };
  listeners.forEach((listener) => listener());
};
/** Đăng xuất / đổi tài khoản: xoá mọi số đếm. */
export const resetChatState = () => {
  state = { ...INITIAL, sessionEpoch: state.sessionEpoch };
  listeners.forEach((listener) => listener());
};

const subscribe = subscribeChatState;

/** Số tin chưa đọc của khách (huy hiệu nút nổi). */
export function useCustomerUnread(): number {
  return useSyncExternalStore(
    subscribe,
    () => state.customerUnread,
    () => 0,
  );
}

/** Số cuộc chưa đọc của nhân viên (huy hiệu "Hộp thư"). */
export function useStaffUnread(): number {
  return useSyncExternalStore(
    subscribe,
    () => state.staffUnread,
    () => 0,
  );
}

/** Huy hiệu: ≥ 10 hiện "9+" (AC-03.4). */
export const badgeText = (count: number): string => (count >= 10 ? "9+" : String(count));
