import { Prisma } from "../../generated/prisma/client";
import { AppError, venueNotFound } from "../../lib/errors";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { isUniqueViolation } from "../../lib/prismaErrors";
import { withDeadlockRetry } from "../../lib/transaction";
import { publishSlots } from "../browse/slots.events";
import { COURT_NAME_INDEX, upcomingBookingWhere } from "../courts/court.service";
import {
  type Tx,
  type RuleRowInput,
  createRules,
  deleteRulesByPk,
  lockCourtsById,
  lockVenuesById,
} from "../pricing/pricing.write";
import { importStale } from "./imports.messages";
import { type Plan, type VenueState, buildPlan } from "./imports.plan";
import { type PreviewStore, previewStore } from "./imports.store";
import { type TemplateInput, buildTemplate, templateFileName } from "./imports.template";
import { type ParsedFile, readXlsx } from "./xlsxReader";

type Db = Tx | typeof prisma;

// ----- Đọc dữ liệu hiện tại của cụm -----

// Ảnh chụp dữ liệu của cụm cho buildPlan / file mẫu. Dùng đọc thường (không khoá): xem trước không
// ghi gì; xác nhận gọi lại hàm này TRONG transaction sau khi đã khoá (snapshot sau khoá). null khi
// không có cụm.
// `withUpcoming = false` bỏ truy vấn đếm đơn sắp tới (chỉ phục vụ cảnh báo, không nằm trong planKey):
// xác nhận không cần, đỡ một truy vấn trong transaction đang giữ khoá.
export const loadVenueState = async (
  db: Db,
  venueId: number,
  withUpcoming = true,
): Promise<VenueState | null> => {
  const venue = await db.venue.findUnique({
    where: { id: venueId },
    select: { id: true, name: true, slug: true, openTime: true, closeTime: true, isActive: true },
  });
  if (!venue) return null;
  const [courts, sports] = await Promise.all([
    db.court.findMany({
      where: { venueId },
      select: { id: true, name: true, sportId: true, isActive: true },
      orderBy: { id: "asc" },
    }),
    db.sport.findMany({
      select: { id: true, name: true, isActive: true },
      orderBy: { id: "asc" },
    }),
  ]);
  const courtIds = courts.map((c) => c.id);
  const [rules, upcoming] =
    courtIds.length === 0
      ? [[], []]
      : await Promise.all([
          db.priceRule.findMany({
            where: { courtId: { in: courtIds } },
            select: {
              id: true,
              courtId: true,
              dayOfWeek: true,
              startTime: true,
              endTime: true,
              pricePerHour: true,
            },
            orderBy: { id: "asc" },
          }),
          withUpcoming
            ? db.booking.groupBy({
                by: ["courtId"],
                where: { courtId: { in: courtIds }, ...upcomingBookingWhere() },
                _count: { _all: true },
              })
            : [],
        ]);
  return {
    venue,
    courts,
    sports,
    rules,
    upcomingBookings: new Map(upcoming.map((g) => [g.courtId, g._count._all])),
  };
};

// ----- Tải file mẫu -----

export const templateFor = async (
  venueId: number,
  now: Date = new Date(),
): Promise<{ file: Buffer; fileName: string }> => {
  const state = await loadVenueState(prisma, venueId);
  if (!state) throw venueNotFound();
  const sportName = new Map(state.sports.map((s) => [s.id, s.name]));
  const input: TemplateInput = {
    venue: state.venue,
    courts: state.courts.map((c) => ({
      id: c.id,
      name: c.name,
      sportName: sportName.get(c.sportId) ?? "",
    })),
    activeSportNames: state.sports.filter((s) => s.isActive).map((s) => s.name),
    rules: state.rules,
  };
  return { file: await buildTemplate(input, now), fileName: templateFileName(state.venue.slug) };
};

// ----- Xem trước -----

export type PreviewResult = "OK" | "ROW_ERRORS" | "NO_CHANGES";

