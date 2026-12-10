import { describe, expect, it } from "vitest";
import { HISTORY_STORAGE_KEY } from "./config";
import type { ChatMessage } from "./conversation";
import { clearChatHistory, historyOwner, loadHistory, saveHistory } from "./history";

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

const bot = (id: number): ChatMessage => ({ id, from: "bot", kind: "answer", intentId: "contact" });
const user = (id: number): ChatMessage => ({ id, from: "user", text: `câu ${id}` });

describe("history (chat-widget TC-094..TC-107)", () => {
  it("TC-094: tin bot chỉ lưu loại và intentId, owner theo tài khoản", () => {
    const storage = memoryStorage();
    saveHistory("u:5", [user(0), bot(1)], storage);
    const saved = JSON.parse(storage.map.get(HISTORY_STORAGE_KEY) ?? "null");
    expect(saved).toEqual({
      v: 2,
      owner: "u:5",
      messages: [
        { id: 0, from: "user", text: "câu 0" },
        { id: 1, from: "bot", kind: "answer", intentId: "contact" },
      ],
    });
    expect(storage.map.get(HISTORY_STORAGE_KEY)).not.toMatch(/Nguyễn|@|href/);
  });

  it("TC-095: khách chưa đăng nhập → owner guest; historyOwner", () => {
    expect(historyOwner(null)).toBe("guest");
    expect(historyOwner(undefined)).toBe("guest");
    expect(historyOwner(5)).toBe("u:5");
    const storage = memoryStorage();
    saveHistory("guest", [user(0)], storage);
    expect(JSON.parse(storage.map.get(HISTORY_STORAGE_KEY) ?? "{}").owner).toBe("guest");
  });

  it("TC-097: cắt còn 50 tin mới nhất, đúng thứ tự", () => {
    for (const total of [49, 50, 51, 120]) {
      const storage = memoryStorage();
      const messages = Array.from({ length: total }, (_, i) => user(i));
      saveHistory("guest", messages, storage);
      const loaded = loadHistory("guest", storage);
      expect(loaded).toHaveLength(Math.min(total, 50));
      expect(loaded.at(-1)?.id).toBe(total - 1);
      expect(loaded[0].id).toBe(Math.max(0, total - 50));
    }
  });

  it("TC-098: khác owner → rỗng và khoá bị xoá; cùng owner đọc được", () => {
    const storage = memoryStorage();
    saveHistory("u:5", [user(0)], storage);
    expect(loadHistory("u:5", storage)).toHaveLength(1);
    expect(loadHistory("guest", storage)).toEqual([]);
    expect(storage.map.has(HISTORY_STORAGE_KEY)).toBe(false);

    saveHistory("u:5", [user(0)], storage);
    expect(loadHistory("u:6", storage)).toEqual([]);
    saveHistory("guest", [user(0)], storage);
    expect(loadHistory("u:5", storage)).toEqual([]);
    expect(storage.map.has(HISTORY_STORAGE_KEY)).toBe(false);
  });

  it.each([
    "{bad",
    "null",
    "[]",
    '"text"',
    '{"v":1}',
    '{"v":1,"owner":"guest","messages":"x"}',
    '{"v":2,"owner":"guest","messages":[]}',
  ])("TC-103/104: dữ liệu hỏng %s → rỗng, không ném lỗi", (raw) => {
    expect(loadHistory("guest", memoryStorage(raw))).toEqual([]);
  });

  it("TC-105: lọc tin sai dạng, tin bot có intentId lạ, id trùng", () => {
    const raw = JSON.stringify({
      v: 1,
      owner: "guest",
      messages: [
        { id: 0, from: "user", text: "ok" },
        { from: "user", text: "thiếu id" },
        { id: 2, from: "lạ", text: "x" },
        { id: 3, from: "user", text: 5 },
        { id: 4, from: "bot", kind: "answer", intentId: "khong-ton-tai" },
        { id: 5, from: "bot", kind: "answer", intentId: "contact" },
        { id: 5, from: "bot", kind: "answer", intentId: "recurring" },
        { id: 6, from: "user", text: "menu", intentId: "khong-ton-tai" },
      ],
    });
    expect(loadHistory("guest", memoryStorage(raw))).toEqual([
      { id: 0, from: "user", text: "ok" },
      { id: 5, from: "bot", kind: "answer", intentId: "contact" },
      { id: 6, from: "user", text: "menu" },
    ]);
  });

  it("TC-106: trường thừa (text, links, href) bị bỏ", () => {
    const raw = JSON.stringify({
      v: 1,
      owner: "guest",
      messages: [
        {
          id: 1,
          from: "bot",
          kind: "answer",
          intentId: "contact",
          text: "<img src=x onerror=alert(1)>",
          links: [{ href: "javascript:alert(1)" }],
          href: "/admin",
        },
      ],
    });
    expect(loadHistory("guest", memoryStorage(raw))).toEqual([
      { id: 1, from: "bot", kind: "answer", intentId: "contact" },
    ]);
  });

  it("TC-107: storage ném lỗi → không ném ra ngoài", () => {
    const boom = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    const broken = { getItem: boom, setItem: boom, removeItem: boom };
    expect(loadHistory("guest", broken)).toEqual([]);
    expect(() => saveHistory("guest", [user(0)], broken)).not.toThrow();
    expect(() => clearChatHistory(broken)).not.toThrow();
    expect(loadHistory("guest", null)).toEqual([]);
    expect(() => saveHistory("guest", [user(0)], null)).not.toThrow();
  });

  it("lưu rỗng thì xoá khoá; clearChatHistory xoá khoá", () => {
    const storage = memoryStorage();
    saveHistory("guest", [user(0)], storage);
    saveHistory("guest", [], storage);
    expect(storage.map.has(HISTORY_STORAGE_KEY)).toBe(false);
    saveHistory("guest", [user(0)], storage);
    clearChatHistory(storage);
    expect(storage.map.has(HISTORY_STORAGE_KEY)).toBe(false);
  });
});
