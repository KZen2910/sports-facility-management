import { listVenuesQuery, type VenueStatusFilter } from "@/lib/validation/venues";

// Tham số danh sách cụm sân trên URL (BR-12).

export type VenueListState = { q: string; status: VenueStatusFilter; page: number };

type SearchParamsLike = { get(name: string): string | null };

/**
 * Đọc bộ lọc danh sách cụm sân từ URL. Giá trị sai (người dùng sửa tay URL) thì dùng mặc định
 * của riêng ô đó, không báo lỗi: "Tất cả", trang 1, không tìm.
 */
export function readVenueListState(params: SearchParamsLike): VenueListState {
  const { shape } = listVenuesQuery;
  const read = <T>(
    schema: { safeParse(v: unknown): { success: boolean; data?: T } },
    key: string,
  ) => {
    const result = schema.safeParse(params.get(key) ?? undefined);
    return result.success ? result.data : undefined;
  };
  return {
    q: read(shape.q, "q") ?? "",
    status: read(shape.status, "status") ?? "all",
    page: read(shape.page, "page") ?? 1,
  };
}

/** Chuỗi query của danh sách cụm sân, bỏ giá trị mặc định cho URL gọn. */
export function venueListSearch(state: Partial<VenueListState> & { tab?: "sports" }): string {
  const search = new URLSearchParams();
  if (state.tab) search.set("tab", state.tab);
  if (state.q) search.set("q", state.q);
  if (state.status && state.status !== "all") search.set("status", state.status);
  if (state.page && state.page > 1) search.set("page", String(state.page));
  const text = search.toString();
  return text ? `?${text}` : "";
}
