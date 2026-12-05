// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOURS_STORAGE_KEY, hintEligible, parseHintOwner } from "./hint-policy";
import { countHint, setNoHint } from "./hint-store";

const OWNER = "u:6";
const raw = () => localStorage.getItem(TOURS_STORAGE_KEY);
beforeEach(() => localStorage.clear());

describe("hint-store (ghi trên JSON thô, không kéo config)", () => {
  it("countHint tối đa 2 lần; hết 2 lần thì không còn đủ điều kiện gợi ý", () => {
    countHint(OWNER);
    expect(parseHintOwner(raw(), OWNER)?.hints).toBe(1);
    expect(hintEligible(raw(), OWNER)).toBe(true);
    countHint(OWNER);
    countHint(OWNER);
    expect(parseHintOwner(raw(), OWNER)?.hints).toBe(2);
    expect(hintEligible(raw(), OWNER)).toBe(false);
  });

  it("setNoHint đặt cờ", () => {
    setNoHint(OWNER);
    expect(parseHintOwner(raw(), OWNER)?.noHint).toBe(true);
  });

  it("giữ nguyên tiến độ bài và chủ khác", () => {
    localStorage.setItem(
      TOURS_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        owners: {
          [OWNER]: { t: { "book-once": { s: "done", ver: 1 } }, hints: 0, noHint: false, at: 1 },
          "u:9": { t: {}, hints: 1, noHint: false, at: 2 },
        },
      }),
    );
    countHint(OWNER);
    const data = JSON.parse(raw() ?? "{}");
    expect(data.owners[OWNER].t).toEqual({ "book-once": { s: "done", ver: 1 } });
    expect(data.owners["u:9"].hints).toBe(1);
  });

  it("dữ liệu hỏng / sai phiên bản → ghi đè bằng kho mới", () => {
    localStorage.setItem(TOURS_STORAGE_KEY, "{hỏng");
    expect(setNoHint(OWNER)).toBe(true);
    expect(parseHintOwner(raw(), OWNER)?.noHint).toBe(true);
    localStorage.setItem(TOURS_STORAGE_KEY, JSON.stringify({ v: 7, owners: {} }));
    countHint(OWNER);
    expect(JSON.parse(raw() ?? "{}").v).toBe(1);
  });

  it("storage lỗi: trả false, không ném", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(countHint(OWNER)).toBe(false);
    expect(setNoHint(OWNER)).toBe(false);
    vi.restoreAllMocks();
  });
});
