import { createHash } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import { hhmmToMinutes, minutesToHhmm } from "../../utils/time";
import { SPORT_INACTIVE_MESSAGE } from "../courts/court.service";
import {
  type Slot,
  findAllOverlaps,
  findGaps,
  isWithinHours,
  withinHoursMessage,
} from "../pricing/pricing.calc";
import { MAX_RULES_PER_DAY, PRICING_MESSAGES } from "../pricing/pricing.schema";
import { parseCourtName, parseDay, parsePrice, parseSportName, parseTime } from "./imports.cells";
import {
  COURT_COLUMNS,
  DAY_LABELS,
  EXAMPLE_COURT_NAME,
  IMPORT_LIMITS,
  type ImportSheetName,
  PRICE_COLUMNS,
  ROW_MESSAGES,
  SHEET_COURTS,
  SHEET_PRICES,
} from "./imports.messages";
import type { ParsedFile, RawCell, RawRow } from "./xlsxReader";

// Kế hoạch nhập (design excel-import 3.6): HÀM THUẦN dùng cho cả xem trước lẫn xác nhận. Nhận các dòng
// đã đọc (ParsedFile) và ảnh chụp dữ liệu của cụm (VenueState), trả lỗi dòng, cảnh báo, việc cần ghi và
// `planKey`. Xác nhận dựng lại kế hoạch bằng CHÍNH hàm này với dữ liệu sau khoá rồi so planKey: khác
// nhau thì 409 IMPORT_STALE. Không đọc DB, không đụng Date, không phụ thuộc múi giờ.

// ----- Đầu vào: ảnh chụp dữ liệu của cụm -----

export type StateRule = {
  id: number;
  courtId: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  pricePerHour: Prisma.Decimal;
};
export type VenueState = {
  venue: {
    id: number;
    name: string;
    slug: string;
    openTime: string;
    closeTime: string;
    isActive: boolean;
  };
  courts: { id: number; name: string; sportId: number; isActive: boolean }[];
  sports: { id: number; name: string; isActive: boolean }[];
  rules: StateRule[];
  // Số đơn sắp tới của từng sân (chỉ ảnh hưởng cảnh báo, không nằm trong planKey)
  upcomingBookings: ReadonlyMap<number, number>;
};

// ----- Đầu ra -----

export type RowError = {
  sheet: ImportSheetName;
  row: number;
  column: string | null;
  message: string;
};

export type WarningCode =
  "PRICE_GAP" | "DAY_EMPTIED" | "COURT_INACTIVE" | "VENUE_INACTIVE" | "UPCOMING_BOOKINGS";
export type PlanWarning = {
  courtName: string;
  dayOfWeek: number | null;
  code: WarningCode;
  message: string;
};

export type CourtStatus = "NEW" | "REPLACE" | "UNCHANGED";

export type PlannedRule = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  pricePerHour: Prisma.Decimal;
};

export type PlanDay = {
  dayOfWeek: number;
  rules: { startTime: string; endTime: string; pricePerHour: string }[];
  gaps: { startTime: string; endTime: string }[];
};

export type PlannedCourt = {
  // Sân đã có trong DB (null với sân mới)
  courtId: number | null;
  name: string;
  sportId: number;
  sportName: string;
  isActive: boolean;
  status: CourtStatus;
  ruleCountBefore: number;
  ruleCountAfter: number;
  upcomingBookingCount: number;
  days: PlanDay[];
  // Mọi khung sẽ ghi (chỉ NEW / REPLACE)
  rules: PlannedRule[];
};

export type PlanSummary = {
  courtsCreated: number;
  courtsReplaced: number;
  rulesWritten: number;
  courtsUnchanged: number;
  errorCount: number;
  warningCount: number;
};

export type Plan = {
  errors: RowError[];
  errorsTruncated: number;
  warnings: PlanWarning[];
  courts: PlannedCourt[];
  summary: PlanSummary;
  planKey: string;
  // Có việc cần ghi (ít nhất một sân NEW hoặc REPLACE)
  hasChanges: boolean;
};

// ----- Khoá tên sân -----

// `nameKey`: NFC + trim + chữ thường (venues BR-11: không phân biệt hoa thường)
export const nameKey = (name: string): string =>
  name.normalize("NFC").trim().toLocaleLowerCase("vi");
