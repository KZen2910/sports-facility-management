"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { TOO_MANY_REQUESTS, apiFetch } from "@/lib/api";
import { retryUnlessClientError } from "@/lib/retry";
import type { ErrorMessages } from "@/lib/error-messages";
import type { QuickSearchResponse } from "./types";

// Gọi GET /api/quick-search (design ux-power 2.10, 4.2). Debounce 250 ms, huỷ yêu cầu cũ bằng `signal`
// của TanStack Query, chỉ gọi khi chuỗi đủ điều kiện (đỡ tốn lượt 60 / phút của tài khoản).

export const DEBOUNCE_MS = 250;
export const MAX_QUERY_LENGTH = 100;

/** Cùng cách API chuẩn hoá: NFC, gộp khoảng trắng, bỏ khoảng trắng hai đầu. */
export const normalizeQuery = (raw: string): string =>
  raw.normalize("NFC").replace(/\s+/g, " ").trim();

/** Mã đơn: `123`, `#123`, `#000123` (1–10 chữ số). */
export const CODE_PATTERN = /^#?\d{1,10}$/;

/**
 * Có gọi API không: 2–100 ký tự, hoặc là mã đơn (API chỉ nhận 1 ký tự khi đó là chữ số). 1 chữ cái chỉ
 * lọc "Trang" / "Hành động" ở trình duyệt, 0 yêu cầu.
 */
export function isSearchable(q: string): boolean {
  if (q.length > MAX_QUERY_LENGTH) return false;
  return q.length >= 2 || /^\d$/.test(q);
}

/** Số của mã đơn gõ vào ("#000123" → 123), hoặc null nếu không phải mã đơn. */
export function codeOf(q: string): number | null {
  if (!CODE_PATTERN.test(q)) return null;
  const value = Number(q.replace("#", ""));
  return Number.isSafeInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}

/** Câu thông báo riêng của khung Tìm nhanh (bảng chung xử lý mã còn lại, kể cả mất mạng). */
export const QUICK_SEARCH_ERRORS: ErrorMessages = {
  [TOO_MANY_REQUESTS]: "Bạn tìm quá nhanh, vui lòng thử lại sau ít phút",
  BAD_REQUEST: "Từ khoá tìm kiếm không hợp lệ",
};

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Kết quả kèm chuỗi đã gọi, để biết dữ liệu đang hiện (kể cả dữ liệu cũ giữ lại) thuộc về chuỗi nào. */
export type QuickSearchResult = QuickSearchResponse & { q: string };

export const quickSearchKey = (q: string) => ["quick-search", q] as const;

export function useQuickSearch(input: string) {
  const typed = normalizeQuery(input);
  // Xoá ô thì cập nhật ngay (không đợi 250 ms) để danh sách "Gần đây" hiện lại tức thì
  const debounced = useDebouncedValue(typed, typed === "" ? 0 : DEBOUNCE_MS);
  const q = typed === "" ? "" : debounced;
  const enabled = isSearchable(q);

  const query = useQuery({
    queryKey: quickSearchKey(q),
    queryFn: async ({ signal }): Promise<QuickSearchResult> => {
      const response = await apiFetch<QuickSearchResponse>(
        `/api/quick-search?q=${encodeURIComponent(q)}`,
        { signal },
      );
      return { ...response, q };
    },
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retryDelay: 400,
    // 4xx (429, 400, 403) gọi lại cũng không khác; mạng / 5xx thử lại một lần
    retry: retryUnlessClientError(1),
    // Mặc định khi mất mạng query bị "paused" (không lỗi, không dữ liệu) nên khung hiện nhầm "Không tìm
    // thấy kết quả". Cho chạy luôn để fetch thất bại thành lỗi mạng và khung hiện "Thử lại" (AC-01.5).
    networkMode: "always",
  });

  /** Đang chờ debounce hoặc đang tải kết quả của chuỗi mới (dữ liệu đang hiện là của chuỗi cũ). */
  const active = isSearchable(typed);
  const searching = active && (typed !== q || (enabled && query.isFetching));
  // Chuỗi gõ chưa đủ điều kiện (xoá bớt còn 1 chữ cái) thì bỏ kết quả cũ; còn lại giữ kết quả của chuỗi
  // trước trong lúc chờ (keepPreviousData) để danh sách không nháy
  const data = active && enabled && !query.isError ? query.data?.data : undefined;

  // Chuỗi mà kết quả đang hiện THỰC SỰ thuộc về (rỗng khi chưa có hoặc đang giữ kết quả cũ)
  const resultsFor =
    active && enabled && !query.isError && !query.isPlaceholderData && query.data ? q : "";

  return {
    q,
    /** Chuỗi mà `data` đang hiện thuộc về (khác `q` khi còn giữ kết quả cũ trong lúc tải chuỗi mới). */
    dataQ: query.data?.q ?? q,
    resultsFor,
    typed,
    enabled,
    searching,
    data,
    error: active && query.isError ? query.error : null,
    refetch: query.refetch,
  };
}
