import { AppError, conflict } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { isRecordNotFound, isUniqueViolation } from "../../lib/prismaErrors";
import type { SportInput } from "./sport.schema";
import { publishSlots } from "../browse/slots.events";

export type SportItem = {
  id: number;
  name: string;
  isActive: boolean;
  courtCount: number;
  activeCourtCount: number;
};

const SPORT_NAME_INDEX = "sports_name_key";

export const sportNotFound = () => new AppError(404, "SPORT_NOT_FOUND", "Không tìm thấy môn");
const sportNameTaken = () => conflict("SPORT_NAME_TAKEN", "Môn này đã có");

// Đếm sân con theo môn bằng một câu groupBy (không N+1). activeCourtCount chỉ theo cờ sân con.
const courtCountsBySport = async (sportIds?: number[]) => {
  const groups = await prisma.court.groupBy({
    by: ["sportId", "isActive"],
    where: sportIds ? { sportId: { in: sportIds } } : {},
    _count: { _all: true },
  });
  const counts = new Map<number, { courtCount: number; activeCourtCount: number }>();
  for (const g of groups) {
    const c = counts.get(g.sportId) ?? { courtCount: 0, activeCourtCount: 0 };
    c.courtCount += g._count._all;
    if (g.isActive) c.activeCourtCount += g._count._all;
    counts.set(g.sportId, c);
  }
  return counts;
};

type SportRow = { id: number; name: string; isActive: boolean };

const withCounts = (
  sport: SportRow,
  counts: Map<number, { courtCount: number; activeCourtCount: number }>,
): SportItem => ({ ...sport, ...(counts.get(sport.id) ?? { courtCount: 0, activeCourtCount: 0 }) });

const toSportItem = async (sport: SportRow): Promise<SportItem> =>
  withCounts(sport, await courtCountsBySport([sport.id]));

const sportSelect = { id: true, name: true, isActive: true } as const;

// Danh sách môn, không phân trang (BR-12), sắp theo tên; có cả môn đang ngừng.
export const listSports = async (): Promise<SportItem[]> => {
  const sports = await prisma.sport.findMany({
    select: sportSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  const counts = await courtCountsBySport();
  return sports.map((sport) => withCounts(sport, counts));
};

// Không "kiểm tra tên rồi mới tạo" (dễ đua): để unique index sports_name_key chặn
// (collation utf8mb4_unicode_ci không phân biệt hoa thường) và đổi P2002 thành 409.
export const createSport = async (input: SportInput): Promise<SportItem> => {
  try {
    const sport = await prisma.sport.create({ data: { name: input.name }, select: sportSelect });
    return { ...sport, courtCount: 0, activeCourtCount: 0 };
  } catch (err) {
    if (isUniqueViolation(err, SPORT_NAME_INDEX)) throw sportNameTaken();
    throw err;
  }
};

export const updateSport = async (id: number, input: SportInput): Promise<SportItem> => {
  try {
    const sport = await prisma.sport.update({
      where: { id },
      data: { name: input.name },
      select: sportSelect,
    });
    return await toSportItem(sport);
  } catch (err) {
    if (isRecordNotFound(err)) throw sportNotFound();
    if (isUniqueViolation(err, SPORT_NAME_INDEX)) throw sportNameTaken();
    throw err;
  }
};

// Ngừng / mở lại môn [Q6]. Không chặn khi còn sân con; không đổi cờ của sân con.
// UPDATE sports chờ các đơn đang giữ khoá FOR SHARE trên dòng môn này commit (design 2.13).
export const setSportStatus = async (id: number, isActive: boolean): Promise<SportItem> => {
  try {
    const sport = await prisma.sport.update({
      where: { id },
      data: { isActive },
      select: sportSelect,
    });
    // Lưới giờ real-time (realtime-slots điểm 16): mọi cụm có sân môn này; SAU câu UPDATE đã commit
    publishSlots({ kind: "sport", sportId: id });
    return await toSportItem(sport);
  } catch (err) {
    if (isRecordNotFound(err)) throw sportNotFound();
    throw err;
  }
};
