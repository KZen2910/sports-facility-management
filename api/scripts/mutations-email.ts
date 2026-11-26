// Đột biến cho mutation test của email (test-cases email TC-110). Mỗi đột biến thay một đoạn mã nguồn
// (lần xuất hiện ĐẦU TIÊN) trong bộ nhớ lúc Vite transform – KHÔNG sửa file trên đĩa. Chạy:
//   cd api && npx tsx scripts/mutate-email.ts          (mọi đột biến)
//   cd api && npx tsx scripts/mutate-email.ts 3 9      (chỉ đột biến 3 và 9)
// Mỗi đột biến phải làm ít nhất 1 test trong `tests` đỏ ("bị bắt").
import type { Mutation } from "./mutation.types";

const N = "src/modules/notifications/";
const t = (name: string) => `${N}${name}`;
const BOOKING = "src/modules/bookings/booking.service.ts";
const CANCEL = "src/modules/bookings/booking.cancel.service.ts";

export const MUTATIONS: Mutation[] = [
  {
    name: "(1) notify vào trong callback $transaction (trong run của withDeadlockRetry)",
    replace: [
      {
        file: BOOKING,
        from: "        return toBookingView(created);\n      }, LOCKING_TX_OPTIONS),",
        to: '        notify({ kind: "BOOKING_CONFIRMED", bookingId: created.id });\n        return toBookingView(created);\n      }, LOCKING_TX_OPTIONS),',
      },
      {
        file: BOOKING,
        from: '  notify({ kind: "BOOKING_CONFIRMED", bookingId: view.id });\n  return view;',
        to: "  return view;",
      },
    ],
    tests: [t("notifications.resilience.int.test.ts")],
  },
  {
    name: "(2) chờ gửi xong rồi mới trả response",
    replace: [
      {
        file: BOOKING,
        from: 'import { notify } from "../notifications/notify";',
        to: 'import { notify } from "../notifications/notify";\nimport { pendingCount } from "../notifications/dispatcher";',
      },
      {
        file: BOOKING,
        from: '  notify({ kind: "BOOKING_CONFIRMED", bookingId: view.id });\n  return view;',
        to: '  notify({ kind: "BOOKING_CONFIRMED", bookingId: view.id });\n  while (pendingCount() > 0) await new Promise((r) => setTimeout(r, 5));\n  return view;',
      },
    ],
    tests: [t("notifications.resilience.int.test.ts")],
  },
  {
    name: "(3) gọi notify trước khi biết câu UPDATE đổi được dòng",
    replace: [
      {
        file: CANCEL,
        from: "  await cancelOne(bookingId, actor, now);\n",
        to: '  notify({ kind: "BOOKING_CANCELLED_BY_CUSTOMER", bookingId });\n  await cancelOne(bookingId, actor, now);\n',
      },
    ],
    tests: [t("notifications.cancel.int.test.ts"), t("notifications.concurrency.int.test.ts")],
  },
  {
    name: "(4) bỏ escape trong tag html",
    replace: [
      {
        file: t("templates/html.ts"),
        from: "  return escapeHtml(String(value));",
        to: "  return String(value);",
      },
    ],
    tests: [t("templates/html.test.ts"), t("notifications.security.int.test.ts")],
  },
  {
    name: "(5) đưa tên cụm (dữ liệu nhập tay) vào tiêu đề",
    replace: [
      {
        file: t("templates/render.ts"),
        from: "`Xác nhận đặt sân – Đơn #${booking.id} – ${formatDate(booking.startAt)}`",
        to: "`Xác nhận đặt sân – Đơn #${booking.id} – ${formatDate(booking.startAt)} – ${booking.venueName}`",
      },
    ],
    tests: [t("templates/templates.test.ts"), t("notifications.booking.int.test.ts")],
  },
  {
    name: "(6) `to` kèm tên hiển thị",
    replace: [
      {
        file: t("dispatcher.ts"),
        from: "    to,\n    subject: rendered.subject,",
        to: '    to: `"Khách" <${to}>`,\n    subject: rendered.subject,',
      },
    ],
    tests: [t("notifications.booking.int.test.ts")],
  },
  {
    name: "(7) đảo thứ tự chờ thử lại (2 phút rồi 30 giây)",
    replace: [
      {
        file: t("retry.ts"),
        from: "[30_000, 120_000]",
        to: "[120_000, 30_000]",
      },
    ],
    tests: [t("retry.test.ts")],
  },
  {
    name: "(8) coi SMTP 5xx là lỗi tạm thời",
    replace: [
      {
        file: t("retry.ts"),
        from: "responseCode >= 500 && responseCode <= 599",
        to: "responseCode >= 600 && responseCode <= 699",
      },
    ],
    tests: [t("retry.test.ts")],
  },
  {
    name: "(9) bỏ kiểm @demo.local khi production",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: 'if (opts.nodeEnv === "production" && isDemoDomain(email)) {',
        to: "if (false) {",
      },
    ],
    tests: [t("recipientGuard.test.ts"), t("notifications.guard.int.test.ts")],
  },
  {
    name: "(10) hạn mức 20 → 21 email / 24 giờ",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: "export const RECIPIENT_LIMIT = 20;",
        to: "export const RECIPIENT_LIMIT = 21;",
      },
    ],
    tests: [t("recipientGuard.test.ts"), t("notifications.guard.int.test.ts")],
  },
  {
    name: "(11) bỏ maskEmail trong log",
    replace: [
      {
        file: t("log.ts"),
        from: 'to === undefined ? "-" : maskEmail(to).replace(',
        to: 'to === undefined ? "-" : to.replace(',
      },
    ],
    tests: [t("log.test.ts"), t("notifications.resilience.int.test.ts")],
  },
  {
    name: "(12) log err.message",
    replace: [
      {
        file: t("log.ts"),
        from: "export const errorCodeOf = (err: unknown): string => {\n",
        to: "export const errorCodeOf = (err: unknown): string => {\n  if (err instanceof Error && err.message) return err.message;\n",
      },
    ],
    tests: [t("log.test.ts"), t("notifications.resilience.int.test.ts")],
  },
  {
    name: "(13) bỏ điều kiện cancelled_at = now khi đọc buổi đã huỷ",
    replace: [
      {
        file: t("email.load.ts"),
        from: "  cancelledAt: by.cancelledAt,\n",
        to: "",
      },
    ],
    tests: [t("notifications.cancel.int.test.ts")],
  },
  {
    name: "(14) sự kiện 7 có link /account/bookings",
    replace: [
      {
        file: t("templates/render.ts"),
        from: '      contact,\n      { type: "p", text: CONTACT_VENUE },',
        to: '      contact,\n      { type: "p", text: CONTACT_VENUE },\n      { type: "links", links: [myBookingsLink({ webUrl: "http://localhost:3000" })] },',
      },
    ],
    tests: [t("templates/templates.test.ts"), t("notifications.people.int.test.ts")],
  },
  {
    name: "(15) không chuẩn hoá WEB_URL (giữ '/' cuối)",
    replace: [
      {
        file: "src/config/envSchema.ts",
        from: "  return url.origin;",
        to: "  return raw;",
      },
    ],
    tests: ["src/config/envSchema.test.ts"],
  },
  {
    name: "(16) bỏ .catch ở promise nền",
    replace: [
      {
        file: t("dispatcher.ts"),
        from: "    .catch((err: unknown) => {\n",
        to: "    .then((err: unknown) => {\n      if (err === undefined) return;\n",
      },
    ],
    tests: [t("notify.test.ts"), t("notifications.resilience.int.test.ts")],
  },
  {
    name: "(17) bảng không giới hạn 50 dòng",
    replace: [
      {
        file: t("templates/render.ts"),
        from: "  const shown = sorted.slice(0, TABLE_LIMIT);",
        to: "  const shown = sorted;",
      },
    ],
    tests: [t("templates/templates.test.ts")],
  },
  // ----- Sửa theo review / QA (2026-11-26) -----
  {
    name: "(18) hết timeout 10 giây phía mình vẫn thử lại (BUG-01)",
    replace: [
      {
        file: t("retry.ts"),
        from: "isPermanentError(err) || outcomeUnknown ? undefined",
        to: "isPermanentError(err) ? undefined",
      },
    ],
    tests: [t("retry.test.ts"), t("notify.test.ts")],
  },
  {
    name: "(19) bỏ hạn mức tổng email / 24 giờ (M-2)",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: 'if (all.length >= globalLimit) return { ok: false, reason: "global_limit" };',
        to: "",
      },
    ],
    tests: [t("recipientGuard.test.ts"), t("notifications.guard.int.test.ts")],
  },
  {
    name: "(20) khoá đếm Gmail không bỏ dấu chấm (M-2)",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: '    local = local.replaceAll(".", "");\n',
        to: "",
      },
    ],
    tests: [t("recipientGuard.test.ts"), t("notifications.guard.int.test.ts")],
  },
  {
    name: "(21) production không bắt buộc STARTTLS (M-1)",
    replace: [
      {
        file: t("mailer.ts"),
        from: "requireTLS: !env.SMTP_SECURE",
        to: "requireTLS: false",
      },
    ],
    tests: [t("mailer.test.ts")],
  },
  {
    name: '(22) SMTP_FROM cho phép , ; " trong tên hiển thị (L-1)',
    replace: [
      {
        file: "src/config/envSchema.ts",
        from: '/^(?:[^<>\\r\\n,;"]*<',
        to: "/^(?:[^<>\\r\\n]*<",
      },
    ],
    tests: ["src/config/envSchema.test.ts"],
  },
  {
    name: "(23) bỏ lưới chống lỗi khi ghi log việc nền (L-3)",
    replace: [
      {
        file: t("dispatcher.ts"),
        from: "      try {\n        logEmail({",
        to: "      {\n        logEmail({",
      },
      {
        file: t("dispatcher.ts"),
        from: "      } catch {\n        // bỏ qua: không còn chỗ nào an toàn để báo\n      }\n",
        to: "      }\n",
      },
      {
        file: t("dispatcher.ts"),
        from: "    .catch(() => undefined);",
        to: "    ;",
      },
    ],
    tests: [t("notify.test.ts")],
  },
  {
    name: "(24) bỏ rào NODE_ENV=test của hàm chỉ dùng cho test",
    replace: [
      {
        file: t("dispatcher.ts"),
        from: '  if (env.NODE_ENV !== "test") throw',
        to: '  if (env.NODE_ENV === "never") throw',
      },
    ],
    tests: [t("dispatcher.testOnly.test.ts")],
  },
  {
    name: "(25) buổi 'vẫn giữ' tính cả buổi bắt đầu đúng +24 giờ",
    replace: [
      {
        file: t("email.load.ts"),
        from: "b.startAt.getTime() < now + DAY_MS",
        to: "b.startAt.getTime() <= now + DAY_MS",
      },
    ],
    tests: [t("email.load.test.ts")],
  },
  {
    name: "(26) bỏ hạn mức 10 email / tài khoản / 24 giờ (M-2 bổ sung)",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: 'if (accountTimes.length >= accountLimit) return { ok: false, reason: "account_limit" };',
        to: "",
      },
    ],
    tests: [t("recipientGuard.test.ts"), t("notifications.guard.int.test.ts")],
  },
  {
    name: "(27) thư do Quản lý gây ra cũng bị chặn / tính hạn mức",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: "      if (byAdmin) return { ok: true };",
        to: "      if (byAdmin && false) return { ok: true };",
      },
    ],
    tests: [t("recipientGuard.test.ts"), t("notifications.guard.int.test.ts")],
  },
  {
    name: "(28) cảnh báo chạm hạn mức tổng mỗi lần (không giới hạn 1 lần / giờ)",
    replace: [
      {
        file: t("recipientGuard.ts"),
        from: "lastGlobalWarnAt === null || at - lastGlobalWarnAt >= GLOBAL_LIMIT_WARN_INTERVAL_MS",
        to: "true",
      },
    ],
    tests: [t("recipientGuard.test.ts")],
  },
];