// `foldKey`: bỏ dấu, xấp xỉ collation utf8mb4_unicode_ci của cột courts.name (TL-5)
export const foldKey = (name: string): string =>
  nameKey(name).normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

const collator = new Intl.Collator("vi", { numeric: true });
export const compareNames = (a: string, b: string): number => collator.compare(a, b);

const EXAMPLE_KEY = nameKey(EXAMPLE_COURT_NAME);

// ----- Gom lỗi -----

type RowErrorDraft = RowError & { order: number };

class ErrorBag {
  private readonly drafts: RowErrorDraft[] = [];
  add(sheet: ImportSheetName, row: number, columnIndex: number | null, message: string): void {
    const columns = sheet === SHEET_COURTS ? COURT_COLUMNS : PRICE_COLUMNS;
    this.drafts.push({
      sheet,
      row,
      column: columnIndex === null ? null : (columns[columnIndex] ?? null),
      message,
      order: columnIndex ?? 99,
    });
  }
  get size(): number {
    return this.drafts.length;
  }
  // Sắp theo sheet (Sân con trước), dòng, cột
  sorted(): RowError[] {
    const sheetRank = (s: ImportSheetName) => (s === SHEET_COURTS ? 0 : 1);
    return [...this.drafts]
      .sort((a, b) => sheetRank(a.sheet) - sheetRank(b.sheet) || a.row - b.row || a.order - b.order)
      .map(({ order: _order, ...e }) => e);
  }
}

// ----- Dòng sân con / dòng giá đã diễn giải -----

type CourtLine = {
  row: number;
  name: string | null;
  sportText: string | null;
};

type PriceLine = {
  row: number;
  courtText: string | null;
  day: number | null;
  start: string | null;
  end: string | null;
  price: Prisma.Decimal | null;
};

const cellOf = (r: RawRow, i: number): RawCell | null => r.cells[i] ?? null;

// ----- Kế hoạch -----

const pushTo = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

const dayLabel = (d: number): string => DAY_LABELS[d] ?? "";
const rangeText = (g: Slot): string => `${minutesToHhmm(g.start)} – ${minutesToHhmm(g.end)}`;

const sameRuleSet = (a: PlannedRule[], b: StateRule[]): boolean => {
  if (a.length !== b.length) return false;
  const key = (r: { dayOfWeek: number; startTime: string; endTime: string }) =>
    `${r.dayOfWeek}|${r.startTime}|${r.endTime}`;
  const old = new Map(b.map((r) => [key(r), r.pricePerHour]));
  return a.every((r) => old.get(key(r))?.equals(r.pricePerHour) === true);
};

const byRuleOrder = (a: PlannedRule, b: PlannedRule): number =>
  a.dayOfWeek - b.dayOfWeek ||
  hhmmToMinutes(a.startTime) - hhmmToMinutes(b.startTime) ||
  hhmmToMinutes(a.endTime) - hhmmToMinutes(b.endTime);

const slotOf = (r: { startTime: string; endTime: string }): Slot => ({
  start: hhmmToMinutes(r.startTime),
  end: hhmmToMinutes(r.endTime),
});

