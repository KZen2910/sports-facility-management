import { Prisma } from "../../generated/prisma/client";
import { AppError, courtNotFound, unprocessable } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { diffMinutes, hhmmToMinutes, toVietnamParts } from "../../utils/time";
import { isBookable } from "../courts/court.policy";
import {
  calcPriceFromRules,
  findGaps,
  formatRange,
  isWithinHours,
  minutesToHhmm,
  type PriceBreakdownItem,
  priceBreakdown,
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
// Chia nhỏ lệnh ghi lớn (sao chép 50 sân × 7 ngày × 48 khung = 16.800 dòng): 2.000 dòng × 5 cột
// = 10.000 tham số mỗi câu, xa giới hạn 65.535 placeholder của MySQL, gói tin vừa phải.
const WRITE_CHUNK = 2_000;
// Mọi transaction ghi dùng LOCKING_TX_OPTIONS (lib/prisma.ts): timeout 10 giây > chờ khoá tối đa
// LOCK_WAIT_TIMEOUT_SECONDS (5 giây).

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

// INSERT nhiều dòng bằng câu SQL có tham số (Prisma.sql, không ghép chuỗi): với 16.800 dòng,
// `createMany` qua driver adapter mất khoảng 2,4 giây giữ khoá, câu INSERT thô khoảng 0,5 giây
// (đo bằng pricing.load.int.test.ts). Dữ liệu đã qua Zod / dựng từ bảng giá nguồn.
type RuleRowInput = {
  courtId: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  pricePerHour: Prisma.Decimal;
};

const createRules = async (tx: Tx, data: RuleRowInput[]) => {
  for (let i = 0; i < data.length; i += WRITE_CHUNK) {
    const values = data
      .slice(i, i + WRITE_CHUNK)
      .map(
        (r) =>
          Prisma.sql`(${r.courtId}, ${r.dayOfWeek}, ${r.startTime}, ${r.endTime}, ${r.pricePerHour})`,
      );
    await tx.$executeRaw`
      INSERT INTO price_rules (court_id, day_of_week, start_time, end_time, price_per_hour)
      VALUES ${Prisma.join(values)}`;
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
      }, LOCKING_TX_OPTIONS),
    { label: "pricing.saveDay" },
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
      }, LOCKING_TX_OPTIONS),
    { label: "pricing.copyDays" },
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

// $queryRaw trả cột INT dạng number hoặc bigint tuỳ driver: đổi sang number ngay sau truy vấn,
// phần còn lại của hàm chỉ làm việc với number.
type RawId = number | bigint;
const toId = (value: RawId): number => Number(value);

type LockedCourt = { id: number; name: string; venueId: number; sportId: number };
type LockedVenue = Hours & { id: number; name: string };

// Khoá sân nguồn + mọi sân đích trong MỘT câu, theo id tăng dần, không JOIN (design 2.12)
const lockCourtsById = async (tx: Tx, ids: number[]): Promise<Map<number, LockedCourt>> => {
  const rows = await tx.$queryRaw<{ id: RawId; name: string; venueId: RawId; sportId: RawId }[]>`
    SELECT id, name, venue_id AS venueId, sport_id AS sportId
    FROM courts
    WHERE id IN (${Prisma.join(ids)})
    ORDER BY id
    FOR UPDATE`;
  return new Map(
    rows.map((c) => [
      toId(c.id),
      { id: toId(c.id), name: c.name, venueId: toId(c.venueId), sportId: toId(c.sportId) },
    ]),
  );
};

// Khoá các cụm (FOR SHARE) theo id tăng dần, SAU khi đã khoá mọi dòng courts
const lockVenuesById = async (tx: Tx, ids: number[]): Promise<Map<number, LockedVenue>> => {
  const rows = await tx.$queryRaw<
    { id: RawId; name: string; openTime: string; closeTime: string }[]
  >`
    SELECT id, name, open_time AS openTime, close_time AS closeTime
    FROM venues
    WHERE id IN (${Prisma.join(ids)})
    ORDER BY id
    FOR SHARE`;
  return new Map(rows.map((v) => [toId(v.id), { ...v, id: toId(v.id) }]));
};

const readCourtRules = (db: Db, courtId: number): Promise<RuleRow[]> =>
  db.priceRule.findMany({ where: { courtId }, select: ruleSelect, orderBy: ruleOrder });

// Khung nguồn × mọi sân đích
const buildCopyData = (sourceRules: RuleRow[], targetCourtIds: number[]): RuleRowInput[] =>
  targetCourtIds.flatMap((targetId) =>
    sourceRules.map((r) => ({
      courtId: targetId,
      dayOfWeek: r.dayOfWeek,
      startTime: r.startTime,
      endTime: r.endTime,
      pricePerHour: r.pricePerHour,
    })),
  );

// Hai lần đọc bảng giá nguồn giống hệt (cùng dòng, cùng nội dung, cùng thứ tự)
const sameRules = (a: RuleRow[], b: RuleRow[]): boolean =>
  a.length === b.length &&
  a.every((x, i) => {
    const y = b[i];
    return (
      y !== undefined &&
      x.id === y.id &&
      x.dayOfWeek === y.dayOfWeek &&
      x.startTime === y.startTime &&
      x.endTime === y.endTime &&
      x.pricePerHour.equals(y.pricePerHour)
    );
  });

