import { describe, expect, it } from "vitest";
import { askSchema, emptyBody, proposalIdParam } from "./ai.schema";

// TC-096 (phần Zod): giới hạn tin nhắn. Phần HTTP (400, không gọi mô hình) nằm ở ai.ask.int.test.ts.
const user = (text: string) => ({ role: "user" as const, text });
const bot = (text: string) => ({ role: "assistant" as const, text });
const ok = (messages: unknown) => askSchema.safeParse({ messages }).success;

describe("TC-096 askSchema", () => {
  it("0 tin và 11 tin → lỗi; 1 và 10 tin → OK", () => {
    expect(ok([])).toBe(false);
    expect(ok([user("a")])).toBe(true);
    const ten = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? bot("x") : user("y")));
    expect(ok([...ten.slice(0, 9), user("hỏi")])).toBe(true);
    expect(ok(Array.from({ length: 11 }, () => user("a")))).toBe(false);
  });

  it("tin user: rỗng / chỉ khoảng trắng lỗi; 200 ký tự OK; 201 lỗi", () => {
    expect(ok([user("")])).toBe(false);
    expect(ok([user("   \n ")])).toBe(false);
    expect(ok([user("a".repeat(200))])).toBe(true);
    expect(ok([user("a".repeat(201))])).toBe(false);
  });

  it("đếm sau NFC + trim: 200 chữ Việt dạng tổ hợp (NFD) vẫn là 200 ký tự", () => {
    const nfd = "ệ".normalize("NFD"); // 3 mã
    expect(nfd.length).toBe(3);
    expect(ok([user(nfd.repeat(200))])).toBe(true);
    expect(ok([user(nfd.repeat(201))])).toBe(false);
    expect(ok([user(`  ${"a".repeat(200)}  `)])).toBe(true);
  });

  it("chuẩn hoá NFC và cắt khoảng trắng trong dữ liệu trả ra", () => {
    const r = askSchema.parse({ messages: [user(`  ${"ệ".normalize("NFD")}  `)] });
    expect(r.messages[0]?.text).toBe("ệ".normalize("NFC"));
  });

  it("tin cuối phải là user", () => {
    expect(ok([user("a"), bot("b")])).toBe(false);
    expect(ok([bot("b"), user("a")])).toBe(true);
  });

  it("tin assistant: tối đa 1000 ký tự", () => {
    expect(ok([bot("a".repeat(1000)), user("a")])).toBe(true);
    expect(ok([bot("a".repeat(1001)), user("a")])).toBe(false);
    expect(ok([bot(""), user("a")])).toBe(false);
  });

  it("strictObject: trường lạ (userId, role, now) bị từ chối ở mọi cấp", () => {
    expect(askSchema.safeParse({ messages: [user("a")], userId: 1 }).success).toBe(false);
    expect(askSchema.safeParse({ messages: [user("a")], role: "ADMIN" }).success).toBe(false);
    expect(askSchema.safeParse({ messages: [user("a")], now: "2026-01-01" }).success).toBe(false);
    expect(askSchema.safeParse({ messages: [{ ...user("a"), userId: 2 }] }).success).toBe(false);
    expect(ok([{ role: "system", text: "a" }])).toBe(false);
    expect(ok([{ role: "user", text: 5 }])).toBe(false);
  });

  it("TC-052 :id phải là UUID; body rỗng cho phép (undefined → {}), trường lạ bị từ chối", () => {
    expect(proposalIdParam.safeParse({ id: "khong-phai-uuid" }).success).toBe(false);
    expect(proposalIdParam.safeParse({ id: crypto.randomUUID() }).success).toBe(true);
    expect(emptyBody.safeParse(undefined).success).toBe(true);
    expect(emptyBody.safeParse({}).success).toBe(true);
    expect(emptyBody.safeParse({ x: 1 }).success).toBe(false);
  });
});