export const buildPlan = (parsed: ParsedFile, state: VenueState): Plan => {
  const errors = new ErrorBag();
  const { venue } = state;
  const open = hhmmToMinutes(venue.openTime);
  const close = hhmmToMinutes(venue.closeTime);

  // ---- Tra cứu dữ liệu trong DB ----
  const dbByName = new Map(state.courts.map((c) => [nameKey(c.name), c]));
  const dbByFold = new Map(state.courts.map((c) => [foldKey(c.name), c]));
  const sportByName = new Map(state.sports.map((s) => [nameKey(s.name), s]));
  const sportById = new Map(state.sports.map((s) => [s.id, s]));

  // ---- Sheet "Sân con" ----
  const courtLines: CourtLine[] = parsed.courtRows.map((r) => {
    const name = parseCourtName(cellOf(r, 0));
    const sport = parseSportName(cellOf(r, 1));
    if (!name.ok) errors.add(SHEET_COURTS, r.row, 0, name.message);
    if (!sport.ok) errors.add(SHEET_COURTS, r.row, 1, sport.message);
    return {
      row: r.row,
      name: name.ok ? name.value : null,
      sportText: sport.ok ? sport.value : null,
    };
  });

  // Hai dòng cùng tên (sau NFC, trim, không phân biệt hoa thường / dấu) → cả hai báo trùng
  const linesByFold = new Map<string, CourtLine[]>();
  for (const line of courtLines) {
    if (line.name === null) continue;
    pushTo(linesByFold, foldKey(line.name), line);
  }
  const duplicated = new Set<number>();
  for (const group of linesByFold.values()) {
    if (group.length < 2) continue;
    for (const line of group) {
      duplicated.add(line.row);
      const others = group.filter((o) => o.row !== line.row).map((o) => o.row);
      errors.add(SHEET_COURTS, line.row, 0, ROW_MESSAGES.duplicateCourt(others));
    }
  }

  // Sân mới sẽ tạo: khoá nameKey → { name, sportId }
  const newCourts = new Map<string, { name: string; sportId: number; row: number }>();
  // Mọi tên sân biết được (DB + sheet "Sân con", kể cả dòng đang lỗi) để dòng giá không báo lỗi dây chuyền
  const knownFold = new Map<string, string>(); // foldKey → tên hiển thị
  const knownKey = new Set<string>(); // nameKey
  for (const c of state.courts) {
    knownFold.set(foldKey(c.name), c.name);
    knownKey.add(nameKey(c.name));
  }
  for (const line of courtLines) {
    if (line.name === null) continue;
    knownFold.set(foldKey(line.name), knownFold.get(foldKey(line.name)) ?? line.name);
    knownKey.add(nameKey(line.name));
  }

  for (const line of courtLines) {
    if (line.name === null || duplicated.has(line.row)) continue;
    const key = nameKey(line.name);
    if (key === EXAMPLE_KEY) {
      errors.add(SHEET_COURTS, line.row, 0, ROW_MESSAGES.exampleRow);
      continue;
    }
    if (line.sportText === null) continue; // đã báo "Vui lòng chọn môn"
    const sport = sportByName.get(nameKey(line.sportText));
    const existing = dbByName.get(key);
    if (existing) {
      if (!sport) {
        errors.add(SHEET_COURTS, line.row, 1, ROW_MESSAGES.sportNotFound(line.sportText));
      } else if (sport.id !== existing.sportId) {
        const current = sportById.get(existing.sportId)?.name ?? "";
        errors.add(SHEET_COURTS, line.row, 1, ROW_MESSAGES.courtOtherSport(current));
      }
      continue; // cùng môn: không đổi (kể cả môn đã ngừng – chỉ sân MỚI cần môn đang hoạt động)
    }
    const near = dbByFold.get(foldKey(line.name));
    if (near) {
      errors.add(SHEET_COURTS, line.row, 0, ROW_MESSAGES.courtNearDuplicate(near.name));
      continue;
    }
    if (!sport) {
      errors.add(SHEET_COURTS, line.row, 1, ROW_MESSAGES.sportNotFound(line.sportText));
      continue;
    }
    if (!sport.isActive) {
      errors.add(SHEET_COURTS, line.row, 1, SPORT_INACTIVE_MESSAGE);
      continue;
    }
    newCourts.set(key, { name: line.name, sportId: sport.id, row: line.row });
  }

  // ---- Sheet "Bảng giá" ----
  const priceLines: PriceLine[] = parsed.priceRows.map((r) => {
    const courtCell = parseCourtName(cellOf(r, 0));
    const day = parseDay(cellOf(r, 1));
    const start = parseTime(cellOf(r, 2), "start");
    const end = parseTime(cellOf(r, 3), "end");
    const price = parsePrice(cellOf(r, 4));
    // Tên sân phải là sân trong DB hoặc ở sheet "Sân con" (kể cả dòng đang lỗi, tránh lỗi dây chuyền)
    if (!courtCell.ok) errors.add(SHEET_PRICES, r.row, 0, courtCell.message);
    else if (nameKey(courtCell.value) === EXAMPLE_KEY) {
      errors.add(SHEET_PRICES, r.row, 0, ROW_MESSAGES.exampleRow);
    } else if (!knownKey.has(nameKey(courtCell.value))) {
      const near = knownFold.get(foldKey(courtCell.value));
      errors.add(
        SHEET_PRICES,
        r.row,
        0,
        near === undefined
          ? ROW_MESSAGES.courtNotFound(courtCell.value)
          : ROW_MESSAGES.courtNearDuplicate(near),
      );
    }
    if (!day.ok) errors.add(SHEET_PRICES, r.row, 1, day.message);
    if (!start.ok) errors.add(SHEET_PRICES, r.row, 2, start.message);
    if (!end.ok) errors.add(SHEET_PRICES, r.row, 3, end.message);
    if (!price.ok) errors.add(SHEET_PRICES, r.row, 4, price.message);
    return {
      row: r.row,
      courtText: courtCell.ok ? courtCell.value : null,
      day: day.ok ? day.value : null,
      start: start.ok ? start.value : null,
      end: end.ok ? end.value : null,
      price: price.ok ? price.value : null,
    };
  });

  // Giờ kết thúc sau giờ bắt đầu; khung trong giờ mở cửa hiện tại của cụm (BR-03, BR-10)
  const validSlot = (l: PriceLine): l is PriceLine & { start: string; end: string } =>
    l.start !== null && l.end !== null && hhmmToMinutes(l.end) > hhmmToMinutes(l.start);
  for (const line of priceLines) {
    if (line.start === null || line.end === null) continue;
    if (!validSlot(line)) {
      errors.add(SHEET_PRICES, line.row, 3, PRICING_MESSAGES.endAfterStart);
      continue;
    }
    const slot = slotOf({ startTime: line.start, endTime: line.end });
    if (!isWithinHours(slot, open, close)) {
      errors.add(
        SHEET_PRICES,
        line.row,
        slot.start < open ? 2 : 3,
        withinHoursMessage(venue.openTime, venue.closeTime),
      );
    }
  }

  // Theo (sân, thứ): tối đa 48 khung, không chồng nhau (báo MỌI cặp, cả hai dòng)
  const groups = new Map<string, (PriceLine & { start: string; end: string })[]>();
  for (const line of priceLines) {
    if (line.courtText === null || line.day === null || !validSlot(line)) continue;
    pushTo(groups, `${nameKey(line.courtText)}|${line.day}`, line);
  }
  for (const group of groups.values()) {
    if (group.length > MAX_RULES_PER_DAY) {
      for (const line of group) errors.add(SHEET_PRICES, line.row, 2, PRICING_MESSAGES.rulesMax);
    }
    const slots = group.map((l) => slotOf({ startTime: l.start, endTime: l.end }));
    const overlapRows = new Map<number, number[]>();
    for (const [i, j] of findAllOverlaps(slots)) {
      const a = group[i];
      const b = group[j];
      if (!a || !b) continue;
      pushTo(overlapRows, a.row, b.row);
      pushTo(overlapRows, b.row, a.row);
    }
    for (const [row, others] of overlapRows) {
      errors.add(
        SHEET_PRICES,
        row,
        2,
        ROW_MESSAGES.overlap([...new Set(others)].sort((x, y) => x - y)),
      );
    }
  }

  // ---- Kết quả lỗi ----
  const sortedErrors = errors.sorted();
  const errorCount = new Set(sortedErrors.map((e) => `${e.sheet}|${e.row}`)).size;
  const kept = sortedErrors.slice(0, IMPORT_LIMITS.maxErrors);
  const errorsTruncated = sortedErrors.length - kept.length;

  const empty: Plan = {
    errors: kept,
    errorsTruncated,
    warnings: [],
    courts: [],
    summary: {
      courtsCreated: 0,
      courtsReplaced: 0,
      rulesWritten: 0,
      courtsUnchanged: 0,
      errorCount,
      warningCount: 0,
    },
    planKey: "",
    hasChanges: false,
  };
  if (sortedErrors.length > 0) return empty;

  // ---- Quyết định theo sân (BR-07) ----
  const rulesByCourt = new Map<string, PlannedRule[]>();
  for (const line of priceLines) {
    if (line.courtText === null || line.day === null || line.price === null) continue;
    if (line.start === null || line.end === null) continue;
    pushTo(rulesByCourt, nameKey(line.courtText), {
      dayOfWeek: line.day,
      startTime: line.start,
      endTime: line.end,
      pricePerHour: line.price,
    });
  }

  const dbRulesByCourt = new Map<number, StateRule[]>();
  for (const r of state.rules) pushTo(dbRulesByCourt, r.courtId, r);

  const warnings: PlanWarning[] = [];
  const planned: PlannedCourt[] = [];

  const dayViews = (rules: PlannedRule[]): PlanDay[] =>
    [1, 2, 3, 4, 5, 6, 0].map((dayOfWeek) => {
      const dayRules = rules.filter((r) => r.dayOfWeek === dayOfWeek).sort(byRuleOrder);
      return {
        dayOfWeek,
        rules: dayRules.map((r) => ({
          startTime: r.startTime,
          endTime: r.endTime,
          pricePerHour: r.pricePerHour.toString(),
        })),
        gaps: findGaps(dayRules.map(slotOf), open, close).map((g) => ({
          startTime: minutesToHhmm(g.start),
          endTime: minutesToHhmm(g.end),
        })),
      };
    });

  for (const court of state.courts) {
    const key = nameKey(court.name);
    const before = dbRulesByCourt.get(court.id) ?? [];
    const fileRules = [...(rulesByCourt.get(key) ?? [])].sort(byRuleOrder);
    const sportName = sportById.get(court.sportId)?.name ?? "";
    const upcoming = state.upcomingBookings.get(court.id) ?? 0;
    const replace = fileRules.length > 0 && !sameRuleSet(fileRules, before);
    planned.push({
      courtId: court.id,
      name: court.name,
      sportId: court.sportId,
      sportName,
      isActive: court.isActive,
      status: replace ? "REPLACE" : "UNCHANGED",
      ruleCountBefore: before.length,
      ruleCountAfter: replace ? fileRules.length : before.length,
      upcomingBookingCount: upcoming,
      days: replace ? dayViews(fileRules) : [],
      rules: replace ? fileRules : [],
    });
    if (!replace) continue;
    if (!court.isActive) {
      warnings.push({
        courtName: court.name,
        dayOfWeek: null,
        code: "COURT_INACTIVE",
        message: `${court.name} – Sân đang ngừng nhận đơn`,
      });
    }
    if (upcoming > 0) {
      warnings.push({
        courtName: court.name,
        dayOfWeek: null,
        code: "UPCOMING_BOOKINGS",
        message: `${court.name} có ${upcoming} đơn sắp tới, giữ nguyên giá đã đặt`,
      });
    }
    // Ngày đang có khung mà bản mới không còn khung nào
    for (const dayOfWeek of [1, 2, 3, 4, 5, 6, 0]) {
      const had = before.some((r) => r.dayOfWeek === dayOfWeek);
      const has = fileRules.some((r) => r.dayOfWeek === dayOfWeek);
      if (had && !has) {
        warnings.push({
          courtName: court.name,
          dayOfWeek,
          code: "DAY_EMPTIED",
          message: `${court.name} – ${dayLabel(dayOfWeek)}: sẽ không còn khung giá nào`,
        });
      }
    }
  }

  for (const created of newCourts.values()) {
    const fileRules = [...(rulesByCourt.get(nameKey(created.name)) ?? [])].sort(byRuleOrder);
    planned.push({
      courtId: null,
      name: created.name,
      sportId: created.sportId,
      sportName: sportById.get(created.sportId)?.name ?? "",
      isActive: true,
      status: "NEW",
      ruleCountBefore: 0,
      ruleCountAfter: fileRules.length,
      upcomingBookingCount: 0,
      days: dayViews(fileRules),
      rules: fileRules,
    });
    if (fileRules.length === 0) {
      warnings.push({
        courtName: created.name,
        dayOfWeek: null,
        code: "PRICE_GAP",
        message: `${created.name} – chưa có bảng giá`,
      });
    }
  }

  // Khoảng chưa có giá trong giờ mở cửa hiện tại, từng ngày của sân NEW (có khung) / REPLACE
  for (const court of planned) {
    if (court.status === "UNCHANGED" || court.ruleCountAfter === 0) continue;
    const before = court.courtId === null ? [] : (dbRulesByCourt.get(court.courtId) ?? []);
    for (const day of court.days) {
      if (day.gaps.length === 0) continue;
      // Ngày bị trống hẳn mà trước đó có khung đã có cảnh báo DAY_EMPTIED
      if (day.rules.length === 0 && before.some((r) => r.dayOfWeek === day.dayOfWeek)) continue;
      warnings.push({
        courtName: court.name,
        dayOfWeek: day.dayOfWeek,
        code: "PRICE_GAP",
        message: `${court.name} – ${dayLabel(day.dayOfWeek)}: Chưa có giá ${day.gaps
          .map((g) => `${g.startTime} – ${g.endTime}`)
          .join(", ")}`,
      });
    }
  }

  const hasChanges = planned.some((c) => c.status !== "UNCHANGED");
  if (!venue.isActive && hasChanges) {
    warnings.push({
      courtName: "",
      dayOfWeek: null,
      code: "VENUE_INACTIVE",
      message: "Cụm sân đang ngừng hoạt động, các sân con chưa nhận đơn",
    });
  }

  const WARNING_RANK: Record<WarningCode, number> = {
    VENUE_INACTIVE: 0,
    COURT_INACTIVE: 1,
    UPCOMING_BOOKINGS: 2,
    DAY_EMPTIED: 3,
    PRICE_GAP: 4,
  };
  // Cảnh báo của cụm trước, rồi theo tên sân, ngày, loại
  warnings.sort(
    (a, b) =>
      (b.code === "VENUE_INACTIVE" ? 1 : 0) - (a.code === "VENUE_INACTIVE" ? 1 : 0) ||
      compareNames(a.courtName, b.courtName) ||
      (a.dayOfWeek ?? -1) - (b.dayOfWeek ?? -1) ||
      WARNING_RANK[a.code] - WARNING_RANK[b.code],
  );
  planned.sort((a, b) => compareNames(a.name, b.name));

  const changed = planned.filter((c) => c.status !== "UNCHANGED");
  const summary: PlanSummary = {
    courtsCreated: planned.filter((c) => c.status === "NEW").length,
    // Sân cũ bị thay + sân mới có ≥ 1 khung (QA-2)
    courtsReplaced: changed.filter((c) => c.status === "REPLACE" || c.ruleCountAfter > 0).length,
    rulesWritten: changed.reduce((n, c) => n + c.ruleCountAfter, 0),
    courtsUnchanged: planned.filter((c) => c.status === "UNCHANGED").length,
    errorCount: 0,
    warningCount: warnings.length,
  };

  return {
    errors: [],
    errorsTruncated: 0,
    warnings,
    courts: planned,
    summary,
    planKey: computePlanKey(state, planned),
    hasChanges,
  };
};

