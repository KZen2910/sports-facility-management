// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { expenseKeys } from "@/features/admin-expenses/api";
import { startSession } from "@/features/auth/hooks";
import type { CurrentUser } from "@/features/auth/types";
import { ANALYTICS_KEY, analyticsKeys } from "./api";

// admin-analytics TC-1244, TC-1245 (design 4.3): query key theo từng khối, đổi tài khoản xoá khoá
const range = { from: "2026-11-01", to: "2026-11-30", venueId: 2, sportId: null };

describe("query key (TC-1244)", () => {
  it("đúng dạng design 4.3; group / compare chỉ nằm ở A2 và A5", () => {
    expect(analyticsKeys.summary(range)).toEqual([
      "admin-analytics",
      "summary",
      { from: "2026-11-01", to: "2026-11-30", venueId: 2, sportId: null },
    ]);
    expect(analyticsKeys.timeseries({ ...range, group: "week", compare: true })[2]).toEqual({
      ...range,
      group: "week",
      compare: true,
    });
    expect(analyticsKeys.customers({ ...range, group: "week" })[2]).toEqual({
      ...range,
      group: "week",
    });
    for (const key of [
      analyticsKeys.summary(range),
      analyticsKeys.breakdown(range),
      analyticsKeys.occupancy(range),
    ]) {
      expect(key[2]).not.toHaveProperty("group");
      expect(key[2]).not.toHaveProperty("compare");
    }
  });

  it("đổi độ chia chỉ đổi key của A2 và A5", () => {
    const week = { ...range, group: "week" as const, compare: true };
    const month = { ...week, group: "month" as const };
    expect(analyticsKeys.timeseries(week)).not.toEqual(analyticsKeys.timeseries(month));
    expect(analyticsKeys.summary(range)).toEqual(analyticsKeys.summary({ ...range }));
  });
});

describe("startSession xoá khoá thống kê (TC-1245)", () => {
  it("['admin-analytics'] và ['admin-expenses'] bị xoá, ['me'] được giữ (không lộ số liệu tài khoản trước)", () => {
    const client = new QueryClient();
    client.setQueryData(analyticsKeys.summary(range), { data: "secret" });
    client.setQueryData(expenseKeys.list("2026-12", null), { data: "secret" });
    client.setQueryData(["me"], { id: 1 });
    startSession(client, { id: 2, role: "ADMIN" } as unknown as CurrentUser);
    expect(client.getQueryData(analyticsKeys.summary(range))).toBeUndefined();
    expect(client.getQueryData(expenseKeys.list("2026-12", null))).toBeUndefined();
    expect(client.getQueryCache().findAll({ queryKey: ANALYTICS_KEY })).toHaveLength(0);
    expect(client.getQueryData(["me"])).toEqual({ id: 2, role: "ADMIN" });
  });
});
