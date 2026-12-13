import type { Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { hub } from "../../lib/realtime/hub";
import { publicHub } from "../../lib/realtime/public-hub";
import { createCustomer } from "../../../test/bookingFixtures";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  hubIdle,
  slotsWorld,
  streamPath,
  vexpect,
  type SlotsWorld,
} from "../../../test/slotsFixtures";
import {
  type StreamHandle,
  openStream,
  openStreamAt,
  startServer,
  stopServer,
} from "../../../test/sse";
import { cleanupVenueData, cookieFor } from "../../../test/venueFixtures";

// realtime-slots: kênh công khai tách khỏi chat (TC-H01..H04): đầy một bên không ảnh hưởng bên kia,
// bộ đếm IP riêng, tắt một hub không đóng hub kia. MySQL thật + luồng SSE thật.

let w: SlotsWorld;
let server: Server;
let url: string;
const opened: StreamHandle[] = [];

const pub = async () => {
  const s = await openStreamAt(url, streamPath(w.venueA.slug));
  opened.push(s);
  return s;
};
const chat = async (cookie: string) => {
  const s = await openStream(url, cookie);
  opened.push(s);
  return s;
};
const staffCookie = async () => await cookieFor(await createUser({ role: Role.STAFF }));

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await slotsWorld();
  ({ server, url } = await startServer());
});
afterEach(async () => {
  for (const s of opened.splice(0)) s.close();
  publicHub.shutdown();
  publicHub.resetOptions();
  hub.shutdown();
  hub.resetOptions();
  await hubIdle();
  await vexpect(() => hub.size() === 0);
});
afterAll(async () => {
  try {
    await stopServer(server);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("realtime-slots tách khỏi chat", () => {
  it("realtime-slots TC-H01: kênh công khai đầy thì chat của nhân viên vẫn mở được", async () => {
    publicHub.configure({ maxTotal: 3 });
    for (let i = 0; i < 3; i++) expect((await pub()).status).toBe(200);
    expect((await pub()).status).toBe(503);
    const s = await chat(await staffCookie());
    expect(s.status).toBe(200);
    await s.waitFor((e) => e.event === "ready");
  });

  it("realtime-slots TC-H02: chat đầy thì luồng công khai vẫn mở được", async () => {
    hub.configure({ maxTotal: 3 });
    for (let i = 0; i < 3; i++) expect((await chat(await staffCookie())).status).toBe(200);
    expect((await chat(await staffCookie())).status).toBe(503);
    expect((await pub()).status).toBe(200);
  });

  it("realtime-slots TC-H03: bộ đếm IP riêng: công khai 10 / IP, chat 20 / IP, không ảnh hưởng nhau", async () => {
    for (let i = 0; i < 10; i++) expect((await pub()).status).toBe(200);
    expect((await pub()).status).toBe(503);
    expect((await chat(await staffCookie())).status).toBe(200);
    for (const s of opened.splice(0)) s.close();
    await vexpect(() => publicHub.size() === 0 && hub.size() === 0);

    // 20 luồng chat từ cùng IP (4 tài khoản × 5): luồng công khai vẫn mở, chat thứ 21 bị từ chối
    for (let u = 0; u < 4; u++) {
      const cookie = await staffCookie();
      for (let i = 0; i < 5; i++) expect((await chat(cookie)).status).toBe(200);
    }
    expect(hub.size()).toBe(20);
    expect((await pub()).status).toBe(200);
    expect((await chat(await staffCookie())).status).toBe(503);
  });

  it("realtime-slots TC-H04: tắt kênh công khai không đóng chat; closeAll của chat không đóng kênh công khai", async () => {
    const c = await createCustomer();
    const chatStream = await chat(c.cookie);
    await chatStream.waitFor((e) => e.event === "ready");
    const pubStream = await pub();
    await pubStream.waitFor((e) => e.event === "ready");

    publicHub.shutdown();
    await pubStream.waitEnd();
    expect(chatStream.ended()).toBe(false);
    expect(hub.size()).toBe(1);

    publicHub.resetOptions();
    const again = await pub();
    await again.waitFor((e) => e.event === "ready");
    hub.closeAll();
    await chatStream.waitEnd();
    expect(again.ended()).toBe(false);
    expect(publicHub.size()).toBe(1);
  });
});
