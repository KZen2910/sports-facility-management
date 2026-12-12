"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiFetch, type ApiFetchOptions } from "@/lib/api";
import type {
  CourtInput,
  SportInput,
  VenueInput,
  VenueStatusFilter,
} from "@/lib/validation/venues";
import { isUnauthenticated } from "./errors";
import type {
  CourtItem,
  MediaStatus,
  CourtStatusResult,
  Paginated,
  SportItem,
  VenueDetail,
  VenueListItem,
  VenueStatusResult,
} from "./types";

// Hook TanStack Query cho API quản trị /api/admin/* (design 4). Quyền thật do API kiểm tra.

type DataResponse<T> = { data: T };

export type VenueListParams = {
  q: string;
  status: VenueStatusFilter;
  page: number;
  /** Mặc định 20; ô chọn cụm sân của trang bảng giá lấy 50 (pricing TL-1). */
  pageSize?: number;
};

export const adminKeys = {
  all: ["admin"] as const,
  venues: () => ["admin", "venues"] as const,
  venueList: (params: VenueListParams) => ["admin", "venues", params] as const,
  venueDetails: () => ["admin", "venue"] as const,
  venue: (id: number) => ["admin", "venue", id] as const,
  sports: () => ["admin", "sports"] as const,
  mediaStatus: () => ["admin", "media-status"] as const,
};

/**
 * Gọi API quản trị. Phiên hết hạn giữa chừng (401) → chuyển /login?next=<trang đang mở> (TC-223),
 * vẫn ném lỗi để màn hình không hiện dữ liệu cũ như thể đã lưu.
 */
export async function adminFetch<T>(path: string, options?: ApiFetchOptions): Promise<T> {
  try {
    return await apiFetch<T>(path, options);
  } catch (error) {
    if (isUnauthenticated(error) && typeof window !== "undefined") {
      const next = `${window.location.pathname}${window.location.search}`;
      // Tải lại hẳn trang (không router.push) để xoá dữ liệu quản trị còn trong bộ nhớ.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/login?next=${encodeURIComponent(next)}`);
    }
    throw error;
  }
}

const PAGE_SIZE = 20;

// ---- Cụm sân ----

export function useVenueList(params: VenueListParams) {
  return useQuery({
    queryKey: adminKeys.venueList(params),
    queryFn: ({ signal }) => {
      const search = new URLSearchParams({
        status: params.status,
        page: String(params.page),
        pageSize: String(params.pageSize ?? PAGE_SIZE),
      });
      if (params.q) search.set("q", params.q);
      return adminFetch<Paginated<VenueListItem>>(`/api/admin/venues?${search}`, { signal });
    },
    // Giữ danh sách cũ khi đổi trang / bộ lọc để không nháy skeleton
    placeholderData: (previous) => previous,
  });
}

export function useVenue(id: number, enabled = true) {
  return useQuery({
    enabled,
    queryKey: adminKeys.venue(id),
    queryFn: async ({ signal }) => {
      const { data } = await adminFetch<DataResponse<VenueDetail>>(`/api/admin/venues/${id}`, {
        signal,
      });
      return data;
    },
  });
}

/** Sau khi ghi cụm sân: cập nhật chi tiết và tải lại danh sách. */
function afterVenueSaved(queryClient: QueryClient, venue: VenueDetail) {
  queryClient.setQueryData(adminKeys.venue(venue.id), venue);
  void queryClient.invalidateQueries({ queryKey: adminKeys.venues() });
}

export function useCreateVenue() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: VenueInput) => {
      const { data } = await adminFetch<DataResponse<VenueDetail>>("/api/admin/venues", {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: (venue) => afterVenueSaved(queryClient, venue),
  });
}

export type UpdateVenueVariables = { input: VenueInput; confirmOutsideHours?: boolean };

export function useUpdateVenue(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ input, confirmOutsideHours = false }: UpdateVenueVariables) => {
      const { data } = await adminFetch<DataResponse<VenueDetail>>(`/api/admin/venues/${id}`, {
        method: "PUT",
        json: { ...input, confirmOutsideHours },
      });
      return data;
    },
    onSuccess: (venue) => afterVenueSaved(queryClient, venue),
  });
}

