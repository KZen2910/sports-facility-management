import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SEASONS } from "@/lib/seasonal-theme";

const publicApiGet = vi.hoisted(() => vi.fn());
vi.mock("@/features/browse/server", () => ({ publicApiGet }));
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

import { SEASON_TAG, getSeasonConfig, serializeSeasons } from "./server";

const noel = {
  id: "noel",
  mode: "ON",
  scope: "SITE_FX",
  start: { month: 12, day: 1 },
  end: { month: 1, day: 6 },
  priority: 1,
};

beforeEach(() => publicApiGet.mockReset());

describe("getSeasonConfig", () => {
  it("TC-339 gọi API với revalidate 60, tag, không IP, timeout 3 giây", async () => {
    publicApiGet.mockResolvedValue({ data: { themes: [noel] } });
    expect(await getSeasonConfig()).toEqual([
      noel,
      ...DEFAULT_SEASONS.filter((c) => c.id === "tet"),
    ]);
    const [path, options] = publicApiGet.mock.calls[0];
    expect(path).toBe("/api/seasonal-themes");
    expect(options).toMatchObject({
      revalidate: 60,
      forwardClientIp: false,
      tags: [SEASON_TAG],
    });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("TC-340 lỗi mạng / 500 / sai dạng → mặc định, không ném", async () => {
    publicApiGet.mockRejectedValue(new Error("down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await getSeasonConfig()).toEqual([...DEFAULT_SEASONS]);
    publicApiGet.mockResolvedValue(null);
    expect(await getSeasonConfig()).toEqual([...DEFAULT_SEASONS]);
    publicApiGet.mockResolvedValue({ data: { themes: "x" } });
    expect(await getSeasonConfig()).toEqual([...DEFAULT_SEASONS]);
    publicApiGet.mockResolvedValue({ bad: 1 });
    expect(await getSeasonConfig()).toEqual([...DEFAULT_SEASONS]);
    // Lỗi được ghi cảnh báo phía server (chỉ loại lỗi, không có nội dung phản hồi)
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain("Error");
    warn.mockRestore();
  });

  it("serializeSeasons: không còn '<' thô (an toàn trong <script>)", () => {
    const evil = [{ ...DEFAULT_SEASONS[0], id: "a</script>" }] as never;
    const out = serializeSeasons(evil);
    expect(out).not.toContain("<");
    expect(JSON.parse(out)[0].id).toBe("a</script>");
  });

  it("TC-340 scope lạ bị bỏ, phần tử hợp lệ giữ lại", async () => {
    publicApiGet.mockResolvedValue({ data: { themes: [{ ...noel, scope: "MEGA" }, noel] } });
    expect(await getSeasonConfig()).toEqual([
      noel,
      ...DEFAULT_SEASONS.filter((c) => c.id === "tet"),
    ]);
    publicApiGet.mockResolvedValue({ data: { themes: [{ ...noel, scope: "MEGA" }] } });
    expect(await getSeasonConfig()).toEqual([...DEFAULT_SEASONS]);
  });

  it("TC-340 quá hạn 3 giây (signal huỷ) → mặc định", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    publicApiGet.mockImplementation(async (_path: string, options: { signal: AbortSignal }) => {
      if (options?.signal.aborted) throw new Error("abort");
      return { data: { themes: [noel] } };
    });
    expect(await getSeasonConfig()).toEqual([...DEFAULT_SEASONS]);
    expect(timeout).toHaveBeenCalledWith(3000);
    timeout.mockRestore();
  });

  it("TC-342 mã chủ đề độc hại bị bỏ; serialize thay < bằng \\u003c", async () => {
    const evil = { ...noel, id: "</script><script>alert(1)</script>" };
    publicApiGet.mockResolvedValue({ data: { themes: [evil, noel] } });
    const seasons = await getSeasonConfig();
    expect(seasons).toEqual([noel, ...DEFAULT_SEASONS.filter((c) => c.id === "tet")]);
    const html = serializeSeasons([{ ...noel, id: "a<b" }] as never);
    expect(html).not.toContain("<");
    expect(html).toContain("\\u003c");
  });
});
