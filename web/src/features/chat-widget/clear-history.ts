import { HISTORY_STORAGE_KEY } from "./config";

// Phần nhỏ nhất của lịch sử chat, không kéo Zod: useLogout (đăng xuất) cần xoá lịch sử mà không nạp
// cả history.ts.

export type HistoryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const defaultStorage = (): HistoryStorage | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

/** Xoá lịch sử (đăng xuất, Bắt đầu lại). Không bao giờ ném lỗi. */
export function clearChatHistory(storage: HistoryStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // bỏ qua: storage bị chặn thì cũng không có gì để xoá
  }
}
