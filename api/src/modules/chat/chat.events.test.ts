import { beforeEach, describe, expect, it, vi } from "vitest";

// live-chat: publishChat (TC-091, 170, 171, 172). Hub và prisma được giả để đếm câu SQL và kiểm
// người nhận.
const { queryRaw, logWarn } = vi.hoisted(() => ({ queryRaw: vi.fn(), logWarn: vi.fn() }));
vi.mock("../../lib/prisma", () => ({ prisma: { $queryRaw: queryRaw } }));
vi.mock("../../lib/logger", () => ({
  logger: { warn: logWarn, info: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { hub, type SseSink } from "../../lib/realtime/hub";
import { publishChat } from "./chat.events";
import type { MessageDto } from "./chat.view";

const conv = { id: 1, customerId: 10, venueId: 3 };
const message: MessageDto = {
  id: 5,
  conversationId: 1,
  kind: "TEXT",
  text: "bí mật LOG-MARK",
  sender: { id: 20, name: "NV", role: "STAFF" },
  clientMsgId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const sink = () => {
  const chunks: string[] = [];
  const s: SseSink = {
    write: (c: string) => (chunks.push(c), true),
    end: () => undefined,
    destroy: () => undefined,
    writableLength: 0,
    writableEnded: false,
    destroyed: false,
  };
  return { s, chunks };
};

const row = (id: number, role: string, over: Record<string, unknown> = {}) => ({
  id,
  role,
  tokenVersion: 0,
  isActive: 1,
  email: `u${id}@x.local`,
  inScope: 1,
  ...over,
});

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  hub.closeAll();
  queryRaw.mockReset();
  logWarn.mockReset();
});

describe("publishChat", () => {
  it("live-chat TC-170: hub không có người nhận tiềm năng → không chạy câu SQL nào", async () => {
    const { s } = sink();
    hub.add(s, { userId: 99, role: "CUSTOMER", tokenVersion: 0 }); // khách của cuộc khác
    publishChat({ type: "message", conv, message });
    await flush();
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it("live-chat TC-171: có nhiều luồng → đúng 1 câu SQL (không N+1), gửi đúng người", async () => {
    const customer = sink();
    const staffA = sink();
    const staffB = sink();
    hub.add(customer.s, { userId: 10, role: "CUSTOMER", tokenVersion: 0 });
    hub.add(staffA.s, { userId: 20, role: "STAFF", tokenVersion: 0 });
    hub.add(staffB.s, { userId: 21, role: "STAFF", tokenVersion: 0 });
    queryRaw.mockResolvedValue([
      row(10, "CUSTOMER"),
      row(20, "STAFF"),
      row(21, "STAFF", { inScope: 0 }),
    ]);
    publishChat({ type: "message", conv, message });
    await flush();
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(customer.chunks.join("")).toContain("event: message");
    expect(customer.chunks.join("")).not.toContain('"id":20'); // khách không nhận id nhân viên
    expect(staffA.chunks.join("")).toContain('"id":20');
    expect(staffB.chunks).toHaveLength(0); // ngoài phạm vi
    hub.closeAll();
  });

  it("live-chat TC-168: token_version lệch / tài khoản ngừng → session-expired và đóng luồng", async () => {
    const a = sink();
    const b = sink();
    hub.add(a.s, { userId: 10, role: "CUSTOMER", tokenVersion: 0 });
    hub.add(b.s, { userId: 20, role: "STAFF", tokenVersion: 0 });
    queryRaw.mockResolvedValue([
      row(10, "CUSTOMER", { tokenVersion: 3 }),
      row(20, "STAFF", { isActive: 0 }),
    ]);
    publishChat({ type: "message", conv, message });
    await flush();
    expect(a.chunks.join("")).toContain("event: session-expired");
    expect(a.chunks.join("")).not.toContain("event: message");
    expect(b.chunks.join("")).toContain("event: session-expired");
    expect(hub.size()).toBe(0);
  });

  it("live-chat TC-172, TC-091: lỗi DB khi lọc → không ném, log mức cảnh báo không có nội dung tin", async () => {
    const { s } = sink();
    hub.add(s, { userId: 10, role: "CUSTOMER", tokenVersion: 0 });
    queryRaw.mockRejectedValue(new Error("DB chết: bí mật LOG-MARK"));
    expect(() => publishChat({ type: "message", conv, message })).not.toThrow();
    await flush();
    expect(logWarn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logWarn.mock.calls)).not.toContain("LOG-MARK");
    hub.closeAll();
  });

  it("live-chat TC-091: hub ném lỗi đồng bộ cũng không làm hỏng người gọi", () => {
    const spy = vi.spyOn(hub, "clients").mockImplementation(() => {
      throw new Error("hub lỗi");
    });
    expect(() => publishChat({ type: "message", conv, message })).not.toThrow();
    spy.mockRestore();
  });

  it("live-chat TC-108: typing – khách nhận name null khi nhân viên gõ; không gửi lại cho chính người gõ", async () => {
    const customer = sink();
    const staff = sink();
    const other = sink();
    hub.add(customer.s, { userId: 10, role: "CUSTOMER", tokenVersion: 0 });
    hub.add(staff.s, { userId: 20, role: "STAFF", tokenVersion: 0 });
    hub.add(other.s, { userId: 21, role: "STAFF", tokenVersion: 0 });
    queryRaw.mockResolvedValue([row(10, "CUSTOMER"), row(20, "STAFF"), row(21, "STAFF")]);
    publishChat({ type: "typing", conv, side: "staff", senderId: 20, senderName: "Lan" });
    await flush();
    expect(customer.chunks.join("")).toContain('"name":null');
    expect(other.chunks.join("")).toContain('"name":"Lan"');
    expect(staff.chunks).toHaveLength(0);
    hub.closeAll();
  });
});
