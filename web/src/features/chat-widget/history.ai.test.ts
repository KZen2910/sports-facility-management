import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiCard } from "./chat-test-utils";
import { HISTORY_STORAGE_KEY, MAX_HISTORY_MESSAGES } from "./config";
import type { ChatMessage } from "./conversation";
import { loadHistory, saveHistory } from "./history";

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

const NOW = Date.parse("2026-12-10T08:00:00.000Z");
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const card = (patch: Record<string, unknown> = {}) =>
  apiCard({ expiresAt: new Date(NOW + 5 * 60_000).toISOString(), ...patch });
const aiBot = (id: number, ai: Record<string, unknown>) => ({
  id,
  from: "bot",
  kind: "ai",
  intentId: null,
  ai,
});
const container = (messages: unknown[], v = 2, owner = "u:5") =>
  JSON.stringify({ v, owner, messages });
const base = { text: "Còn 3 sân", links: [], action: null, card: null };

describe("history v2: tin AI (TC-112, TC-113)", () => {
  it("lưu rồi đọc lại tin AI có liên kết có kiểu và thẻ", () => {
    const storage = memoryStorage();
    const messages: ChatMessage[] = [
      { id: 0, from: "user", text: "tối mai còn sân không" },
      {
        id: 1,
        from: "bot",
        kind: "ai",
        intentId: null,
        ai: {
          text: "Còn 3 sân",
          links: [{ type: "venue", slug: "san-abc", label: "Xem sân ABC" }],
          action: "handoff",
          card: { ...card(), status: "PENDING" } as never,
        },
      },
    ];
    saveHistory("u:5", messages, storage);
    expect(loadHistory("u:5", storage)).toEqual(messages);
    expect(JSON.parse(storage.map.get(HISTORY_STORAGE_KEY) ?? "{}").v).toBe(2);
  });

  it("đọc được bản 1; tin kind ai trong bản 1 bị bỏ", () => {
    const raw = container(
      [
        { id: 0, from: "user", text: "hi" },
        { id: 1, from: "bot", kind: "answer", intentId: "contact" },
        aiBot(2, base),
      ],
      1,
    );
    expect(loadHistory("u:5", memoryStorage(raw)).map((m) => m.id)).toEqual([0, 1]);
  });

  it("phiên bản lạ → rỗng", () => {
    expect(loadHistory("u:5", memoryStorage(container([aiBot(1, base)], 3)))).toEqual([]);
  });

  it.each([
    ["text rỗng", { ...base, text: "  " }],
    ["text > 800", { ...base, text: "a".repeat(801) }],
    ["text không phải chuỗi", { ...base, text: 5 }],
    ["thiếu links", { text: "x", action: null, card: null }],
    ["card hỏng", { ...base, card: { id: 1 } }],
    ["card status lạ", { ...base, card: card({ status: "HACKED" }) }],
  ])("tin AI sai dạng bị bỏ, không ném lỗi: %s", (_name, ai) => {
    const raw = container([{ id: 0, from: "user", text: "hi" }, aiBot(1, ai)]);
    expect(loadHistory("u:5", memoryStorage(raw)).map((m) => m.id)).toEqual([0]);
  });

  it("liên kết sai / ngoài khoảng bị bỏ, hành động lạ → null, trường thừa bị bỏ", () => {
    const raw = container([
      aiBot(1, {
        ...base,
        links: [
          { type: "venue", slug: "../x", label: "Sai" },
          { type: "path", href: "/admin", label: "Sai" },
          { type: "venue", slug: "san-abc", label: "Đúng", href: "javascript:alert(1)" },
        ],
        action: "rm-rf",
        extra: "x",
      }),
    ]);
    const [message] = loadHistory("u:5", memoryStorage(raw));
    expect(message).toMatchObject({
      ai: { links: [{ type: "venue", slug: "san-abc", label: "Đúng" }], action: null },
    });
    expect(JSON.stringify(message)).not.toMatch(/javascript|extra/);
  });

  it("TC-113: thẻ PENDING đã quá hạn khi đọc lại thành EXPIRED (không bao giờ bấm được)", () => {
    const raw = container([
      aiBot(1, { ...base, card: card({ expiresAt: new Date(NOW - 1000).toISOString() }) }),
      aiBot(2, { ...base, card: card({ expiresAt: new Date(NOW).toISOString() }) }),
      aiBot(3, { ...base, card: card() }),
    ]);
    const statuses = loadHistory("u:5", memoryStorage(raw)).map((m) =>
      m.from === "bot" ? m.ai?.card?.status : null,
    );
    expect(statuses).toEqual(["EXPIRED", "EXPIRED", "PENDING"]);
  });

  it("trạng thái cục bộ DISMISSED / CLOSED (kèm closedCode) giữ nguyên qua lưu / đọc", () => {
    const storage = memoryStorage();
    const messages: ChatMessage[] = [
      {
        id: 1,
        from: "bot",
        kind: "ai",
        intentId: null,
        ai: {
          ...base,
          card: { ...card(), status: "CLOSED", closedCode: "BOOKING_CONFLICT" } as never,
        },
      },
      {
        id: 2,
        from: "bot",
        kind: "ai",
        intentId: null,
        ai: { ...base, card: { ...card(), status: "DISMISSED" } as never },
      },
    ];
    saveHistory("u:5", messages, storage);
    const loaded = loadHistory("u:5", storage);
    expect(loaded[0]).toMatchObject({
      ai: { card: { status: "CLOSED", closedCode: "BOOKING_CONFLICT" } },
    });
    expect(loaded[1]).toMatchObject({ ai: { card: { status: "DISMISSED" } } });
  });

  it("TC-112: khoá theo owner (Bình không thấy lịch sử của An), tối đa 50 tin", () => {
    const storage = memoryStorage();
    const messages: ChatMessage[] = Array.from({ length: 60 }, (_, i) => ({
      id: i,
      from: "bot" as const,
      kind: "ai" as const,
      intentId: null,
      ai: { ...base, text: `đơn của An ${i}` },
    }));
    saveHistory("u:5", messages, storage);
    expect(loadHistory("u:5", storage)).toHaveLength(MAX_HISTORY_MESSAGES);
    expect(loadHistory("u:6", storage)).toEqual([]);
    // Khác chủ thì xoá luôn khỏi storage
    expect(storage.map.has(HISTORY_STORAGE_KEY)).toBe(false);
  });
});