export type PreviewStats = { courtRows: number; priceRows: number; errorRows: number };

export type PreviewData = {
  previewId: string | null;
  expiresAt: string | null;
  venue: VenueState["venue"];
  summary: Plan["summary"];
  courts: {
    name: string;
    sportName: string;
    isActive: boolean;
    status: Plan["courts"][number]["status"];
    ruleCountBefore: number;
    ruleCountAfter: number;
    upcomingBookingCount: number;
    days: Plan["courts"][number]["days"];
  }[];
  errors: Plan["errors"];
  errorsTruncated: number;
  warnings: Plan["warnings"];
};

// Response 200 của xem trước = PreviewData + readOnly (controller thêm: người gọi là tài khoản demo)
export type PreviewResponse = PreviewData & { readOnly: boolean };

export type PreviewOutcome = { data: PreviewData; result: PreviewResult; stats: PreviewStats };

export type ImportDeps = { store: PreviewStore; read: typeof readXlsx };
export const DEFAULT_DEPS: ImportDeps = { store: previewStore, read: readXlsx };

// Cụm có tồn tại không (404 trước khi tốn CPU đọc file)
export const assertVenueExists = async (venueId: number): Promise<void> => {
  const found = await prisma.venue.findUnique({ where: { id: venueId }, select: { id: true } });
  if (!found) throw venueNotFound();
};

export const previewImport = async (
  userId: number,
  venueId: number,
  file: Uint8Array,
  signal: AbortSignal,
  onParsed: (parsed: ParsedFile) => void = () => {},
  deps: ImportDeps = DEFAULT_DEPS,
): Promise<PreviewOutcome> => {
  await assertVenueExists(venueId);
  const parsed = await deps.read(file, { signal });
  onParsed(parsed);
  const state = await loadVenueState(prisma, venueId);
  if (!state) throw venueNotFound();
  const plan = buildPlan(parsed, state);

  const stats: PreviewStats = {
    courtRows: parsed.courtRows.length,
    priceRows: parsed.priceRows.length,
    errorRows: plan.summary.errorCount,
  };
  const ready = plan.errors.length === 0 && plan.hasChanges;
  let previewId: string | null = null;
  let expiresAt: string | null = null;
  if (ready) {
    const newSportIds = [
      ...new Set(plan.courts.filter((c) => c.status === "NEW").map((c) => c.sportId)),
    ].sort((a, b) => a - b);
    const saved = deps.store.put({ userId, venueId, parsed, planKey: plan.planKey, newSportIds });
    previewId = saved.previewId;
    expiresAt = saved.expiresAt.toISOString();
  }
  const result: PreviewResult = plan.errors.length > 0 ? "ROW_ERRORS" : ready ? "OK" : "NO_CHANGES";
  return {
    data: {
      previewId,
      expiresAt,
      venue: state.venue,
      summary: plan.summary,
      courts: plan.courts.map((c) => ({
        name: c.name,
        sportName: c.sportName,
        isActive: c.isActive,
        status: c.status,
        ruleCountBefore: c.ruleCountBefore,
        ruleCountAfter: c.ruleCountAfter,
        upcomingBookingCount: c.upcomingBookingCount,
        days: c.days,
      })),
      errors: plan.errors,
      errorsTruncated: plan.errorsTruncated,
      warnings: plan.warnings,
    },
    result,
    stats,
  };
};

// ----- Xác nhận -----

export type ConfirmData = {
  venueId: number;
  courtsCreated: number;
  courtsReplaced: number;
  rulesWritten: number;
};

// Khoá các môn mà sân mới dùng (FOR SHARE, id tăng dần): lệnh ngừng môn phải chờ, giống
// lockSelectableSport của court.service
const lockSportsById = async (tx: Tx, ids: number[]): Promise<void> => {
  if (ids.length === 0) return;
  await tx.$queryRaw`SELECT id FROM sports WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR SHARE`;
};

