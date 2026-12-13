import { vi } from "vitest";
import type { CurrentUser } from "../types";

// Dùng chung cho test menu tài khoản: giả matchMedia đổi được độ rộng và ResizeObserver của Radix.

export const customer: CurrentUser = {
  id: 1,
  name: "Nguyễn An <b>",
  email: "an@example.com",
  phone: null,
  role: "CUSTOMER",
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
};
export const staff: CurrentUser = { ...customer, id: 2, name: "Bình", role: "STAFF" };
export const admin: CurrentUser = { ...customer, id: 3, name: "Chi", role: "ADMIN" };

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

type Listener = () => void;

/** Cài matchMedia giả; trả hàm đổi chế độ hẹp (< 640px) và phát sự kiện change. */
export function installMatchMedia(initialNarrow: boolean) {
  let narrow = initialNarrow;
  const listeners = new Set<Listener>();
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
  vi.stubGlobal("matchMedia", (query: string) => {
    const isNarrow = query.includes("max-width");
    return {
      get matches() {
        return isNarrow ? narrow : false;
      },
      media: query,
      addEventListener: (_: string, listener: Listener) => {
        if (isNarrow) listeners.add(listener);
      },
      removeEventListener: (_: string, listener: Listener) => {
        listeners.delete(listener);
      },
    } as unknown as MediaQueryList;
  });
  return (next: boolean) => {
    narrow = next;
    listeners.forEach((listener) => listener());
  };
}
