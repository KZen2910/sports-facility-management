import { vi } from "vitest";

// Dùng chung cho test component của widget chat (jsdom không có matchMedia).

export function stubMatchMedia(initial: Record<string, boolean> = {}) {
  const state: Record<string, boolean> = { ...initial };
  const listeners = new Map<string, Set<() => void>>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return state[query] ?? false;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => {
      if (!listeners.has(query)) listeners.set(query, new Set());
      listeners.get(query)?.add(listener);
    },
    removeEventListener: (_type: string, listener: () => void) => {
      listeners.get(query)?.delete(listener);
    },
  }));
  return {
    set(query: string, value: boolean) {
      state[query] = value;
      listeners.get(query)?.forEach((listener) => listener());
    },
  };
}

export const DESKTOP = "(min-width: 640px)";
export const REDUCED = "(prefers-reduced-motion: reduce)";

export const USERS = {
  guest: null,
  customer: { id: 5, name: "Nguyễn Văn An", email: "a@x.vn", phone: null, role: "CUSTOMER" },
  customer2: { id: 6, name: "Lê Thị Bích", email: "b@x.vn", phone: null, role: "CUSTOMER" },
  staff: { id: 7, name: "Trần Văn Bình", email: "c@x.vn", phone: null, role: "STAFF" },
  admin: { id: 8, name: "Quản Lý", email: "d@x.vn", phone: null, role: "ADMIN" },
} as const;
