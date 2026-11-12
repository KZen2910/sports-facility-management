import "server-only";
import { parseVenueSearch, type RawSearchParams, type VenueSearch } from "./search-params";
import { getSports } from "./server";
import type { PublicSport } from "./types";

// Dữ liệu chung của generateMetadata và page /venues: danh sách môn (để lọc mềm `sport`) và bộ lọc đã
// lọc mềm. /api/sports lỗi → coi như không có môn (bỏ `sport`), trang vẫn tìm được.

export async function loadVenueSearch(
  params: RawSearchParams,
): Promise<{ sports: PublicSport[]; search: VenueSearch }> {
  let sports: PublicSport[] = [];
  try {
    sports = await getSports();
  } catch {
    sports = [];
  }
  const search = parseVenueSearch(params, { sportIds: sports.map((s) => s.id) });
  return { sports, search };
}
