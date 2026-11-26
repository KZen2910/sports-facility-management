// Đột biến cho mutation test của trang tổng quan admin (test-cases admin-dashboard TC-110). Mỗi đột
// biến thay một đoạn mã nguồn (lần xuất hiện ĐẦU TIÊN) trong bộ nhớ lúc Vite transform – KHÔNG sửa
// file trên đĩa. Chạy:
//   cd api && npx tsx scripts/mutate-dashboard.ts          (mọi đột biến)
//   cd api && npx tsx scripts/mutate-dashboard.ts 3 9      (chỉ đột biến 3 và 9)
// Mỗi đột biến phải làm ít nhất 1 test trong `tests` đỏ ("bị bắt").
import type { Mutation } from "./mutation.types";

const D = "src/modules/admin-dashboard/";
const f = (name: string) => `${D}dashboard.${name}`;

const REV = [f("revenue.int.test.ts")];
const TODAY = [f("today.int.test.ts")];
const OCC = [f("occupancy.int.test.ts")];
const CALC = [f("calc.test.ts")];
const PERIODS = [f("periods.test.ts")];
const AUTHZ = [f("authz.int.test.ts")];

export const MUTATIONS: Mutation[] = [
  {
    name: "(1) REVENUE_STATUSES thêm PENDING",
    replace: [
      {
        file: "src/lib/bookingStatus.ts",
        from: "export const REVENUE_STATUSES = [BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN];",
        to: "export const REVENUE_STATUSES = [\n  BookingStatus.CONFIRMED,\n  BookingStatus.CHECKED_IN,\n  BookingStatus.PENDING,\n];",
      },
    ],
    tests: [...CALC, ...REV],
  },
  {
    name: "(2) bỏ lọc trạng thái doanh thu",
    replace: [
      {
        file: f("sql.ts"),
        from: "      AND b.status IN (${Prisma.join(REVENUE_STATUSES)})\n",
        to: "",
      },
    ],
    tests: REV,
  },
  {
    name: "(3) start_at <= t1 thay <",
    replace: [
      {
        file: f("sql.ts"),
        from: "Prisma.sql`b.start_at >= ${r.gte} AND b.start_at < ${r.lt}`",
        to: "Prisma.sql`b.start_at >= ${r.gte} AND b.start_at <= ${r.lt}`",
      },
    ],
    tests: REV,
  },
  {
    name: "(4) bỏ + 420 (giờ VN) ở SQL lấp đầy",
    replace: [
      {
        file: f("sql.ts"),
        from: "MINUTE(b.start_at) + 420) % 1440 AS s",
        to: "MINUTE(b.start_at) + 0) % 1440 AS s",
      },
    ],
    tests: OCC,
  },
  {
    name: "(5) tuần bắt đầu Chủ Nhật",
    replace: [
      {
        file: f("periods.ts"),
        from: "const weekFrom = weekStartOf(today);",
        to: "const weekFrom = addDaysToDateString(weekStartOf(addDaysToDateString(today, 1)), -1);",
      },
    ],
    tests: [...PERIODS, ...REV],
  },
  {
    name: "(6) tháng trước = 30 ngày trước",
    replace: [
      {
        file: f("periods.ts"),
        from: "const prevMonthFrom = addMonthsToMonthStart(monthFrom, -1);",
        to: "const prevMonthFrom = addDaysToDateString(monthFrom, -30);",
      },
    ],
    tests: [...PERIODS, ...REV],
  },
  {
    name: "(7) scanTo = cuối tháng thay max(to)",
    replace: [
      {
        file: f("periods.ts"),
        from: 'return vnDateRange(starts[0] ?? "", ends[ends.length - 1] ?? "");',
        to: 'return vnDateRange(starts[0] ?? "", periods[2]?.to ?? "");',
      },
    ],
    tests: [...PERIODS, ...REV],
  },
  {
    name: "(8) làm tròn ROUND_HALF_EVEN (−4,5 → −4)",
    replace: [
      {
        file: f("calc.ts"),
        from: ".toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);",
        to: ".toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_EVEN);",
      },
    ],
    tests: [...CALC, ...REV],
  },
  {
    name: "(9) direction lấy theo changePercent đã làm tròn",
    replace: [
      {
        file: f("calc.ts"),
        from: 'const direction: Direction = diff.isZero() ? "same" : diff.isPositive() ? "up" : "down";',
        to: 'const rounded = previous.isZero() ? diff : diff.times(100).dividedBy(previous).round();\n  const direction: Direction = rounded.isZero() ? "same" : rounded.isPositive() ? "up" : "down";',
      },
    ],
    tests: [...CALC, ...REV],
  },
  {
    name: "(10) kỳ trước 0 → changePercent 0 thay null",
    replace: [
      {
        file: f("calc.ts"),
        from: "if (previous.isZero()) return { direction, changePercent: null };",
        to: "if (previous.isZero()) return { direction, changePercent: 0 };",
      },
    ],
    tests: [...CALC, ...REV],
  },
  {
    name: "(11) tiền đổi qua Number",
    replace: [
      {
        file: f("sql.ts"),
        from: 'new Prisma.Decimal(v === null || v === undefined ? "0" : String(v));',
        to: "new Prisma.Decimal(Number(v ?? 0));",
      },
    ],
    tests: [f("sql.test.ts"), ...REV],
  },
  {
    name: "(12) bỏ GREATEST(s, open_min)",
    replace: [{ file: f("sql.ts"), from: "GREATEST(x.s, x.open_min) AS cs", to: "x.s AS cs" }],
    tests: OCC,
  },
  {
    name: "(13) bỏ LEAST(…, close_min)",
    replace: [
      { file: f("sql.ts"), from: "LEAST(x.s + x.dur, x.close_min) AS ce", to: "x.s + x.dur AS ce" },
    ],
    tests: OCC,
  },
  {
    name: "(14) bỏ kẹp min(booked, cap)",
    replace: [
      {
        file: f("calc.ts"),
        from: "Math.round((Math.min(booked, capacity) * 100) / capacity)",
        to: "Math.round((booked * 100) / capacity)",
      },
      {
        file: f("calc.ts"),
        from: "totalBooked += Math.min(used, cap);",
        to: "totalBooked += used;",
      },
    ],
    tests: [...CALC, ...OCC],
  },
  {
    name: "(15) sức chứa đếm cả sân ngừng",
    replace: [
      {
        file: f("service.ts"),
        from: "courts: { where: { isActive: true }, select: { id: true } },",
        to: "courts: { select: { id: true } },",
      },
    ],
    tests: OCC,
  },
  {
    name: "(16) không loại cụm ngừng",
    replace: [
      {
        file: f("service.ts"),
        from: "where: { isActive: true, ...(venueId !== undefined ? { id: venueId } : {}) },",
        to: "where: { ...(venueId !== undefined ? { id: venueId } : {}) },",
      },
    ],
    tests: OCC,
  },
  {
    name: "(17) lấp đầy tính đơn CANCELLED",
    replace: [
      {
        file: f("sql.ts"),
        from: "          AND b.status IN (${Prisma.join(HOLDING_STATUSES)})\n          AND b.court_id IN (${Prisma.join(activeCourtIds)})",
        to: "          AND b.court_id IN (${Prisma.join(activeCourtIds)})",
      },
    ],
    tests: OCC,
  },
  {
    name: "(18) upcoming bỏ gte: now",
    replace: [
      {
        file: f("service.ts"),
        from: "startAt: { gte: now, lt: day.lt },",
        to: "startAt: { gte: day.gte, lt: day.lt },",
      },
    ],
    tests: TODAY,
  },
  {
    name: "(19) upcoming gồm CHECKED_IN",
    replace: [
      {
        file: f("service.ts"),
        from: "status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },",
        to: "status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN] },",
      },
    ],
    tests: TODAY,
  },
  {
    name: "(20) take: 6",
    replace: [
      { file: f("service.ts"), from: "take: UPCOMING_LIMIT,", to: "take: UPCOMING_LIMIT + 1," },
    ],
    tests: TODAY,
  },
  {
    name: "(21) select thêm email / phone",
    replace: [
      {
        file: f("service.ts"),
        from: "user: { select: { name: true } },",
        to: "user: { select: { name: true, email: true, phone: true } },",
      },
    ],
    tests: [f("query.int.test.ts")],
  },
  {
    name: "(22) created đếm theo start_at",
    replace: [
      {
        file: f("sql.ts"),
        from: "WHERE b.created_at >= ${day.gte} AND b.created_at < ${day.lt} ${filter}) AS created",
        to: "WHERE b.start_at >= ${day.gte} AND b.start_at < ${day.lt} ${filter}) AS created",
      },
    ],
    tests: TODAY,
  },
  {
    name: "(23) cancelled không lọc cụm",
    replace: [
      {
        file: f("sql.ts"),
        from: "WHERE b.cancelled_at >= ${day.gte} AND b.cancelled_at < ${day.lt} ${filter}) AS cancelled",
        to: "WHERE b.cancelled_at >= ${day.gte} AND b.cancelled_at < ${day.lt}) AS cancelled",
      },
    ],
    tests: TODAY,
  },
  {
    name: "(24) OT lte: now",
    replace: [
      {
        file: f("service.ts"),
        from: "where: { dueAt: { lt: now }, status: { not: TaskStatus.DONE } },",
        to: "where: { dueAt: { lte: now }, status: { not: TaskStatus.DONE } },",
      },
    ],
    tests: [f("overdue.int.test.ts")],
  },
  {
    name: "(25) OT bỏ status ≠ DONE",
    replace: [
      {
        file: f("service.ts"),
        from: "where: { dueAt: { lt: now }, status: { not: TaskStatus.DONE } },",
        to: "where: { dueAt: { lt: now } },",
      },
    ],
    tests: [f("overdue.int.test.ts")],
  },
  {
    name: "(26) bỏ requireRole",
    replace: [
      {
        file: f("routes.ts"),
        from: "adminDashboardRouter.use(noStore, requireAuth, requireRole(Role.ADMIN));",
        to: "adminDashboardRouter.use(noStore, requireAuth);\nvoid requireRole;\nvoid Role;",
      },
    ],
    tests: AUTHZ,
  },
  {
    name: "(27) bỏ noStore",
    replace: [
      {
        file: f("routes.ts"),
        from: "adminDashboardRouter.use(noStore, requireAuth, requireRole(Role.ADMIN));",
        to: "adminDashboardRouter.use(requireAuth, requireRole(Role.ADMIN));\nvoid noStore;",
      },
    ],
    tests: AUTHZ,
  },
  {
    name: "(28) validate đặt trước requireRole",
    replace: [
      {
        file: f("routes.ts"),
        from: "adminDashboardRouter.use(noStore, requireAuth, requireRole(Role.ADMIN));",
        to: "adminDashboardRouter.use(noStore, requireAuth);",
      },
      {
        file: f("routes.ts"),
        from: 'adminDashboardRouter.get("/revenue", validate(venueQuerySchema, "query"), controller.revenue);',
        to: 'adminDashboardRouter.get(\n  "/revenue",\n  validate(venueQuerySchema, "query"),\n  requireRole(Role.ADMIN),\n  controller.revenue,\n);',
      },
    ],
    tests: AUTHZ,
  },
  {
    name: "(29) 404 cụm không tồn tại đổi thành 200 rỗng",
    replace: [
      {
        file: f("service.ts"),
        from: "  if (!venue) throw venueNotFound();",
        to: "  if (!venue) return [];",
      },
    ],
    tests: AUTHZ,
  },
  {
    name: "(30) range mặc định 30",
    replace: [{ file: f("schema.ts"), from: '.default("7")', to: '.default("30")' }],
    tests: [f("schema.test.ts"), ...OCC],
  },
];