// Giảm thời gian giữ khoá (design 2.7, 2.12): đọc bảng giá nguồn và dựng sẵn tới 16.800 dòng cần
// ghi TRƯỚC khi mở transaction. Trong transaction chỉ: khoá → kiểm tra → đọc lại nguồn (bản đã
// commit mới nhất, sau khoá) → nguồn đã đổi thì dựng lại từ bản sau khoá → xoá + ghi.
export const copyToCourts = async (
  courtId: number,
  targetCourtIds: number[],
): Promise<{ courtCount: number; ruleCount: number }> => {
  // 0. Ngoài transaction, không giữ khoá. Chỉ là bản nháp: mọi quyết định dựa trên bản đọc sau khoá
  const draftRules = await readCourtRules(prisma, courtId);
  const draftData = buildCopyData(draftRules, targetCourtIds);

  return withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        // 1. Khoá courts (nguồn + đích, id tăng dần) – câu đầu tiên của transaction
        const ids = [...new Set([courtId, ...targetCourtIds])].sort((a, b) => a - b);
        const byId = await lockCourtsById(tx, ids);

        // 2. Nguồn trước (TC-067), rồi đích, rồi môn
        const source = byId.get(courtId);
        if (!source) throw courtNotFound();
        if (targetCourtIds.includes(courtId)) throw invalidTarget();
        const targets = targetCourtIds.map((id) => byId.get(id));
        if (targets.some((t) => t === undefined)) throw invalidTarget();
        const targetCourts = targets.filter((t): t is LockedCourt => t !== undefined);
        if (targetCourts.some((t) => t.sportId !== source.sportId)) throw sportMismatch();

        // Rồi mới khoá các cụm ĐÍCH theo id tăng dần (courts → venues, design 2.12). Cụm nguồn
        // không khoá: giờ mở cửa của cụm nguồn không tham gia kiểm tra (Q-QA-07).
        const venueIds = [...new Set(targetCourts.map((t) => t.venueId))].sort((a, b) => a - b);
        const venueById = await lockVenuesById(tx, venueIds);

        // 3. Đọc lại nguồn sau khoá (lần đọc thường đầu tiên → snapshot tạo sau khoá); khác bản
        //    nháp thì dùng bản này
        const sourceRules = await readCourtRules(tx, courtId);
        if (sourceRules.length === 0) throw sourceEmpty("Sân con chưa có bảng giá để sao chép");
        const data = sameRules(sourceRules, draftRules)
          ? draftData
          : buildCopyData(sourceRules, targetCourtIds);

        // 4. Chỉ kiểm giờ mở cửa của cụm ĐÍCH (Q-QA-07); gom lỗi của mọi đích, tất cả hoặc không
        const ranges = [
          ...new Map(sourceRules.map(toSlot).map((s) => [`${s.start}-${s.end}`, s])).values(),
        ].sort((a, b) => a.start - b.start || a.end - b.end);
        const details: { field: string; message: string }[] = [];
        for (const target of targetCourts) {
          const venue = venueById.get(target.venueId);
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
        await createRules(tx, data);
        return { courtCount: targetCourtIds.length, ruleCount: data.length };
      }, LOCKING_TX_OPTIONS),
    { label: "pricing.copyToCourts" },
  );
};

// --- Tính giá khi đặt sân (design 2.2, 2.9, BR-07; design booking 2.2) --------------------------

// Ngày tính giá = ngày của giờ bắt đầu theo giờ VN; phút kết thúc = bắt đầu + thời lượng
// (có thể là 1440, ADR-0004; đơn qua nửa đêm > 1440 → thiếu phút → NO_PRICE_RULE, TL-4).
const readBookingRules = async (db: Db, courtId: number, startAt: Date, endAt: Date) => {
  const { dayOfWeek, minuteOfDay } = toVietnamParts(startAt);
  const rules = await db.priceRule.findMany({
    where: { courtId, dayOfWeek },
    select: { startTime: true, endTime: true, pricePerHour: true },
  });
  return {
    slots: rules.map(toSlot),
    start: minuteOfDay,
    end: minuteOfDay + diffMinutes(startAt, endAt),
  };
};

// Gọi trong transaction đặt sân, SAU câu khoá dòng sân: đọc bảng giá đã commit mới nhất.
export const quoteBookingPrice = async (
  tx: Tx,
  courtId: number,
  startAt: Date,
  endAt: Date,
): Promise<Prisma.Decimal> => {
  const { slots, start, end } = await readBookingRules(tx, courtId, startAt, endAt);
  const total = calcPriceFromRules(slots, start, end);
  if (total === null) throw noPriceRule();
  return total;
};

export type BookingPriceDetail = { totalPrice: Prisma.Decimal; breakdown: PriceBreakdownItem[] };

// Tổng + chi tiết theo khung: báo giá (không transaction, `db` = prisma) và đặt sân (trong
// transaction đã khoá sân, để trả `details` của PRICE_CHANGED). Tổng và chi tiết đi từ CÙNG một
// vòng quét (pricing.calc), nên Σ amount luôn bằng tổng.
export const quoteBookingPriceDetail = async (
  db: Db,
  courtId: number,
  startAt: Date,
  endAt: Date,
): Promise<BookingPriceDetail> => {
  const { slots, start, end } = await readBookingRules(db, courtId, startAt, endAt);
  const totalPrice = calcPriceFromRules(slots, start, end);
  const breakdown = priceBreakdown(slots, start, end);
  if (totalPrice === null || breakdown === null) throw noPriceRule();
  return { totalPrice, breakdown };
};
