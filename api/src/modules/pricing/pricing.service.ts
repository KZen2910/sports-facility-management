import { Prisma } from "../../generated/prisma/client";
import { AppError, unprocessable } from "../../lib/errors";
import { prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { diffMinutes, hhmmToMinutes, toVietnamParts } from "../../utils/time";
import { isBookable } from "../courts/court.policy";
import { courtNotFound } from "../courts/court.service";
import {
  calcPriceFromRules,
  findGaps,
  formatRange,
  isWithinHours,
  minutesToHhmm,
  type Slot,
  toSlot,
} from "./pricing.calc";
import type { RuleInput } from "./pricing.schema";

// Bảng giá theo sân con (design 2.3–2.9, ADR-0005).
// Quy tắc bất biến: mọi lệnh GHI price_rules nằm trong transaction đã khoá dòng courts của (các)
// sân bị ghi bằng FOR UPDATE, theo thứ tự courts (id tăng dần) → venues FOR SHARE (design 2.12).
// Xoá price_rules luôn theo KHOÁ CHÍNH (đọc id rồi DELETE ... WHERE id IN), không theo
// (court_id, day_of_week), để không lấy gap lock lan sang khe của sân khác.

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;
// Chia nhỏ lệnh ghi lớn (sao chép 50 sân × 7 ngày × 48 khung) cho vừa giới hạn tham số của MySQL
const WRITE_CHUNK = 2_000;
// Sao chép tối đa 16.800 dòng, hoặc phải chờ khoá dòng sân của lệnh khác: cho transaction thêm
// thời gian (mặc định của Prisma là 5 giây)
const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;

// --- Lỗi nghiệp vụ (design 2.10) -------------------------------------------------------------

const outsideHours = (message: string, details: { field: string; message: string }[]) =>
  new AppError(422, "PRICE_OUTSIDE_OPENING_HOURS", message, details);
// Một mã cho cả copy-days và copy-courts; web chọn câu theo dialog (Q-QA-02)
const sourceEmpty = (message: string) => unprocessable("PRICE_SOURCE_EMPTY", message);
const invalidTarget = () =>
  unprocessable("INVALID_TARGET_COURT", "Danh sách sân con không hợp lệ, vui lòng tải lại");
const sportMismatch = () =>
  unprocessable("SPORT_MISMATCH", "Chỉ sao chép được sang sân con cùng môn");
export const noPriceRule = () =>
  unprocessable("NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này");

const hoursText = (open: string, close: string) => `${open} – ${close}`;
const withinHoursMessage = (open: string, close: string) =>
  `Khung giờ phải nằm trong giờ mở cửa ${hoursText(open, close)}`;

// --- Kiểu trả về ----------------------------------------------------------------------------

export type PriceRuleItem = {
  id: number;
  startTime: string;
  endTime: string;
  pricePerHour: string; // chuỗi Decimal, giống totalPrice của đơn (TL-9)
  outsideOpeningHours: boolean;
};
export type GapItem = { startTime: string; endTime: string };
export type DayPricing = { dayOfWeek: number; rules: PriceRuleItem[]; gaps: GapItem[] };
export type PricingTable = {
  court: {
    id: number;
    name: string;
    isActive: boolean;
    bookable: boolean;
    sport: { id: number; name: string; isActive: boolean };
    venue: { id: number; name: string; openTime: string; closeTime: string; isActive: boolean };
  };
  days: DayPricing[];
};
export type CopyTarget = {
  id: number;
  name: string;
  isActive: boolean;
  venue: { id: number; name: string; openTime: string; closeTime: string; isActive: boolean };
  sameVenue: boolean;
  ruleCount: number;
  fitsOpeningHours: boolean;
};

type RuleRow = {
  id: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  pricePerHour: Prisma.Decimal;
};
type Hours = { openTime: string; closeTime: string };

const ruleSelect = {
  id: true,
  dayOfWeek: true,
  startTime: true,
  endTime: true,
  pricePerHour: true,
} as const satisfies Prisma.PriceRuleSelect;

const ruleOrder = [
  { dayOfWeek: "asc" },
  { startTime: "asc" },
  { id: "asc" },
] as const satisfies Prisma.PriceRuleOrderByWithRelationInput[];

const hoursOf = (h: Hours) => ({
  open: hhmmToMinutes(h.openTime),
  close: hhmmToMinutes(h.closeTime),
});

const toGapItem = (g: Slot): GapItem => ({
  startTime: minutesToHhmm(g.start),
  endTime: minutesToHhmm(g.end),
});

// Dựng DayPricing của một ngày theo giờ mở cửa HIỆN TẠI của cụm (BR-09, BR-10).
const toDayPricing = (dayOfWeek: number, rows: RuleRow[], hours: Hours): DayPricing => {
  const { open, close } = hoursOf(hours);
  const slots = rows.map(toSlot);
  return {
    dayOfWeek,
    rules: slots.map((r) => ({
      id: r.id,
      startTime: r.startTime,
      endTime: r.endTime,
      pricePerHour: r.pricePerHour.toString(),
      outsideOpeningHours: !isWithinHours(r, open, close),
    })),
    gaps: findGaps(slots, open, close).map(toGapItem),
  };
};

// --- Khoá và xoá theo khoá chính (design 2.12) ------------------------------------------------

// 1 courts X → venues S, một câu JOIN như đặt sân. PHẢI là câu đầu tiên của transaction.
const lockCourtWithHours = async (tx: Tx, courtId: number): Promise<Hours> => {
  const rows = await tx.$queryRaw<Hours[]>`
    SELECT v.open_time AS openTime, v.close_time AS closeTime
    FROM courts c
    JOIN venues v ON v.id = c.venue_id
    WHERE c.id = ${courtId}
    FOR UPDATE OF c FOR SHARE OF v`;
  const row = rows[0];
  if (!row) throw courtNotFound();
  return row;
};

// Đọc id (đọc thường, an toàn vì đã giữ khoá dòng sân) rồi xoá đúng các dòng đó.
const deleteRulesByPk = async (tx: Tx, where: Prisma.PriceRuleWhereInput) => {
  const ids = (await tx.priceRule.findMany({ where, select: { id: true } })).map((r) => r.id);
  for (let i = 0; i < ids.length; i += WRITE_CHUNK) {
    await tx.priceRule.deleteMany({ where: { id: { in: ids.slice(i, i + WRITE_CHUNK) } } });
  }
};

const createRules = async (tx: Tx, data: Prisma.PriceRuleCreateManyInput[]) => {
  for (let i = 0; i < data.length; i += WRITE_CHUNK) {
    await tx.priceRule.createMany({ data: data.slice(i, i + WRITE_CHUNK) });
  }
};

// --- GET /api/admin/courts/:id/price-rules (design 2.3) ---------------------------------------

const readPricingTable = async (db: Db, courtId: number): Promise<PricingTable> => {
  const court = await db.court.findUnique({
    where: { id: courtId },
    select: {
      id: true,
      name: true,
      isActive: true,
      sport: { select: { id: true, name: true, isActive: true } },
      venue: {
        select: { id: true, name: true, openTime: true, closeTime: true, isActive: true },
      },
      priceRules: { select: ruleSelect, orderBy: ruleOrder },
    },
  });
  if (!court) throw courtNotFound();
  const { priceRules, ...rest } = court;
  return {
    court: {
      ...rest,
      bookable: isBookable({
        courtActive: court.isActive,
        venueActive: court.venue.isActive,
        sportActive: court.sport.isActive,
      }),
    },
    days: DAYS.map((d) =>
      toDayPricing(
        d,
        priceRules.filter((r) => r.dayOfWeek === d),
        court.venue,
      ),
    ),
  };
};

export const getPricing = (courtId: number): Promise<PricingTable> =>
  readPricingTable(prisma, courtId);

// --- PUT /api/admin/courts/:id/price-rules/days/:dayOfWeek (design 2.4) -----------------------

export const saveDay = (
  courtId: number,
  dayOfWeek: number,
  rules: RuleInput[],
): Promise<DayPricing> =>
  withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const hours = await lockCourtWithHours(tx, courtId);
        const { open, close } = hoursOf(hours);

        // BR-03: mọi khung nằm trong giờ mở cửa; liệt kê mọi khung sai (AC-02.5)
        const message = withinHoursMessage(hours.openTime, hours.closeTime);
        const details = rules
          .map((r, i) => ({ i, slot: toSlot(r) }))
          .filter(({ slot }) => !isWithinHours(slot, open, close))
          .map(({ i }) => ({ field: `rules.${i}.startTime`, message }));
        if (details.length > 0) throw outsideHours(message, details);

        await deleteRulesByPk(tx, { courtId, dayOfWeek });
        const sorted = [...rules].sort(
          (a, b) => hhmmToMinutes(a.startTime) - hhmmToMinutes(b.startTime),
        );
        await createRules(
          tx,
          sorted.map((r) => ({
            courtId,
            dayOfWeek,
            startTime: r.startTime,
            endTime: r.endTime,
            pricePerHour: new Prisma.Decimal(r.pricePerHour),
          })),
        );

        const saved = await tx.priceRule.findMany({
          where: { courtId, dayOfWeek },
          select: ruleSelect,
          orderBy: ruleOrder,
        });
        return toDayPricing(dayOfWeek, saved, hours);
      }, TX_OPTIONS),
    undefined,
    "pricing.saveDay",
  );