// ----- planKey -----

// SHA-256 của JSON chuẩn hoá: giờ mở cửa; sân con của cụm (id, tên, môn) theo id; các sân sẽ tạo
// (tên, môn, khung); với mỗi sân REPLACE: khung cũ (id, ngày, giờ, giá) và khung mới. Đơn đặt mới và
// sân đổi trạng thái chỉ đổi CẢNH BÁO nên không nằm trong khoá (không gây 409); có người sửa bảng giá
// của sân sắp bị thay thì khoá đổi → 409 (TL-3).
const computePlanKey = (state: VenueState, planned: PlannedCourt[]): string => {
  const ruleKey = (r: PlannedRule) => [
    r.dayOfWeek,
    r.startTime,
    r.endTime,
    r.pricePerHour.toString(),
  ];
  const dbRules = new Map<number, StateRule[]>();
  for (const r of state.rules) pushTo(dbRules, r.courtId, r);
  const canonical = {
    hours: [state.venue.openTime, state.venue.closeTime],
    courts: [...state.courts].sort((a, b) => a.id - b.id).map((c) => [c.id, c.name, c.sportId]),
    created: planned
      .filter((c) => c.status === "NEW")
      .sort((a, b) => (nameKey(a.name) < nameKey(b.name) ? -1 : 1))
      .map((c) => [c.name, c.sportId, c.rules.map(ruleKey)]),
    replaced: planned
      .filter((c) => c.status === "REPLACE")
      .sort((a, b) => (a.courtId ?? 0) - (b.courtId ?? 0))
      .map((c) => [
        c.courtId,
        [...(dbRules.get(c.courtId ?? 0) ?? [])]
          .sort((a, b) => a.id - b.id)
          .map((r) => [r.id, r.dayOfWeek, r.startTime, r.endTime, r.pricePerHour.toString()]),
        c.rules.map(ruleKey),
      ]),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
};
