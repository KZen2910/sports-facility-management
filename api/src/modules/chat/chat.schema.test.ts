import { describe, expect, it } from "vitest";
import {
  clientMsgId,
  createConversationSchema,
  customerHistoryQuerySchema,
  emptyBodySchema,
  inboxQuerySchema,
  messageText,
  messagesQuerySchema,
  readSchema,
  sendMessageSchema,
} from "./chat.schema";

// live-chat: schema Zod (TC-029, 040, 057..064, 097, 112, 113, 117)
const ok = (text: unknown) => messageText.safeParse(text);
const UUID = "3f2b8c1e-9d4a-4e6b-8a1c-2b7d5e9f0a13";

describe("live-chat schema tin nhắn", () => {
  it("live-chat TC-057: đếm UTF-16 – 500 emoji (1000 đơn vị) ok, 501 emoji → lỗi", () => {
    expect(ok("😀".repeat(500)).success).toBe(true);
    expect(ok("😀".repeat(501)).success).toBe(false);
    expect(ok("a".repeat(1000)).success).toBe(true);
    expect(ok("a".repeat(1001)).success).toBe(false);
  });

  it("live-chat TC-058, TC-063: rỗng / chỉ khoảng trắng / NBSP / sai kiểu → lỗi", () => {
    for (const v of ["", "   ", "\n\n", "\t", " ", 5, null, undefined, [], {}]) {
      expect(ok(v).success, JSON.stringify(v)).toBe(false);
    }
  });

  it("live-chat TC-059: trim hai đầu, giữ khoảng trắng giữa, độ dài tính sau trim", () => {
    expect(ok("   Hai   ").data).toBe("Hai");
    expect(ok("a   b").data).toBe("a   b");
    expect(ok(`a${" ".repeat(1000)}`).data).toBe("a");
  });

  it("live-chat TC-060: bỏ \\r, gộp tối đa 3 dòng trống liên tiếp, giữ xuống dòng đơn", () => {
    expect(ok("a\r\nb").data).toBe("a\nb");
    expect(ok("a\n\n\n\n\n\n\nb").data).toBe("a\n\n\n\nb");
    expect(ok("a\n\nb").data).toBe("a\n\nb");
  });

  it("live-chat TC-061: ký tự điều khiển bị từ chối, \\t và \\n hợp lệ", () => {
    for (const c of ["\u0000", "\u0007", "\u001b", "\u007f", "\u0085"]) {
      expect(ok(`a${c}b`).success, JSON.stringify(c)).toBe(false);
    }
    expect(ok("a\tb\nc").success).toBe(true);
  });

  it("live-chat TC-062: NFD được chuẩn hoá NFC", () => {
    const nfd = "é";
    expect(ok(nfd).data).toBe("é");
    expect(ok(nfd).data).toHaveLength(1);
  });

  it("live-chat TC-064: clientMsgId chỉ nhận UUID v4 chữ thường", () => {
    expect(clientMsgId.safeParse(UUID).success).toBe(true);
    for (const v of [
      "abc",
      "",
      undefined,
      "c232ab00-9414-11ec-b3c8-9f6bdeced846", // v1
      UUID.toUpperCase(),
    ]) {
      expect(clientMsgId.safeParse(v).success, String(v)).toBe(false);
    }
  });

  it("live-chat TC-029: tóm tắt tối đa 5 câu × 200 ký tự, câu rỗng bị từ chối", () => {
    const base = { venueId: 1, text: "Xin chào", clientMsgId: UUID };
    const parse = (summary: unknown) => createConversationSchema.safeParse({ ...base, summary });
    expect(parse(Array.from({ length: 5 }, () => "a".repeat(200))).success).toBe(true);
    expect(parse(Array.from({ length: 6 }, () => "a")).success).toBe(false);
    expect(parse(["a".repeat(201)]).success).toBe(false);
    expect(parse([""]).success).toBe(false);
    expect(parse(["   "]).success).toBe(false);
    expect(parse([]).success).toBe(true);
    expect(parse(undefined).success).toBe(true);
    expect(parse(["a\nb"]).data?.summary).toEqual(["a b"]);
  });

  it("live-chat TC-040: venueId sai → lỗi", () => {
    for (const venueId of [0, -1, "abc", 1.5, undefined, null]) {
      expect(
        createConversationSchema.safeParse({ venueId, text: "x", clientMsgId: UUID }).success,
        String(venueId),
      ).toBe(false);
    }
  });

  it("live-chat: strict – trường lạ bị từ chối ở mọi body", () => {
    expect(sendMessageSchema.safeParse({ text: "x", clientMsgId: UUID, senderId: 1 }).success).toBe(
      false,
    );
    expect(
      createConversationSchema.safeParse({
        venueId: 1,
        text: "x",
        clientMsgId: UUID,
        status: "CLOSED",
      }).success,
    ).toBe(false);
    expect(readSchema.safeParse({ upToId: 1, side: "staff" }).success).toBe(false);
  });

  it("live-chat TC-097: read upToId phải là số nguyên dương", () => {
    for (const upToId of [0, -1, "x", undefined]) {
      expect(readSchema.safeParse({ upToId }).success, String(upToId)).toBe(false);
    }
    expect(readSchema.safeParse({ upToId: "5" }).data).toEqual({ upToId: 5 });
  });

  it("live-chat TC-112: body typing / close chỉ nhận rỗng (undefined coi như {})", () => {
    expect(emptyBodySchema.safeParse(undefined).success).toBe(true);
    expect(emptyBodySchema.safeParse({}).success).toBe(true);
    expect(emptyBodySchema.safeParse({ typing: true }).success).toBe(false);
  });

  it("live-chat TC-113: query tin – mặc định 30, limit 1..50, before dương", () => {
    expect(messagesQuerySchema.parse({})).toEqual({ limit: 30 });
    expect(messagesQuerySchema.parse({ limit: "50", before: "9" })).toEqual({
      limit: 50,
      before: 9,
    });
    for (const q of [{ limit: "51" }, { limit: "0" }, { limit: "abc" }, { before: "-1" }]) {
      expect(messagesQuerySchema.safeParse(q).success, JSON.stringify(q)).toBe(false);
    }
  });

  it("live-chat TC-117: query Hộp thư – status mặc định OPEN, page sai / status lạ → lỗi", () => {
    expect(inboxQuerySchema.parse({})).toEqual({ status: "OPEN", page: 1 });
    expect(inboxQuerySchema.parse({ status: "CLOSED", page: "2", venueId: "3" })).toEqual({
      status: "CLOSED",
      page: 2,
      venueId: 3,
    });
    for (const q of [{ page: "0" }, { page: "-1" }, { page: "abc" }, { status: "XYZ" }]) {
      expect(inboxQuerySchema.safeParse(q).success, JSON.stringify(q)).toBe(false);
    }
  });

  it("live-chat TC-130: cursor lịch sử phải dương", () => {
    expect(customerHistoryQuerySchema.safeParse({ cursor: "-1" }).success).toBe(false);
    expect(customerHistoryQuerySchema.safeParse({ cursor: "abc" }).success).toBe(false);
    expect(customerHistoryQuerySchema.parse({ cursor: "7" })).toEqual({ cursor: 7 });
  });
});