// --- POST /api/admin/courts/:id/price-rules/copy-days (design 2.5) ----------------------------

export const copyDays = (
  courtId: number,
  fromDay: number,
  toDays: number[],
): Promise<PricingTable> =>
  withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const hours = await lockCourtWithHours(tx, courtId);
        const { open, close } = hoursOf(hours);

        const source = await tx.priceRule.findMany({
          where: { courtId, dayOfWeek: fromDay },
          select: ruleSelect,
          orderBy: ruleOrder,
        });
        if (source.length === 0) throw sourceEmpty("Ngày này chưa có khung giá để sao chép");

        // TL-8: nguồn có khung "Ngoài giờ mở cửa" (BR-10) → từ chối, không tự cắt
        const details = source
          .map(toSlot)
          .filter((s) => !isWithinHours(s, open, close))
          .map((s) => ({
            field: "fromDay",
            message:
              `Khung ${formatRange(s.start, s.end)} nằm ngoài giờ mở cửa ` +
              `${hoursText(hours.openTime, hours.closeTime)}, hãy sửa ngày nguồn trước`,
          }));
        const first = details[0];
        if (first) throw outsideHours(first.message, details);

        await deleteRulesByPk(tx, { courtId, dayOfWeek: { in: toDays } });
        await createRules(
          tx,
          toDays.flatMap((dayOfWeek) =>
            source.map((r) => ({
              courtId,
              dayOfWeek,
              startTime: r.startTime,
              endTime: r.endTime,
              pricePerHour: r.pricePerHour,
            })),
          ),
        );
        return readPricingTable(tx, courtId);
      }, TX_OPTIONS),
    undefined,
    "pricing.copyDays",
  );

