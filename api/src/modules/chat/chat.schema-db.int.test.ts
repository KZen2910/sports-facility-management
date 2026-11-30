import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { type ChatWorld, chatWorld, createConv, mkConv, newId } from "../../../test/chatFixtures";
import { createCustomer } from "../../../test/bookingFixtures";
import { ensureTestDatabase } from "../../../test/db";
import { cleanupVenueData } from "../../../test/venueFixtures";

// live-chat: schema / migration (TC-182, TC-183)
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

type IndexRow = { indexName: string; nonUnique: number | bigint; cols: string };

const indexesOf = async (table: string) => {
  const rows = await prisma.$queryRaw<IndexRow[]>(Prisma.sql`
    SELECT index_name AS indexName, MIN(non_unique) AS nonUnique,
           GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols
    FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = ${table}
    GROUP BY index_name`);
  return rows.map((r) => ({ cols: r.cols, unique: Number(r.nonUnique) === 0 }));
};

describe("live-chat schema DB", () => {
  it("live-chat TC-182: index và unique đúng thiết kế", async () => {
    const conv = await indexesOf("chat_conversations");
    const has = (cols: string, unique = false) =>
      expect(
        conv.some((i) => i.cols === cols && i.unique === unique),
        cols,
      ).toBe(true);
    has("customer_id,created_at");
    has("venue_id");
    has("venue_id,status,last_message_at");
    has("status,last_message_at");
    has("status,closed_at");
    has("open_customer_id", true);
    const msgs = await indexesOf("chat_messages");
    expect(msgs.some((i) => i.cols === "sender_id,client_msg_id" && i.unique)).toBe(true);
    expect(msgs.some((i) => i.cols === "conversation_id,id")).toBe(true);
    expect(msgs.some((i) => i.cols === "created_at")).toBe(true);
  });

  it("live-chat TC-182: khoá ngoại chỉ có customer_id, venue_id, conversation_id (CASCADE); không FK ở sender_id / closed_by_id / last_message_id", async () => {
    const fks = await prisma.$queryRaw<
      { tableName: string; col: string; refTable: string; del: string }[]
    >(Prisma.sql`
      SELECT k.table_name AS tableName, k.column_name AS col, k.referenced_table_name AS refTable,
             r.delete_rule AS del
      FROM information_schema.key_column_usage k
      JOIN information_schema.referential_constraints r
        ON r.constraint_name = k.constraint_name AND r.constraint_schema = k.constraint_schema
      WHERE k.table_schema = DATABASE() AND k.table_name IN ('chat_conversations', 'chat_messages')
        AND k.referenced_table_name IS NOT NULL`);
    const cols = fks.map((f) => `${f.tableName}.${f.col}`).sort();
    expect(cols).toEqual([
      "chat_conversations.customer_id",
      "chat_conversations.venue_id",
      "chat_messages.conversation_id",
    ]);
    expect(fks.find((f) => f.col === "conversation_id")?.del).toBe("CASCADE");
  });

  it("live-chat TC-183: nhiều open_customer_id NULL được; 2 cuộc mở cùng khách → lỗi unique", async () => {
    const k = await createCustomer();
    await mkConv({ customerId: k.user.id, venueId: w.A.id, status: "CLOSED" });
    await mkConv({ customerId: k.user.id, venueId: w.A.id, status: "CLOSED" });
    await mkConv({ customerId: k.user.id, venueId: w.C.id });
    await expect(mkConv({ customerId: k.user.id, venueId: w.A.id })).rejects.toMatchObject({
      code: "P2002",
    });
  });

  it("live-chat TC-184: body SUMMARY 5×200+4 ký tự và tin 1000 ký tự vừa VARCHAR(1024), không bị cắt", async () => {
    const k = await createCustomer();
    const summary = Array.from({ length: 5 }, () => "á".repeat(200));
    const res = await createConv(k.cookie, w.A.id, {
      summary,
      text: "ệ".repeat(1000),
      clientMsgId: newId(),
    });
    expect(res.status).toBe(201);
    const msgs = await prisma.chatMessage.findMany({
      where: { conversationId: res.body.data.conversation.id },
      orderBy: { id: "asc" },
    });
    expect(msgs[0]?.body).toHaveLength(1004);
    expect(msgs[1]?.body).toHaveLength(1000);
  });
});
