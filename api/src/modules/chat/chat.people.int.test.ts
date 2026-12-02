import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../../lib/prisma";
import {
  type ChatWorld,
  chatWorld,
  createConv,
  dbConv,
  dbMessages,
  inboxSend,
  mkConv,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { CS } from "../../../test/peopleFixtures";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { call } from "../../../test/chatFixtures";

// live-chat: ngừng khách (people) đóng cuộc chat đang mở (TC-122, TC-123)
let w: ChatWorld;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await chatWorld();
});
afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("live-chat × people", () => {
  it("live-chat TC-122: ngừng khách → cuộc mở đóng CUSTOMER_DEACTIVATED, nhân viên đọc được, gửi tin → 409", async () => {
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.A.id, { text: "Tin cuối của khách" })).body.data
      .conversation.id as number;
    const res = await CS(w.QL.cookie, k.user.id, { isActive: false });
    expect(res.status).toBe(200);
    expect(await dbConv(id)).toMatchObject({
      status: "CLOSED",
      closeReason: "CUSTOMER_DEACTIVATED",
      openCustomerId: null,
    });
    expect((await dbMessages(id)).at(-1)).toMatchObject({
      kind: "SYSTEM",
      body: "CUSTOMER_DEACTIVATED",
    });
    const read = await call("get", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie);
    expect(read.status).toBe(200);
    expect(JSON.stringify(read.body.data)).toContain("Tin cuối của khách");
    const send = await inboxSend(w.NVA.cookie, id);
    expect(send.status).toBe(409);
    expect(send.body.error.code).toBe("CHAT_CLOSED");
  });

  it("live-chat TC-123: ngừng khách không có cuộc mở → không lỗi, cuộc đã đóng không đổi", async () => {
    const k = await createCustomer();
    const closed = await Promise.all(
      [1, 2, 3].map(() =>
        mkConv({ customerId: k.user.id, venueId: w.A.id, status: "CLOSED", closeReason: "STAFF" }),
      ),
    );
    const res = await CS(w.QL.cookie, k.user.id, { isActive: false });
    expect(res.status).toBe(200);
    for (const c of closed) {
      expect(await dbConv(c.id)).toMatchObject({ status: "CLOSED", closeReason: "STAFF" });
      expect(await dbMessages(c.id)).toHaveLength(0);
    }
  });
});