// --- GET /api/admin/courts/:id/price-rules/copy-targets (design 2.6) --------------------------

export const listCopyTargets = async (courtId: number): Promise<CopyTarget[]> => {
  const source = await prisma.court.findUnique({
    where: { id: courtId },
    select: {
      sportId: true,
      venueId: true,
      priceRules: { select: { startTime: true, endTime: true } },
    },
  });
  if (!source) throw courtNotFound();
  const sourceSlots = source.priceRules.map(toSlot);

  const targets = await prisma.court.findMany({
    where: { sportId: source.sportId, id: { not: courtId } },
    select: {
      id: true,
      name: true,
      isActive: true,
      venue: {
        select: { id: true, name: true, openTime: true, closeTime: true, isActive: true },
      },
      _count: { select: { priceRules: true } },
    },
    orderBy: [{ venue: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
  });

  return targets.map(({ _count, ...t }) => {
    const { open, close } = hoursOf(t.venue);
    return {
      ...t,
      sameVenue: t.venue.id === source.venueId,
      ruleCount: _count.priceRules,
      fitsOpeningHours: sourceSlots.every((s) => isWithinHours(s, open, close)),
    };
  });
};

// --- POST /api/admin/courts/:id/price-rules/copy-courts (design 2.7) --------------------------

type LockedCourt = { id: number; name: string; venueId: number; sportId: number };
type LockedVenue = { id: number; name: string; openTime: string; closeTime: string };

export const copyToCourts = (
  courtId: number,
  targetCourtIds: number[],
): Promise<{ courtCount: number; ruleCount: number }> =>
  withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        // 1. Khoá sân nguồn + mọi sân đích trong MỘT câu, theo id tăng dần, không JOIN
        const ids = [...new Set([courtId, ...targetCourtIds])].sort((a, b) => a - b);
        const courts = await tx.$queryRaw<LockedCourt[]>`
          SELECT id, name, venue_id AS venueId, sport_id AS sportId
          FROM courts
          WHERE id IN (${Prisma.join(ids)})
          ORDER BY id
          FOR UPDATE`;
        const byId = new Map(courts.map((c) => [Number(c.id), c]));

        // 2. Nguồn trước (TC-067), rồi đích, rồi môn
        const source = byId.get(courtId);
        if (!source) throw courtNotFound();
        if (targetCourtIds.includes(courtId)) throw invalidTarget();
        const targets = targetCourtIds.map((id) => byId.get(id));
        if (targets.some((t) => t === undefined)) throw invalidTarget();
        const targetCourts = targets.filter((t): t is LockedCourt => t !== undefined);
        if (targetCourts.some((t) => Number(t.sportId) !== Number(source.sportId))) {
          throw sportMismatch();
        }

        // Rồi mới khoá các cụm đích theo id tăng dần (courts → venues, design 2.12)
        const venueIds = [...new Set(targetCourts.map((t) => Number(t.venueId)))].sort(
          (a, b) => a - b,
        );
        const venues = await tx.$queryRaw<LockedVenue[]>`
          SELECT id, name, open_time AS openTime, close_time AS closeTime
          FROM venues
          WHERE id IN (${Prisma.join(venueIds)})
          ORDER BY id
          FOR SHARE`;
        const venueById = new Map(venues.map((v) => [Number(v.id), v]));

        // 3. Nguồn phải có khung
        const sourceRules = await tx.priceRule.findMany({
          where: { courtId },
          select: ruleSelect,
          orderBy: ruleOrder,
        });
        if (sourceRules.length === 0) throw sourceEmpty("Sân con chưa có bảng giá để sao chép");

        // 4. Chỉ kiểm giờ mở cửa của cụm ĐÍCH (Q-QA-07); gom lỗi của mọi đích, tất cả hoặc không
        const ranges = [
          ...new Map(sourceRules.map(toSlot).map((s) => [`${s.start}-${s.end}`, s])).values(),
        ].sort((a, b) => a.start - b.start || a.end - b.end);
        const details: { field: string; message: string }[] = [];
        for (const target of targetCourts) {
          const venue = venueById.get(Number(target.venueId));
          if (!venue) throw invalidTarget();
          const { open, close } = hoursOf(venue);
          for (const s of ranges) {
            if (isWithinHours(s, open, close)) continue;
            details.push({
              field: "targetCourtIds",
              message:
                `${target.name} (${venue.name}): khung ${formatRange(s.start, s.end)} ` +
                "nằm ngoài giờ mở cửa",
            });
          }
        }
        const first = details[0];
        if (first) throw outsideHours(first.message, details);

        // 5. Thay toàn bộ bảng giá của các sân đích
        await deleteRulesByPk(tx, { courtId: { in: targetCourtIds } });
        const data = targetCourtIds.flatMap((targetId) =>
          sourceRules.map((r) => ({
            courtId: targetId,
            dayOfWeek: r.dayOfWeek,
            startTime: r.startTime,
            endTime: r.endTime,
            pricePerHour: r.pricePerHour,
          })),
        );
        await createRules(tx, data);
        return { courtCount: targetCourtIds.length, ruleCount: data.length };
      }, TX_OPTIONS),
    undefined,
    "pricing.copyToCourts",
  );

// --- Tính giá khi đặt sân (design 2.2, 2.9, BR-07) --------------------------------------------

// Gọi trong transaction đặt sân, SAU câu khoá dòng sân: đọc bảng giá đã commit mới nhất.
// Ngày tính giá = ngày của giờ bắt đầu theo giờ VN; phút kết thúc = bắt đầu + thời lượng
// (có thể là 1440, ADR-0004; đơn qua nửa đêm > 1440 → thiếu phút → NO_PRICE_RULE, TL-4).
export const quoteBookingPrice = async (
  tx: Tx,
  courtId: number,
  startAt: Date,
  endAt: Date,
): Promise<Prisma.Decimal> => {
  const { dayOfWeek, minuteOfDay } = toVietnamParts(startAt);
  const end = minuteOfDay + diffMinutes(startAt, endAt);
  const rules = await tx.priceRule.findMany({
    where: { courtId, dayOfWeek },
    select: { startTime: true, endTime: true, pricePerHour: true },
  });
  const total = calcPriceFromRules(rules.map(toSlot), minuteOfDay, end);
  if (total === null) throw noPriceRule();
  return total;
};
