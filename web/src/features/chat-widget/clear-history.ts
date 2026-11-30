import { HISTORY_STORAGE_KEY } from "./config";

// Phần nhỏ nhất của lịch sử chat: useLogout, startSession và nút nổi (tầng 0) cần xoá lịch sử mà
// không nạp cả history.ts (kịch bản, kiểm tra dữ liệu).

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

/** Chủ của bản lưu: khách chưa đăng nhập hoặc một tài khoản. Đổi chủ thì lịch sử bị xoá. */
export type HistoryOwner = "guest" | `u:${number}`;
export const historyOwner = (userId: number | null | undefined): HistoryOwner =>
  typeof userId === "number" ? `u:${userId}` : "guest";

/**
 * Xoá lịch sử nếu nó thuộc chủ khác `owner` (chỉ đọc trường owner, không phân tích tin). Gọi từ nút nổi
 * khi biết ai đang đăng nhập: người dùng đổi mà chưa từng mở khung thì lịch sử cũ không nằm lại trong
 * tab (T-1). Bản hỏng / không đọc được cũng xoá.
 */
export function clearChatHistoryUnlessOwner(
  owner: HistoryOwner,
  storage: HistoryStorage | null = defaultStorage(),
): void {
  try {
    const raw = storage?.getItem(HISTORY_STORAGE_KEY);
    if (raw === null || raw === undefined) return;
    let stored: unknown = null;
    try {
      stored = (JSON.parse(raw) as { owner?: unknown } | null)?.owner;
    } catch {
      stored = null;
    }
    if (stored !== owner) storage?.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // storage bị chặn: không có gì để xoá
  }
}
