import type { Router } from "express";
import { describe, expect, it } from "vitest";
import { noStore } from "../../lib/http";
import { requireAuth } from "../../middlewares/auth";
import { chatRouter, inboxRouter } from "./chat.routes";

// live-chat TC-180: quét router – noStore đầu tiên, requireAuth ở cấp router, mọi route nhận dữ liệu
// (có :id / body / query) có đủ tầng (vai trò → [limiter] → validate → controller).
type Layer = {
  handle: unknown;
  route?: { path: string; methods: Record<string, boolean>; stack: unknown[] };
};
const layers = (router: Router): Layer[] => (router as unknown as { stack: Layer[] }).stack;
const routesOf = (router: Router) =>
  layers(router)
    .filter((l) => l.route)
    .map((l) => ({
      key: `${Object.keys(l.route?.methods ?? {})[0]?.toUpperCase()} ${l.route?.path}`,
      handlers: l.route?.stack.length ?? 0,
    }));

describe("live-chat routes", () => {
  it("noStore chạy đầu tiên và requireAuth ở cấp router (mọi route cần đăng nhập)", () => {
    for (const router of [chatRouter, inboxRouter]) {
      const all = layers(router);
      expect(all[0]?.handle).toBe(noStore);
      expect(all.some((l) => l.handle === requireAuth)).toBe(true);
      const authIndex = all.findIndex((l) => l.handle === requireAuth);
      const firstRoute = all.findIndex((l) => l.route);
      expect(authIndex).toBeLessThan(firstRoute);
    }
  });

  it("danh sách route khớp design 2.2 (thêm route mới phải cập nhật test này)", () => {
    expect(routesOf(chatRouter).map((r) => r.key)).toEqual([
      "GET /start",
      "GET /unread",
      "GET /stream",
      "POST /conversations",
      "GET /conversations",
      "GET /conversations/:id",
      "GET /conversations/:id/messages",
      "POST /conversations/:id/messages",
      "POST /conversations/:id/read",
      "POST /conversations/:id/typing",
      "POST /conversations/:id/close",
    ]);
    expect(routesOf(inboxRouter).map((r) => r.key)).toEqual([
      "GET /conversations",
      "GET /unread",
      "GET /conversations/:id",
      "GET /conversations/:id/messages",
      "POST /conversations/:id/messages",
      "POST /conversations/:id/read",
      "POST /conversations/:id/typing",
      "POST /conversations/:id/close",
    ]);
  });

  it("route ghi / có :id / có query có vai trò + validate (đủ số tầng)", () => {
    for (const router of [chatRouter, inboxRouter]) {
      for (const { key, handlers } of routesOf(router)) {
        const needsValidate =
          key.includes(":id") || key.startsWith("POST") || key.includes("conversations");
        if (key.endsWith("/unread") || key.endsWith("/stream")) continue;
        // chat: vai trò + validate + controller; inbox: validate + controller (vai trò ở cấp router)
        const min = router === chatRouter ? (needsValidate ? 3 : 2) : needsValidate ? 2 : 1;
        expect(handlers, key).toBeGreaterThanOrEqual(min);
        if (key.startsWith("POST") && key !== "POST /conversations") {
          expect(handlers, key).toBeGreaterThanOrEqual(router === chatRouter ? 4 : 3);
        }
      }
    }
  });
});
