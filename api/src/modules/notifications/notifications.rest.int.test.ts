import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../app";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createCustomer } from "../../../test/bookingFixtures";
import { cleanupTestUsers, ensureTestDatabase } from "../../../test/db";
import { plant } from "../../../test/notificationFixtures";

// notification-center: REST (TC-1757..1766, TC-1773, TC-1790). Cần MySQL test.
type Account = Awaited<ReturnType<typeof createCustomer>>;
let an: Account;
let binh: Account;
let admin: Account;

const call = (method: "get" | "post" | "patch", url: string, cookie?: string, body?: unknown) => {
  const req = request(app)[method](url);
  if (cookie) req.set("Cookie", cookie);
  return body === undefined ? req : req.send(body as object);
};

beforeAll(async () => {
  await ensureTestDatabase();
  an = await createCustomer({ name: "An" });
  binh = await createCustomer({ role: Role.STAFF, name: "Bình" });
  admin = await createCustomer({ role: Role.ADMIN, name: "Quản lý" });
});
afterAll(async () => {
  try {
    await cleanupTestUsers();
  } finally {
    await prisma.$disconnect();
  }
});

const clear = () =>
  prisma.notification.deleteMany({
    where: { userId: { in: [an.user.id, binh.user.id, admin.user.id] } },
  });

describe("TC-1757 – đăng nhập và no-store", () => {
  it("chưa đăng nhập: 401 cả 4 route; đã đăng nhập: cả 3 vai trò dùng được; luôn no-store", async () => {
    const routes = [
      ["get", "/api/notifications"],
      ["get", "/api/notifications/unread-count"],
      ["patch", "/api/notifications/1/read"],
      ["post", "/api/notifications/read-all"],
    ] as const;
    for (const [method, url] of routes) {
      const res = await call(method, url);
      expect(res.status).toBe(401);
      expect(res.headers["cache-control"]).toBe("no-store");
    }
    for (const user of [an, binh, admin]) {
      const list = await call("get", "/api/notifications", user.cookie);
      expect(list.status).toBe(200);
      expect(list.headers["cache-control"]).toBe("no-store");
      expect((await call("get", "/api/notifications/unread-count", user.cookie)).status).toBe(200);
      expect((await call("post", "/api/notifications/read-all", user.cookie)).status).toBe(200);
    }
    const missing = await call("patch", "/api/notifications/999999/read", an.cookie);
    expect(missing.headers["cache-control"]).toBe("no-store");
  });
});

describe("TC-1758, TC-1764, TC-1765, TC-1766 – danh sách, con trỏ, bộ đếm, 30 ngày", () => {
  it("chỉ thấy của mình, đúng DTO, id giảm dần, nextCursor", async () => {
    await clear();
    for (let i = 0; i < 25; i++) await plant(an.user.id);
    for (let i = 0; i < 3; i++) await plant(binh.user.id);
    const res = await call("get", "/api/notifications", an.cookie);
    expect(res.status).toBe(200);
    const { items, nextCursor } = res.body.data as {
      items: Array<Record<string, unknown> & { id: number }>;
      nextCursor: number | null;
    };
    expect(items).toHaveLength(20);
    const ids = items.map((i) => i.id);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(nextCursor).toBe(ids[19]);
    expect(Object.keys(items[0] ?? {}).sort()).toEqual(
      ["body", "createdAt", "href", "id", "readAt", "title", "type"].sort(),
    );
  });

  it("con trỏ không trùng / sót khi có dòng mới chen vào; limit 1 và 50", async () => {
    await clear();
    const planted: number[] = [];
    for (let i = 0; i < 45; i++) planted.push((await plant(an.user.id)).id);
    const seen: number[] = [];
    let cursor: number | null = null;
    let first = true;
    do {
      const res = await call(
        "get",
        `/api/notifications?limit=20${cursor === null ? "" : `&cursor=${cursor}`}`,
        an.cookie,
      );
      const data = res.body.data as { items: Array<{ id: number }>; nextCursor: number | null };
      seen.push(...data.items.map((i) => i.id));
      cursor = data.nextCursor;
      if (first) {
        first = false;
        for (let i = 0; i < 3; i++) await plant(an.user.id);
      }
    } while (cursor !== null);
    expect(seen).toHaveLength(45);
    expect(new Set(seen).size).toBe(45);
    expect([...seen].sort((a, b) => a - b)).toEqual(planted);
    expect((await call("get", "/api/notifications?limit=1", an.cookie)).status).toBe(200);
    expect((await call("get", "/api/notifications?limit=50", an.cookie)).status).toBe(200);
  });

  it("bộ đếm là số thật và khớp danh sách; sau PATCH giảm 1", async () => {
    await clear();
    const rows = [];
    for (let i = 0; i < 12; i++) rows.push(await plant(an.user.id));
    for (let i = 0; i < 3; i++) await plant(an.user.id, { readAt: new Date() });
    expect((await call("get", "/api/notifications/unread-count", an.cookie)).body.data).toEqual({
      count: 12,
    });
    const list = await call("get", "/api/notifications?limit=50", an.cookie);
    const unread = (list.body.data.items as Array<{ readAt: string | null }>).filter(
      (i) => i.readAt === null,
    );
    expect(unread).toHaveLength(12);
    const first = rows[0];
    if (!first) throw new Error("thiếu dòng");
    await call("patch", `/api/notifications/${first.id}/read`, an.cookie);
    expect((await call("get", "/api/notifications/unread-count", an.cookie)).body.data.count).toBe(
      11,
    );
    await clear();
    expect((await call("get", "/api/notifications/unread-count", an.cookie)).body.data.count).toBe(
      0,
    );
  });

  it("dòng 29 ngày 23 giờ hiện, dòng quá 30 ngày không hiện và không đếm", async () => {
    await clear();
    const H = 3_600_000;
    await plant(an.user.id, { title: "mới", createdAt: new Date(Date.now() - (29 * 24 + 23) * H) });
    await plant(an.user.id, { title: "cũ", createdAt: new Date(Date.now() - (30 * 24 + 1) * H) });
    const list = await call("get", "/api/notifications", an.cookie);
    expect((list.body.data.items as Array<{ title: string }>).map((i) => i.title)).toEqual(["mới"]);
    expect((await call("get", "/api/notifications/unread-count", an.cookie)).body.data.count).toBe(
      1,
    );
  });
});

