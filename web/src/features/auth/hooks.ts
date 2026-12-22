"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { clearChatHistory } from "@/features/chat-widget/clear-history";
import { clearHintedThisSession } from "@/features/guided-tours/hint-policy";
import { clearAllRecent } from "./clear-recent-search";
import { startChatSession } from "@/features/live-chat/unread-store";
import { apiFetch, isApiError } from "@/lib/api";
import { CONFETTI_SEEN_PREFIX, SEASON_PREVIEW_KEY, TET_LIXI_PREFIX } from "@/lib/season-keys";
import type { LoginInput, RegisterInput, ResetPasswordInput } from "@/lib/validation/auth";
import { withProfileDefaults, type CurrentUser } from "./types";

// Gọi API xác thực từ trình duyệt (qua Next rewrites, cookie httpOnly đi kèm tự động).

/**
 * Xem trước chủ đề theo mùa chỉ sống trong tab của người đang đăng nhập (Q4, AC-03.3); khoá "đã chiếu pháo giấy / lì
 * xì" theo mã đơn cũng xoá để người dùng sau trên cùng tab không biết đơn của người trước.
 */
export function clearSeasonPreview() {
  try {
    sessionStorage.removeItem(SEASON_PREVIEW_KEY);
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(CONFETTI_SEEN_PREFIX) || key.startsWith(TET_LIXI_PREFIX))
        sessionStorage.removeItem(key);
    }
  } catch {
    // sessionStorage bị chặn: không có gì để xoá
  }
}

export const ME_QUERY_KEY = ["me"] as const;

type DataResponse<T> = { data: T };

/**
 * Người đang đăng nhập; null khi chưa đăng nhập hoặc phiên đã hết (401). Không có cookie phiên thì
 * proxy.ts trả `{ data: null }` (200) thay vì để API trả 401.
 */
export async function fetchMe(): Promise<CurrentUser | null> {
  try {
    const { data } = await apiFetch<DataResponse<CurrentUser | null>>("/api/auth/me");
    return data ? withProfileDefaults(data) : null;
  } catch (error) {
    if (isApiError(error) && error.status === 401) {
      // Phiên đã hết: không để lịch sử "Gần đây" của người này lại cho người dùng sau
      clearAllRecent();
      clearSeasonPreview();
      return null;
    }
    throw error;
  }
}

/**
 * Sau khi đăng nhập / đăng ký: xoá dữ liệu của phiên trước (người khác có thể vừa dùng cùng trình
 * duyệt) rồi mới ghi người dùng mới vào ["me"].
 * Không dùng queryClient.clear(): clear() xoá cả query ["me"] mà useMe ở thanh điều hướng đang theo
 * dõi; observer vẫn giữ query cũ nên header không nhận người dùng mới cho tới lần render sau.
 * Ghi đè ["me"] ngay sau đó nên không còn dữ liệu cũ nào sót lại.
 * Chỉ giữ ĐÚNG key ["me"] (so cả độ dài): một query sau này đặt key ["me", ...] (ví dụ dữ liệu riêng
 * của người dùng) vẫn bị xoá, không lộ sang người đăng nhập sau (review bảo mật).
 */
export const isMeQueryKey = (queryKey: readonly unknown[]): boolean =>
  queryKey.length === ME_QUERY_KEY.length && queryKey[0] === ME_QUERY_KEY[0];

export function startSession(queryClient: QueryClient, user: CurrentUser) {
  queryClient.removeQueries({ predicate: (query) => !isMeQueryKey(query.queryKey) });
  // Lịch sử chat của người trước (hoặc của khách) không được sang tài khoản mới trong cùng tab
  clearChatHistory();
  // Số đếm chat của người trước bị xoá; luồng SSE đang ở trạng thái "hết phiên" thì mở lại (không cần tải trang)
  startChatSession();
  queryClient.setQueryData(ME_QUERY_KEY, user);
}

export function useMe() {
  return useQuery({ queryKey: ME_QUERY_KEY, queryFn: fetchMe });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const { data } = await apiFetch<DataResponse<CurrentUser>>("/api/auth/login", {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: (user) => startSession(queryClient, user),
  });
}

export function useRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    // phone undefined (không nhập) bị JSON.stringify bỏ đi, API lưu null.
    mutationFn: async (input: RegisterInput) => {
      const { data } = await apiFetch<DataResponse<CurrentUser>>("/api/auth/register", {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: (user) => startSession(queryClient, user),
  });
}

/**
 * Gửi mã đặt lại mật khẩu (cũng dùng cho "Gửi lại mã"). API luôn trả 202 cho mọi email đúng định dạng
 * (không lộ email có tồn tại), nên thành công không cho biết mã đã được gửi thật hay chưa.
 */
export function useRequestResetCode() {
  return useMutation({
    mutationFn: (email: string) =>
      apiFetch<DataResponse<{ accepted: true }>>("/api/auth/forgot-password", {
        method: "POST",
        json: { email },
      }),
  });
}

/**
 * Đặt lại mật khẩu bằng mã. Thành công (204): API đã thu hồi MỌI phiên kể cả phiên của trình duyệt này
 * và xoá cookie, nên bỏ người dùng khỏi cache và xoá dữ liệu riêng tư; không đăng nhập tự động.
 */
export function useResetPassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ResetPasswordInput) =>
      apiFetch<undefined>("/api/auth/reset-password", { method: "POST", json: input }),
    onSuccess: () => {
      queryClient.removeQueries({ predicate: (query) => !isMeQueryKey(query.queryKey) });
      queryClient.setQueryData(ME_QUERY_KEY, null);
      clearChatHistory();
    },
  });
}

/**
 * Đăng xuất luôn coi là thành công, kể cả lỗi mạng hoặc phiên đã hết (AC-03.3):
 * xoá toàn bộ cache rồi tải lại hẳn trang /login để không còn dữ liệu cũ trong bộ nhớ (AC-03.2).
 */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await apiFetch<undefined>("/api/auth/logout", { method: "POST" });
      } catch {
        // Bỏ qua: phía trình duyệt vẫn đăng xuất
      }
    },
    onSettled: () => {
      queryClient.clear();
      // Lịch sử chat nằm trong sessionStorage (còn sau khi tải lại trang): xoá để người sau không thấy
      clearChatHistory();
      // Gợi ý hướng dẫn lần đầu tính theo phiên: đăng nhập lại thì được gợi ý lại (tối đa 2 lần, Q2)
      clearHintedThisSession();
      // "Gần đây" của khung Tìm nhanh (ux-power BR-07): người dùng sau không thấy lịch sử của người trước
      clearAllRecent();
      clearSeasonPreview();
      // Cố ý tải lại hẳn trang (không dùng router.push) để xoá cả Router Cache của Next.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    },
  });
}
