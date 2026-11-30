import { describe, expect, it } from "vitest";
import { clearChatHistoryUnlessOwner, historyOwner } from "./clear-history";
import { HISTORY_STORAGE_KEY } from "./config";

function memoryStorage(initial?: string) {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set(HISTORY_STORAGE_KEY, initial);
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}
const saved = (owner: string) => JSON.stringify({ v: 1, owner, messages: [] });

describe("clearChatHistoryUnlessOwner (T-1)", () => {
  it("historyOwner", () => {
    expect(historyOwner(undefined)).toBe("guest");
    expect(historyOwner(7)).toBe("u:7");
  });

  it("cùng chủ thì giữ; khác chủ thì xoá", () => {
    const keep = memoryStorage(saved("u:5"));
    clearChatHistoryUnlessOwner("u:5", keep);
    expect(keep.map.has(HISTORY_STORAGE_KEY)).toBe(true);
    const drop = memoryStorage(saved("guest"));
    clearChatHistoryUnlessOwner("u:5", drop);
    expect(drop.map.has(HISTORY_STORAGE_KEY)).toBe(false);
  });

  it("dữ liệu hỏng thì xoá; không có thì không làm gì; storage lỗi / null không ném", () => {
    const bad = memoryStorage("{bad");
    clearChatHistoryUnlessOwner("guest", bad);
    expect(bad.map.has(HISTORY_STORAGE_KEY)).toBe(false);
    expect(() => clearChatHistoryUnlessOwner("guest", memoryStorage())).not.toThrow();
    expect(() => clearChatHistoryUnlessOwner("guest", null)).not.toThrow();
    const boom = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    expect(() =>
      clearChatHistoryUnlessOwner("guest", { getItem: boom, setItem: boom, removeItem: boom }),
    ).not.toThrow();
  });
});
