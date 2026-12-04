// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { TOURS, getTour, type Tour } from "./config";
import { TOURS_STORAGE_KEY } from "./hint-policy";
import {
  MAX_OWNERS,
  readOwner,
  readStore,
  saveDoing,
  saveDone,
  statusOf,
  tourOwner,
} from "./progress";

const tour = getTour("book-once") as Tour;
const OWNER = "u:5";

beforeEach(() => localStorage.clear());

const stored = () => JSON.parse(localStorage.getItem(TOURS_STORAGE_KEY) ?? "null");

describe("tourOwner", () => {
  it("u:<id> hoặc guest, không có email / tên", () => {
    expect(tourOwner(7)).toBe("u:7");
    expect(tourOwner(null)).toBe("guest");
    expect(tourOwner(undefined)).toBe("guest");
  });
});

describe("đọc: dữ liệu hỏng coi như chưa có", () => {
  it.each([
    ["JSON hỏng", "{not json"],
    ["sai v", JSON.stringify({ v: 2, owners: {} })],
    ["không có owners", JSON.stringify({ v: 1 })],
    ["mảng", "[]"],
    ["null", "null"],
  ])("%s → kho rỗng", (_name, raw) => {
    localStorage.setItem(TOURS_STORAGE_KEY, raw);
    expect(readStore().owners).toEqual({});
    expect(statusOf(readOwner(OWNER), tour)).toEqual({ kind: "new" });
  });

  it("bài / bước không còn bị bỏ phần đó, phần hợp lệ giữ nguyên", () => {
    localStorage.setItem(
      TOURS_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        owners: {
          [OWNER]: {
            t: {
              "bai-cu": { s: "done", ver: 1 },
              "book-once": { s: "doing", step: "buoc-cu", ver: 1 },
              "cancel-booking": { s: "done", ver: 1 },
            },
            hints: 1,
            noHint: false,
            at: 5,
          },
        },
      }),
    );
    const data = readOwner(OWNER);
    expect(Object.keys(data.t)).toEqual(["cancel-booking"]);
    expect(data.hints).toBe(1);
  });

  it("localStorage ném lỗi: đọc không ném, ghi trả false (bài vẫn chạy, không nhớ)", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(readStore(broken).owners).toEqual({});
    expect(saveDoing(OWNER, tour, "date", undefined, broken)).toBe(false);
    expect(saveDone(OWNER, tour, broken)).toBe(false);
  });

  it("storage null (không có) → không ghi", () => {
    expect(saveDone(OWNER, tour, null)).toBe(false);
  });
});

describe("ghi và trạng thái hiển thị", () => {
  it("doing → 'Đang dở – bước k/n' theo vị trí bước", () => {
    expect(saveDoing(OWNER, tour, "start-time")).toBe(true);
    expect(statusOf(readOwner(OWNER), tour)).toEqual({
      kind: "doing",
      stepId: "start-time",
      stepNumber: 4,
      total: tour.steps.length,
    });
  });

  it("lưu kèm k/n đúng như bong bóng: danh sách hiện cùng số (bước đã bỏ đã trừ)", () => {
    saveDoing(OWNER, tour, "start-time", { k: 2, n: 4 });
    expect(statusOf(readOwner(OWNER), tour)).toEqual({
      kind: "doing",
      stepId: "start-time",
      stepNumber: 2,
      total: 4,
    });
  });

  it("k/n sai (k > n, n quá số bước, không phải số) bị bỏ, quay về vị trí trong bài", () => {
    for (const bad of [
      { k: 5, n: 3 },
      { k: 1, n: 99 },
      { k: 0, n: 3 },
      { k: "a", n: 3 },
    ]) {
      localStorage.setItem(
        TOURS_STORAGE_KEY,
        JSON.stringify({
          v: 1,
          owners: {
            [OWNER]: {
              t: { "book-once": { s: "doing", step: "start-time", ver: 1, ...bad } },
              hints: 0,
              noHint: false,
              at: 1,
            },
          },
        }),
      );
      expect(statusOf(readOwner(OWNER), tour)).toMatchObject({
        stepNumber: 4,
        total: tour.steps.length,
      });
    }
  });

  it("done → 'Đã xem'; ghi đè doing", () => {
    saveDoing(OWNER, tour, "date");
    saveDone(OWNER, tour);
    expect(statusOf(readOwner(OWNER), tour)).toEqual({ kind: "done" });
  });

  it("BR-06: đổi version → 'Đang dở' về 'Chưa xem', 'Đã xem' giữ", () => {
    saveDoing(OWNER, tour, "date");
    const bumped = { ...tour, version: tour.version + 1 };
    expect(statusOf(readOwner(OWNER), bumped)).toEqual({ kind: "new" });
    saveDone(OWNER, tour);
    expect(statusOf(readOwner(OWNER), bumped)).toEqual({ kind: "done" });
  });

  it("chỉ lưu mã bài, mã bước, số đếm (không dữ liệu cá nhân)", () => {
    saveDoing(OWNER, tour, "date");
    const text = localStorage.getItem(TOURS_STORAGE_KEY) ?? "";
    expect(text).not.toMatch(/@|email|name|phone/i);
    expect(Object.keys(stored().owners[OWNER]).sort()).toEqual(["at", "hints", "noHint", "t"]);
  });

  it("giữ tối đa 5 chủ: bỏ chủ có `at` cũ nhất", () => {
    for (let i = 1; i <= MAX_OWNERS + 2; i++) {
      saveDone(`u:${i}`, tour);
      const data = stored();
      data.owners[`u:${i}`].at = i; // thời điểm giả, tăng dần
      localStorage.setItem(TOURS_STORAGE_KEY, JSON.stringify(data));
    }
    const owners = Object.keys(readStore().owners);
    expect(owners).toHaveLength(MAX_OWNERS);
    expect(owners).not.toContain("u:1");
    expect(owners).toContain(`u:${MAX_OWNERS + 2}`);
  });

  it("mỗi bài trong cấu hình lưu / đọc được", () => {
    for (const t of TOURS as readonly Tour[]) {
      saveDoing(OWNER, t, t.steps[1].id);
      expect(statusOf(readOwner(OWNER), t).kind).toBe("doing");
    }
  });
});
