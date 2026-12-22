import { beforeEach, describe, expect, it, vi } from "vitest";

// Memo trong một lượt render (liên quan TC-341, phạm vi hẹp): một lượt render gọi getSeasonConfig nhiều lần (layout + trang) chỉ được tạo
// 1 request tới API. `cache` của React chỉ có hiệu lực trong ngữ cảnh Server Component nên ở đây giả lập
// đúng hợp đồng của nó: hàm bọc bởi `cache()` trả lại cùng một kết quả trong cùng một "request"; qua
// request mới (xoá bộ nhớ) thì gọi lại. Khẳng định: getSeasonConfig PHẢI được bọc bởi `cache`.
// KHÔNG kiểm data cache 60 giây của Next (xem ADR-0025, phần hệ quả): file này chỉ chứng minh memo trong
// một lượt render, bằng mock.

const publicApiGet = vi.hoisted(() => vi.fn());
const wrapped = vi.hoisted(() => ({ calls: 0 }));
let requestMemo = new Map<unknown, unknown>();

vi.mock("@/features/browse/server", () => ({ publicApiGet }));
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <A extends unknown[], R>(fn: (...args: A) => R) => {
    wrapped.calls += 1;
    return (...args: A): R => {
      if (!requestMemo.has(fn)) requestMemo.set(fn, fn(...args));
      return requestMemo.get(fn) as R;
    };
  },
}));

import { DEFAULT_SEASONS } from "@/lib/seasonal-theme";
import { getSeasonConfig } from "./server";

const noel = {
  id: "noel",
  mode: "AUTO",
  scope: "SITE",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 6 },
  priority: 1,
};

beforeEach(() => {
  publicApiGet.mockReset();
  publicApiGet.mockResolvedValue({ data: { themes: [noel] } });
  requestMemo = new Map();
});

describe("getSeasonConfig: memo trong một lượt render", () => {
  it("memo một lượt render: được bọc bởi React cache (tại lúc nạp module)", () => {
    expect(wrapped.calls).toBe(1);
  });

  it("memo một lượt render: gọi hai lần (và song song) trong cùng một lượt chỉ có 1 request tới API", async () => {
    const [a, b] = await Promise.all([getSeasonConfig(), getSeasonConfig()]);
    const c = await getSeasonConfig();
    expect(a).toEqual([noel, ...DEFAULT_SEASONS.filter((c) => c.id === "tet")]);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
    expect(publicApiGet).toHaveBeenCalledTimes(1);
  });

  it("memo một lượt render: lượt render mới (request mới) thì gọi lại API", async () => {
    await getSeasonConfig();
    requestMemo = new Map();
    await getSeasonConfig();
    expect(publicApiGet).toHaveBeenCalledTimes(2);
  });
});
