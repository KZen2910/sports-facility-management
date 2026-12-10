// @vitest-environment jsdom
import { useQuery } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { RECENT_PREFIX } from "@/features/auth/clear-recent-search";
import { ApiError } from "@/lib/api";
import { retryUnlessClientError } from "@/lib/retry";
import { QueryProvider, clearRecentOnSessionLoss } from "./query-provider";

// ux-power review T-2 (bảo mật): "Gần đây" bị xoá khi phiên hết hạn, không chỉ khi bấm Đăng xuất.

const KEY = `${RECENT_PREFIX}7`;

beforeEach(() => localStorage.setItem(KEY, "[]"));

describe("clearRecentOnSessionLoss", () => {
  it("401 hoặc SESSION_EXPIRED → xoá Gần đây", () => {
    clearRecentOnSessionLoss(new ApiError(401, "UNAUTHORIZED", "x"));
    expect(localStorage.getItem(KEY)).toBeNull();
    localStorage.setItem(KEY, "[]");
    clearRecentOnSessionLoss(new ApiError(403, "SESSION_EXPIRED", "x"));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("lỗi khác (403, 500, mạng) → giữ nguyên", () => {
    clearRecentOnSessionLoss(new ApiError(403, "FORBIDDEN", "x"));
    clearRecentOnSessionLoss(new ApiError(500, "INTERNAL", "x"));
    clearRecentOnSessionLoss(new Error("boom"));
    expect(localStorage.getItem(KEY)).toBe("[]");
  });
});

describe("QueryProvider", () => {
  it("query nhận 401 → xoá Gần đây (nối đúng vào QueryCache)", async () => {
    function Probe() {
      useQuery({
        queryKey: ["probe"],
        queryFn: () => Promise.reject(new ApiError(401, "UNAUTHORIZED", "x")),
      });
      return null;
    }
    render(
      <QueryProvider>
        <Probe />
      </QueryProvider>,
    );
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
  });
});

describe("retryUnlessClientError", () => {
  it("4xx không thử lại; mạng / 5xx thử tới số lần cho phép", () => {
    const retry = retryUnlessClientError(2);
    expect(retry(0, new ApiError(409, "BOOKING_CONFLICT", "x"))).toBe(false);
    expect(retry(0, new ApiError(0, "NETWORK_ERROR", "x"))).toBe(true);
    expect(retry(1, new ApiError(500, "X", "x"))).toBe(true);
    expect(retry(2, new ApiError(500, "X", "x"))).toBe(false);
    expect(retryUnlessClientError(1)(1, new Error("net"))).toBe(false);
  });
});
