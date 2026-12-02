import { describe, expect, it } from "vitest";
import {
  initialThread,
  mergeMessages,
  seenMessageId,
  threadReducer,
  type ThreadAction,
  type ThreadState,
} from "./messages-reducer";
import type { ChatMessage } from "./types";

// live-chat TC-194..TC-197 (+ TC-215): gộp tin theo id, thay tin đang gửi theo clientMsgId, sắp theo id.

const msg = (id: number, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  conversationId: 1,
  kind: "TEXT",
  text: `tin ${id}`,
  sender: { id: 5, name: "An", role: "CUSTOMER" },
  clientMsgId: null,
  createdAt: "2026-12-01T03:00:00.000Z",
  ...over,
});

const run = (actions: ThreadAction[], start: ThreadState = initialThread) =>
  actions.reduce(threadReducer, start);

const page = (messages: ChatMessage[], hasMore = false, nextBefore: number | null = null) => ({
  type: "LOAD_LATEST" as const,
  messages,
  hasMore,
  nextBefore,
});

describe("messages-reducer", () => {
  it("TC-194: tin trùng id chỉ còn một, sắp tăng theo id", () => {
    const merged = mergeMessages([msg(3), msg(1)], [msg(2), msg(3, { text: "mới" })]);
    expect(merged.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(merged[2].text).toBe("mới");
  });

  it("TC-194: tin đang gửi được thay bằng tin thật khi 201 về (SEND_OK)", () => {
    const state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      { type: "SEND_OK", message: msg(10, { clientMsgId: "c1" }) },
    ]);
    expect(state.pending).toEqual([]);
    expect(state.messages.map((m) => m.id)).toEqual([10]);
  });

  it("TC-194 / TC-196: SSE tới TRƯỚC khi POST trả về vẫn chỉ một bong bóng", () => {
    const real = msg(10, { clientMsgId: "c1" });
    const state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      { type: "RECEIVE", message: real },
      { type: "SEND_OK", message: real },
    ]);
    expect(state.pending).toEqual([]);
    expect(state.messages).toHaveLength(1);
  });

  it("TC-196: POST về trước, SSE của chính mình tới sau cũng không nhân đôi", () => {
    const real = msg(10, { clientMsgId: "c1" });
    const state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      { type: "SEND_OK", message: real },
      { type: "RECEIVE", message: real },
    ]);
    expect(state.messages).toHaveLength(1);
    expect(state.pending).toHaveLength(0);
  });

  it("TC-195: gửi lỗi giữ nội dung; thử lại dùng lại CÙNG clientMsgId; thành công thì không có hai tin", () => {
    let state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      { type: "SEND_FAIL", clientMsgId: "c1" },
    ]);
    expect(state.pending).toEqual([
      { clientMsgId: "c1", text: "hi", createdAt: "x", failed: true },
    ]);
    state = run([{ type: "SEND_RETRY", clientMsgId: "c1" }], state);
    expect(state.pending[0].failed).toBe(false);
    expect(state.pending).toHaveLength(1);
    state = run([{ type: "SEND_OK", message: msg(11, { clientMsgId: "c1" }) }], state);
    expect(state.pending).toHaveLength(0);
    expect(state.messages).toHaveLength(1);
  });

  it("gửi hai lần cùng clientMsgId (SEND_START lặp) không tạo hai tin đang gửi", () => {
    const state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
    ]);
    expect(state.pending).toHaveLength(1);
  });

  it("SEND_DROP bỏ tin đang gửi (bị từ chối)", () => {
    const state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      { type: "SEND_DROP", clientMsgId: "c1" },
    ]);
    expect(state.pending).toEqual([]);
  });

  it("TC-197: nối lại, nhận bù tin trùng với tin đã có: khử trùng, thứ tự đúng", () => {
    const state = run([
      page([msg(1), msg(2), msg(3)]),
      { type: "RECEIVE", message: msg(3) },
      { type: "RECEIVE", message: msg(5) },
      { type: "RECEIVE", message: msg(4) },
      { type: "RECEIVE", message: msg(5) },
    ]);
    expect(state.messages.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("tải tin cũ ghép vào đầu, cập nhật hasMore / nextBefore", () => {
    const state = run([
      page([msg(31), msg(32)], true, 31),
      { type: "LOAD_OLDER", messages: [msg(29), msg(30)], hasMore: false, nextBefore: null },
    ]);
    expect(state.messages.map((m) => m.id)).toEqual([29, 30, 31, 32]);
    expect(state.hasMore).toBe(false);
    expect(state.nextBefore).toBeNull();
  });

  it("tải lại trang mới nhất sau khi đã nạp tin cũ: giữ hasMore của tin cũ", () => {
    const state = run([
      page([msg(31), msg(32)], true, 31),
      { type: "LOAD_OLDER", messages: [msg(1), msg(2)], hasMore: true, nextBefore: 1 },
      page([msg(31), msg(32), msg(33)], true, 31),
    ]);
    expect(state.messages.map((m) => m.id)).toEqual([1, 2, 31, 32, 33]);
    expect(state.nextBefore).toBe(1);
  });

  it("tải lại sau khi lỡ hơn một trang: bỏ tin cũ có khoảng trống, giữ trang mới", () => {
    const state = run([page([msg(1), msg(2)]), page([msg(100), msg(101)], true, 100)]);
    expect(state.messages.map((m) => m.id)).toEqual([100, 101]);
    expect(state.hasMore).toBe(true);
    expect(state.nextBefore).toBe(100);
  });

  it("trang mới nhất đã gồm hết (hasMore false) thì hasMore về false", () => {
    const state = run([page([msg(5)], true, 5), page([msg(5), msg(6)], false, null)]);
    expect(state.hasMore).toBe(false);
  });

  it("LOAD_LATEST gỡ tin đang gửi đã có bản thật", () => {
    const state = run([
      { type: "SEND_START", clientMsgId: "c1", text: "hi", createdAt: "x" },
      page([msg(7, { clientMsgId: "c1" })]),
    ]);
    expect(state.pending).toEqual([]);
  });

  it("RESET về trạng thái đầu", () => {
    expect(run([page([msg(1)]), { type: "RESET" }])).toEqual(initialThread);
  });
});

describe("seenMessageId (TC-215)", () => {
  const customer = (m: ChatMessage) => m.sender?.role === "CUSTOMER";
  const staffMsg = (id: number) => msg(id, { sender: { name: "Lan", role: "STAFF" } });

  it("hiện 'Đã xem' ở tin cuối của mình khi bên kia đã đọc tới đó", () => {
    expect(seenMessageId([msg(1), staffMsg(2), msg(3)], customer, 3)).toBe(3);
    expect(seenMessageId([msg(1), staffMsg(2), msg(3)], customer, 5)).toBe(3);
  });

  it("không hiện khi mốc đọc nhỏ hơn id tin cuối", () => {
    expect(seenMessageId([msg(1), msg(3)], customer, 2)).toBeNull();
  });

  it("chỉ ở tin cuối: tin cũ đã đọc không hiện", () => {
    expect(seenMessageId([msg(1), msg(3)], customer, 3)).toBe(3);
    expect(seenMessageId([msg(1), msg(3)], customer, 1)).toBeNull();
  });

  it("bỏ qua tin hệ thống và tóm tắt; không có tin của mình thì null", () => {
    expect(seenMessageId([msg(1, { kind: "SUMMARY" }), staffMsg(2)], customer, 9)).toBeNull();
    expect(seenMessageId([msg(1), msg(2, { kind: "SYSTEM", sender: null })], customer, 9)).toBe(1);
  });
});
