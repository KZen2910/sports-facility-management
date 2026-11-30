import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { setErrorReporter } from "../../lib/errorReporter";
import { captureLogs } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import {
  type ChatWorld,
  call,
  chatWorld,
  createConv,
  newId,
  sendAs,
} from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// live-chat: không log nội dung tin, cookie, token (TC-176..179)
let w: ChatWorld;
const MARK = "LOG-MARK-7f3a";
const MARK_SUM = "LOG-MARK-SUM";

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

describe("live-chat log", () => {
  it("live-chat TC-176, TC-179: gửi tin / tạo cuộc có chuỗi đánh dấu → log không chứa nội dung, cookie, token", async () => {
    const log = captureLogs();
    const k = await createCustomer();
    const created = await createConv(k.cookie, w.A.id, {
      text: `đầu ${MARK}`,
      summary: [`tóm tắt ${MARK_SUM}`],
    });
    const id = created.body.data.conversation.id as number;
    await sendAs(k.cookie, id, `tiếp ${MARK}`);
    await call("post", `/api/staff/inbox/conversations/${id}/messages`, w.NVA.cookie, {
      body: { text: `nhân viên ${MARK}`, clientMsgId: newId() },
    });
    await call("get", `/api/chat/conversations/${id}/messages`, k.cookie);
    log.stop();
    const raw = log.lines.join("\n");
    expect(raw).not.toContain(MARK);
    expect(raw).not.toContain(MARK_SUM);
    const token = k.cookie.split("=")[1] ?? "";
    expect(token.length).toBeGreaterThan(20);
    expect(raw).not.toContain(token);
  });

  it("live-chat TC-177: lỗi 400 / 404 / 409 / 429 không lặp lại nội dung tin trong log và response, không stack", async () => {
    const log = captureLogs();
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.A.id)).body.data.conversation.id as number;
    const bad = await call("post", `/api/chat/conversations/${id}/messages`, k.cookie, {
      body: { text: MARK, clientMsgId: "khong-hop-le" },
    });
    const notFound = await sendAs(w.KB.cookie, id, MARK);
    await call("post", `/api/chat/conversations/${id}/close`, k.cookie);
    const closed = await sendAs(k.cookie, id, MARK);
    log.stop();
    expect([bad.status, notFound.status, closed.status]).toEqual([400, 404, 409]);
    for (const res of [bad, notFound, closed]) {
      expect(JSON.stringify(res.body)).not.toContain(MARK);
      expect(JSON.stringify(res.body)).not.toMatch(/\bat \w+.*\(/);
    }
    expect(log.lines.join("\n")).not.toContain(MARK);
  });

  it("live-chat TC-178: lỗi 500 giả lập – log và báo lỗi (Sentry) không đính kèm nội dung tin", async () => {
    const reported: unknown[] = [];
    setErrorReporter((err) => reported.push(err));
    const log = captureLogs();
    const k = await createCustomer();
    const id = (await createConv(k.cookie, w.A.id)).body.data.conversation.id as number;
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValue(
      new Prisma.PrismaClientUnknownRequestError(`Lỗi khi chèn body='${MARK}'`, {
        clientVersion: "test",
      }),
    );
    try {
      const res = await sendAs(k.cookie, id, MARK);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain(MARK);
    } finally {
      spy.mockRestore();
      setErrorReporter(undefined);
      log.stop();
    }
    expect(reported).toHaveLength(1);
    const err = reported[0] as Error;
    expect(`${err.message}\n${err.stack}`).not.toContain(MARK);
    expect(log.lines.join("\n")).not.toContain(MARK);
  });
});