describe("TC-1759, TC-1760, TC-1761, TC-1763 – đánh dấu đã đọc", () => {
  it("của người khác và không tồn tại: cùng 404 NOTIFICATION_NOT_FOUND; read-all chỉ đụng dòng của mình", async () => {
    await clear();
    const other = await plant(binh.user.id);
    const a = await call("patch", `/api/notifications/${other.id}/read`, an.cookie);
    const b = await call("patch", "/api/notifications/999999/read", an.cookie);
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect(a.body).toEqual(b.body);
    expect(a.body.error.code).toBe("NOTIFICATION_NOT_FOUND");
    await call("post", "/api/notifications/read-all", an.cookie);
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: other.id } })).readAt,
    ).toBeNull();
  });

  it("PATCH idempotent: lần hai vẫn 200, readAt không đổi", async () => {
    await clear();
    const rows = [await plant(an.user.id), await plant(an.user.id), await plant(an.user.id)];
    const id = rows[0]?.id ?? 0;
    const one = await call("patch", `/api/notifications/${id}/read`, an.cookie);
    expect(one.status).toBe(200);
    expect(one.body.data).toMatchObject({ id, unreadCount: 2 });
    const two = await call("patch", `/api/notifications/${id}/read`, an.cookie, {});
    expect(two.status).toBe(200);
    expect(two.body.data.readAt).toBe(one.body.data.readAt);
    expect(two.body.data.unreadCount).toBe(2);
  });

  it("read-all: thiếu upToId đọc tất cả; có upToId chỉ đọc id ≤ upToId", async () => {
    await clear();
    const rows = [];
    for (let i = 0; i < 5; i++) rows.push(await plant(an.user.id));
    const res = await call("post", "/api/notifications/read-all", an.cookie, {
      upToId: rows[2]?.id,
    });
    expect(res.body.data).toEqual({ updated: 3, unreadCount: 2 });
    const all = await call("post", "/api/notifications/read-all", an.cookie);
    expect(all.body.data).toEqual({ updated: 2, unreadCount: 0 });
    expect(
      (await call("post", "/api/notifications/read-all", an.cookie, {})).body.data.updated,
    ).toBe(0);
  });
});

describe("TC-1762, TC-1790 – dữ liệu sai", () => {
  it("mọi dữ liệu sai → 400 BAD_REQUEST, không ghi DB", async () => {
    await clear();
    const row = await plant(an.user.id);
    const bad = [
      ["patch", "/api/notifications/abc/read"],
      ["patch", "/api/notifications/0/read"],
      ["patch", "/api/notifications/-1/read"],
      ["patch", "/api/notifications/1.5/read"],
      ["patch", "/api/notifications/99999999999/read"],
      ["get", "/api/notifications?cursor=abc"],
      ["get", "/api/notifications?limit=0"],
      ["get", "/api/notifications?limit=51"],
      ["get", "/api/notifications?foo=1"],
    ] as const;
    for (const [method, url] of bad) {
      const res = await call(method, url, an.cookie);
      expect(res.status, url).toBe(400);
      expect(res.body.error.code).toBe("BAD_REQUEST");
    }
    const bodies = [
      { x: 1 },
      { title: "x" },
      { href: "//evil" },
      { userId: 1 },
      { type: "TASK_UPDATED" },
    ];
    for (const body of bodies) {
      expect(
        (await call("patch", `/api/notifications/${row.id}/read`, an.cookie, body)).status,
      ).toBe(400);
    }
    for (const body of [{ upToId: "a" }, { upToId: -1 }, { foo: 1 }, { title: "x", body: "y" }]) {
      expect((await call("post", "/api/notifications/read-all", an.cookie, body)).status).toBe(400);
    }
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).readAt,
    ).toBeNull();
    expect(await prisma.notification.count({ where: { userId: an.user.id } })).toBe(1);
  });
});