// Lỗi cho biết bản xem trước không còn dùng được (xoá khỏi kho), khác lỗi tạm (trả về READY)
const isFinalFailure = (err: unknown): boolean =>
  err instanceof AppError && (err.code === "IMPORT_STALE" || err.code === "VENUE_NOT_FOUND");

// Xác nhận nhập: MỘT transaction, thứ tự khoá theo ADR-0005 (courts id tăng dần FOR UPDATE → venues
// FOR SHARE → sports FOR SHARE), rồi đọc snapshot SAU khoá, dựng lại kế hoạch bằng chính buildPlan và
// so planKey: khác nhau → 409 IMPORT_STALE (không ghi gì). Bản xem trước dùng được một lần.
export const confirmImport = async (
  userId: number,
  previewId: string,
  deps: Pick<ImportDeps, "store"> = DEFAULT_DEPS,
): Promise<ConfirmData> => {
  const entry = deps.store.take(previewId, userId);
  const { venueId } = entry;
  let data: ConfirmData;
  try {
    // Ngoài transaction: chỉ để biết cần khoá những sân nào; không quyết định gì dựa trên bản này
    const draftIds = (
      await prisma.court.findMany({
        where: { venueId },
        select: { id: true },
        orderBy: { id: "asc" },
      })
    ).map((c) => c.id);

    data = await withDeadlockRetry(
      () =>
        prisma.$transaction(async (tx) => {
          if (draftIds.length > 0) await lockCourtsById(tx, draftIds);
          const venues = await lockVenuesById(tx, [venueId]);
          if (!venues.has(venueId)) throw venueNotFound();
          await lockSportsById(tx, entry.newSportIds);

          const state = await loadVenueState(tx, venueId, false);
          if (!state) throw venueNotFound();
          const plan = buildPlan(entry.parsed, state);
          if (plan.errors.length > 0 || plan.planKey !== entry.planKey) throw importStale();

          const newCourts = plan.courts.filter((c) => c.status === "NEW");
          const createdId = new Map<string, number>();
          if (newCourts.length > 0) {
            try {
              await tx.court.createMany({
                data: newCourts.map((c) => ({
                  venueId,
                  name: c.name,
                  sportId: c.sportId,
                  isActive: true,
                })),
              });
            } catch (err) {
              if (isUniqueViolation(err, COURT_NAME_INDEX)) throw importStale();
              throw err;
            }
            const rows = await tx.court.findMany({
              where: { venueId, name: { in: newCourts.map((c) => c.name) } },
              select: { id: true, name: true },
            });
            for (const r of rows) createdId.set(r.name, r.id);
          }

          const replaceIds = plan.courts.flatMap((c) =>
            c.status === "REPLACE" && c.courtId !== null ? [c.courtId] : [],
          );
          if (replaceIds.length > 0) await deleteRulesByPk(tx, { courtId: { in: replaceIds } });

          const rows: RuleRowInput[] = [];
          for (const c of plan.courts) {
            if (c.status === "UNCHANGED") continue;
            const courtId = c.status === "NEW" ? createdId.get(c.name) : c.courtId;
            if (courtId === undefined || courtId === null) throw importStale();
            for (const r of c.rules) rows.push({ courtId, ...r });
          }
          if (rows.length > 0) await createRules(tx, rows);

          return {
            venueId,
            courtsCreated: plan.summary.courtsCreated,
            courtsReplaced: plan.summary.courtsReplaced,
            rulesWritten: plan.summary.rulesWritten,
          };
        }, LOCKING_TX_OPTIONS),
      { label: "import.confirm" },
    );
  } catch (err) {
    if (isFinalFailure(err)) deps.store.remove(previewId);
    else deps.store.release(previewId);
    throw err;
  }
  deps.store.remove(previewId);
  // realtime-slots điểm 17: mọi sân của cụm có thể đổi giá / có sân mới (giống thêm sân con, sửa giá)
  publishSlots({ kind: "venue", venueId });
  return data;
};
