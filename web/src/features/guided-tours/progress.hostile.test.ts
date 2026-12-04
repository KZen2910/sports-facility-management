// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { getTour, type Tour } from "./config";
import { TOURS_STORAGE_KEY } from "./hint-policy";
import { readOwner, readStore, saveDone, statusOf } from "./progress";

// QA bổ sung (guided-tours TC-E04, TC-E09, TC-O04): dữ liệu localStorage bị sửa tay / hỏng không được làm
// bộ chạy ném lỗi, ô nhiễm prototype, hay lộ sang chủ khác.

const tour = getTour("book-once") as Tour;
const put = (value: string) => localStorage.setItem(TOURS_STORAGE_KEY, value);

beforeEach(() => localStorage.clear());

describe("guided-tours TC-E04: dữ liệu hỏng → kho rỗng, không ném", () => {
  it.each([
    ["JSON cụt", "{"],
    ["null", "null"],
    ["mảng", "[]"],
    ["số", "42"],
    ["sai phiên bản", '{"v":2,"owners":{}}'],
    ["owners là mảng", '{"v":1,"owners":[]}'],
    ["owners là chuỗi", '{"v":1,"owners":"x"}'],
    ["t là mảng", '{"v":1,"owners":{"u:1":{"t":[],"hints":0}}}'],
  ])("%s", (_name, raw) => {
    put(raw);
    expect(() => readStore()).not.toThrow();
    expect(readStore().owners).toEqual({});
    expect(readOwner("u:1").hints).toBe(0);
  });

  it("giá trị lạ trong một chủ: hints âm / quá lớn / sai kiểu, s lạ, ver chuỗi", () => {
    put(
      JSON.stringify({
        v: 1,
        owners: {
          "u:1": {
            t: { "book-once": { s: "xx", ver: 1 }, "cancel-booking": { s: "done", ver: "1" } },
            hints: -5,
            noHint: "yes",
            at: "x",
          },
        },
      }),
    );
    const owner = readOwner("u:1");
    expect(owner.t).toEqual({});
    expect(owner.hints).toBe(0);
    expect(owner.noHint).toBe(false);
    expect(owner.at).toBe(0);
  });
});

describe("guided-tours TC-E09 / TC-O04: dữ liệu bị sửa tay", () => {
  it("khoá __proto__ / constructor không ô nhiễm prototype", () => {
    put(
      '{"v":1,"owners":{"__proto__":{"t":{},"polluted":true},"u:1":{"t":{"__proto__":{"s":"done","ver":1},"constructor":{"s":"done","ver":1}},"hints":0}}}',
    );
    expect(() => readStore()).not.toThrow();
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(({} as Record<string, unknown>)["s"]).toBeUndefined();
    expect(readOwner("u:1").t).toEqual({});
  });

  it("chuỗi 5 MB không ném lỗi", () => {
    // jsdom giới hạn 5 MB nên dùng Storage giả trả chuỗi lớn
    const big = { getItem: () => "x".repeat(5 * 1024 * 1024) } as unknown as Storage;
    expect(() => readStore(big)).not.toThrow();
    expect(readStore(big).owners).toEqual({});
  });

  it("step chứa HTML không còn trong bài → bỏ; chủ khác không ảnh hưởng chủ hiện tại", () => {
    put(
      JSON.stringify({
        v: 1,
        owners: {
          "u:999": { t: { "book-once": { s: "done", ver: 1 } }, hints: 9, noHint: true, at: 1 },
          "u:1": {
            t: { "book-once": { s: "doing", step: "<img src=x onerror=alert(1)>", ver: 1 } },
            hints: 0,
            noHint: false,
            at: 2,
          },
        },
      }),
    );
    expect(statusOf(readOwner("u:1"), tour)).toEqual({ kind: "new" });
    expect(statusOf(readOwner("u:2"), tour)).toEqual({ kind: "new" });
    expect(statusOf(readOwner("u:999"), tour)).toEqual({ kind: "done" });
  });

  it("ghi đè dữ liệu hỏng bằng dữ liệu hợp lệ (Câu hỏi 3a)", () => {
    put("{");
    expect(saveDone("u:1", tour)).toBe(true);
    expect(statusOf(readOwner("u:1"), tour)).toEqual({ kind: "done" });
  });
});