export function useSetVenueStatus(id: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (isActive: boolean) => {
      const { data } = await adminFetch<DataResponse<VenueStatusResult>>(
        `/api/admin/venues/${id}/status`,
        { method: "PATCH", json: { isActive } },
      );
      return data;
    },
    onSettled: () => {
      // Cờ cụm đổi → venueActive / bookable của mọi sân con đổi theo
      void queryClient.invalidateQueries({ queryKey: adminKeys.venue(id) });
      void queryClient.invalidateQueries({ queryKey: adminKeys.venues() });
    },
  });
}

// ---- Sân con ----

/** Sân con đổi → số sân con của cụm (danh sách) và của môn đổi theo. */
function afterCourtChanged(queryClient: QueryClient, venueId: number) {
  void queryClient.invalidateQueries({ queryKey: adminKeys.venue(venueId) });
  void queryClient.invalidateQueries({ queryKey: adminKeys.venues() });
  void queryClient.invalidateQueries({ queryKey: adminKeys.sports() });
}

export function useCreateCourt(venueId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CourtInput) => {
      const { data } = await adminFetch<DataResponse<CourtItem>>(
        `/api/admin/venues/${venueId}/courts`,
        { method: "POST", json: input },
      );
      return data;
    },
    onSuccess: () => afterCourtChanged(queryClient, venueId),
  });
}

export function useUpdateCourt(venueId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: CourtInput }) => {
      const { data } = await adminFetch<DataResponse<CourtItem>>(`/api/admin/courts/${id}`, {
        method: "PUT",
        json: input,
      });
      return data;
    },
    onSuccess: () => afterCourtChanged(queryClient, venueId),
  });
}

export function useSetCourtStatus(venueId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      const { data } = await adminFetch<DataResponse<CourtStatusResult>>(
        `/api/admin/courts/${id}/status`,
        { method: "PATCH", json: { isActive } },
      );
      return data;
    },
    onSettled: () => afterCourtChanged(queryClient, venueId),
  });
}

// ---- Môn ----

export function useSports() {
  return useQuery({
    queryKey: adminKeys.sports(),
    queryFn: async ({ signal }) => {
      const { data } = await adminFetch<DataResponse<SportItem[]>>("/api/admin/sports", {
        signal,
      });
      return data;
    },
  });
}

/** Môn đổi tên / trạng thái → sân con trong mọi chi tiết cụm hiện tên, trạng thái mới (AC-06.2). */
function afterSportChanged(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: adminKeys.sports() });
  void queryClient.invalidateQueries({ queryKey: adminKeys.venueDetails() });
}

export function useCreateSport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SportInput) => {
      const { data } = await adminFetch<DataResponse<SportItem>>("/api/admin/sports", {
        method: "POST",
        json: input,
      });
      return data;
    },
    onSuccess: () => afterSportChanged(queryClient),
  });
}

export function useUpdateSport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: SportInput }) => {
      const { data } = await adminFetch<DataResponse<SportItem>>(`/api/admin/sports/${id}`, {
        method: "PUT",
        json: input,
      });
      return data;
    },
    onSuccess: () => afterSportChanged(queryClient),
  });
}

export function useSetSportStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, isActive }: { id: number; isActive: boolean }) => {
      const { data } = await adminFetch<DataResponse<SportItem>>(`/api/admin/sports/${id}/status`, {
        method: "PATCH",
        json: { isActive },
      });
      return data;
    },
    onSettled: () => afterSportChanged(queryClient),
  });
}

// ---- Tải ảnh lên (media-upload design 2.2) ----

/** Tải ảnh có dùng được không (chưa cấu hình / tài khoản demo) + giới hạn file. Ít đổi: giữ 5 phút. */
export function useMediaStatus() {
  return useQuery({
    queryKey: adminKeys.mediaStatus(),
    staleTime: 5 * 60 * 1000,
    queryFn: async ({ signal }) => {
      const { data } = await adminFetch<DataResponse<MediaStatus>>("/api/admin/media/status", {
        signal,
      });
      return data;
    },
  });
}
