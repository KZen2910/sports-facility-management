"use client";

import { useSyncExternalStore } from "react";

// Lời mời "Hoàn tác" đang còn hạn, theo đơn (ux-power TB-2). Toast "Hoàn tác" nằm ngoài bảng chi tiết
// (Radix Sheet modal): khi bảng mở, Radix đặt `aria-hidden` lên toast nên trình đọc màn hình không đọc,
// và phím Tab không ra khỏi bảng để bấm nút. Giải pháp: `showUndoToast` đăng ký thêm một lời mời ở đây;
// bảng chi tiết hiện nút "Hoàn tác" ngay trong bảng (vùng `role="status"`), dùng CHUNG hàm `run` và hạn
// với toast: bấm ở đâu cũng chạy đúng một mutation, hết hạn cùng lúc.

export type UndoOffer = {
  key: number;
  bookingId: number;
  message: string;
  /** Đang gửi hoàn tác: nút đổi chữ và khoá. */
  busy: boolean;
  run: () => void;
};

const EMPTY: readonly UndoOffer[] = [];
let offers: readonly UndoOffer[] = EMPTY;
let nextKey = 1;
const listeners = new Set<() => void>();

const emit = (next: readonly UndoOffer[]) => {
  offers = next;
  listeners.forEach((listener) => listener());
};

/** Đăng ký lời mời (đơn đã có lời mời cũ thì thay); trả hàm gỡ + hàm đặt `busy`. */
export function addUndoOffer(offer: Omit<UndoOffer, "key" | "busy">) {
  const key = nextKey++;
  emit([...offers.filter((o) => o.bookingId !== offer.bookingId), { ...offer, key, busy: false }]);
  return {
    setBusy: (busy: boolean) => emit(offers.map((o) => (o.key === key ? { ...o, busy } : o))),
    remove: () => {
      if (offers.some((o) => o.key === key)) emit(offers.filter((o) => o.key !== key));
    },
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Lời mời còn hạn của đơn `bookingId`; không có → null. */
export function useUndoOffer(bookingId: number | null): UndoOffer | null {
  const all = useSyncExternalStore(
    subscribe,
    () => offers,
    () => EMPTY,
  );
  return (bookingId !== null && all.find((o) => o.bookingId === bookingId)) || null;
}

/** Chỉ cho test: xoá mọi lời mời. */
export function resetUndoOffers() {
  emit(EMPTY);
}
