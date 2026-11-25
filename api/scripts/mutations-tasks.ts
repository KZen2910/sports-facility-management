// Đột biến cho mutation test của tasks (test-cases TC-133). Mỗi đột biến thay một đoạn mã nguồn
// (lần xuất hiện ĐẦU TIÊN) trong bộ nhớ lúc Vite transform – KHÔNG sửa file trên đĩa. Chạy:
//   cd api && npx tsx scripts/mutate-tasks.ts          (mọi đột biến)
//   cd api && npx tsx scripts/mutate-tasks.ts 3 9      (chỉ đột biến 3 và 9)
// Mỗi đột biến phải làm ít nhất 1 test trong `tests` đỏ ("bị bắt").

export type Mutation = {
  name: string;
  replace: Array<{ file: string; from: string; to: string }>;
  // File test chạy cho đột biến này (đường dẫn tương đối thư mục api)
  tests: string[];
};

// Chuẩn hoá xuống dòng CRLF → LF trước khi so / thay (file trên đĩa Windows có thể là CRLF)
export const toLf = (text: string) => text.replace(/\r\n/g, "\n");

const T = "src/modules/tasks/";
const t = (name: string) => `${T}tasks.${name}`;

export const MUTATIONS: Mutation[] = [
  {
    name: "(1) bỏ câu khoá task_boards",
    replace: [
      {
        file: t("lock.ts"),
        from: "await tx.$queryRaw`SELECT id FROM task_boards WHERE id = 1 FOR UPDATE`;",
        to: "",
      },
    ],
    tests: [t("query.int.test.ts"), t("concurrency.int.test.ts")],
  },
  {
    name: "(2) dời câu khoá xuống sau câu đọc việc",
    replace: [
      {
        file: t("lock.ts"),
        from: "await tx.$queryRaw`SELECT id FROM task_boards WHERE id = 1 FOR UPDATE`;\n        return run(tx);",
        to: "const result = await run(tx);\n        await tx.$queryRaw`SELECT id FROM task_boards WHERE id = 1 FOR UPDATE`;\n        return result;",
      },
    ],
    tests: [t("query.int.test.ts"), t("concurrency.int.test.ts")],
  },
  {
    name: "(3) bỏ kiểm version khi đổi cột",
    replace: [
      {
        file: t("rules.ts"),
        from: "if (input.version !== current.version) throw taskChanged();",
        to: "",
      },
    ],
    tests: [t("rules.test.ts"), t("move.int.test.ts")],
  },
  {
    name: "(4) kiểm version cả khi cùng cột",
    replace: [
      {
        file: t("rules.ts"),
        from: "  if (target === current.status) {",
        to: "  if (input.version !== current.version) throw taskChanged();\n  if (target === current.status) {",
      },
    ],
    tests: [t("rules.test.ts"), t("move.int.test.ts")],
  },
  {
    name: "(5) tăng version khi đổi thứ tự",
    replace: [
      {
        file: t("write.service.ts"),
        from: "data: { position } });",
        to: "data: { position, version: { increment: 1 } } });",
      },
    ],
    tests: [t("move.int.test.ts")],
  },
  {
    name: "(6) bỏ assignee_id = <phiên> ở câu đọc của transition",
    replace: [
      {
        file: t("write.service.ts"),
        from: "where: { id, assigneeId: staffId },",
        to: "where: { id },",
      },
    ],
    tests: [t("staff.int.test.ts")],
  },
  {
    name: "(7) TASK_NOT_FOUND trả 403 thay vì 404",
    replace: [{ file: t("errors.ts"), from: "new AppError(404,", to: "new AppError(403," }],
    tests: [t("staff.int.test.ts")],
  },
  {
    name: "(8) staffTransition cho phép Đã giao → Xong",
    replace: [
      {
        file: t("rules.ts"),
        from: "[TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS], // Bắt đầu",
        to: "[TaskStatus.ASSIGNED, TaskStatus.IN_PROGRESS], [TaskStatus.ASSIGNED, TaskStatus.DONE],",
      },
    ],
    tests: [t("rules.test.ts"), t("staff.int.test.ts")],
  },
  {
    name: "(9) between dùng (a + b) / 2 không floor",
    replace: [
      {
        file: t("position.ts"),
        from: "const p = a + Math.floor((b - a) / 2);",
        to: "const p = (a + b) / 2;",
      },
    ],
    tests: [t("position.test.ts")],
  },
  {
    name: "(10) bỏ id khỏi ORDER BY position, id",
    replace: [
      {
        file: t("position.ts"),
        from: "x.position - y.position || x.id - y.id",
        to: "x.position - y.position",
      },
      {
        file: t("service.ts"),
        from: 'orderBy: [{ status: "asc" }, { position: "asc" }, { id: "asc" }],',
        to: 'orderBy: [{ status: "asc" }, { position: "asc" }],',
      },
      {
        file: t("write.service.ts"),
        from: 'orderBy: [{ position: "asc" }, { id: "asc" }],',
        to: 'orderBy: [{ position: "asc" }],',
      },
    ],
    tests: [t("position.test.ts"), t("board.int.test.ts")],
  },
  {
    name: "(11) không xoá completed_at khi rời Xong",
    replace: [
      {
        file: t("rules.ts"),
        from: "data.completedAt = target === TaskStatus.DONE ? now : null;",
        to: "if (target === TaskStatus.DONE) data.completedAt = now;",
      },
    ],
    tests: [t("rules.test.ts"), t("move.int.test.ts")],
  },
  {
    name: "(12) bỏ kiểm cụm ở validateAssignee",
    replace: [
      {
        file: t("lock.ts"),
        from: "...(venueId === null ? {} : { staffVenues: { some: { venueId } } }),",
        to: "",
      },
    ],
    tests: [t("create.int.test.ts")],
  },
  {
    name: "(13) bỏ kiểm lại người làm khi đổi gắn kèm",
    replace: [
      {
        file: t("rules.ts"),
        from: "} else if (attachment !== null && current.assigneeId !== null) {",
        to: "} else if (false && attachment !== null && current.assigneeId !== null) {",
      },
    ],
    tests: [t("rules.test.ts"), t("update.int.test.ts")],
  },
  {
    name: "(14) z.object thay z.strictObject",
    replace: [
      {
        file: t("schema.ts"),
        from: "z.strictObject(shape, { error: objectError });",
        to: "z.object(shape, { error: objectError });",
      },
    ],
    tests: [t("schema.test.ts"), t("create.int.test.ts")],
  },
  {
    name: "(15) bỏ .catch của bộ lọc hạn (sai → 400)",
    replace: [
      {
        file: t("schema.ts"),
        from: "due: z.enum(DUE_FILTERS).optional().catch(undefined),",
        to: "due: z.enum(DUE_FILTERS).optional(),",
      },
    ],
    tests: [t("schema.test.ts"), t("board.int.test.ts")],
  },
  {
    name: "(16) bỏ demoTaskViolation",
    replace: [
      { file: t("rules.ts"), from: "if (!viewer.isDemo) return false;", to: "return false;" },
    ],
    tests: [t("rules.test.ts"), t("demo.int.test.ts")],
  },
  {
    name: "(17) bỏ đếm giới hạn 500",
    replace: [
      { file: t("lock.ts"), from: "if (open >= OPEN_LIMIT) throw limitReached();", to: "" },
    ],
    tests: [t("create.int.test.ts")],
  },
  {
    name: "(18) overdue dùng ≤ now",
    replace: [
      {
        file: t("service.ts"),
        from: "and.push({ dueAt: { lt: now }, status: { not: TaskStatus.DONE } });",
        to: "and.push({ dueAt: { lte: now }, status: { not: TaskStatus.DONE } });",
      },
    ],
    tests: [t("board.int.test.ts")],
  },
  {
    name: "(19) Xong 7 ngày dùng >",
    replace: [
      {
        file: t("service.ts"),
        from: "completedAt: { gte: new Date(now.getTime() - STAFF_DONE_DAYS * DAY_MS) },",
        to: "completedAt: { gt: new Date(now.getTime() - STAFF_DONE_DAYS * DAY_MS) },",
      },
    ],
    tests: [t("staff.int.test.ts")],
  },
  {
    name: "(20) TaskView thêm booking.user",
    replace: [
      {
        file: t("view.ts"),
        from: "select: { id: true, startAt: true, endAt: true, status: true, court: courtSelect },",
        to: "select: { id: true, startAt: true, endAt: true, status: true, court: courtSelect, user: { select: { name: true, email: true, phone: true } } },",
      },
      {
        file: t("view.ts"),
        from: "cancelled: row.booking.status === BookingStatus.CANCELLED,",
        to: "cancelled: row.booking.status === BookingStatus.CANCELLED, ...row.booking,",
      },
    ],
    tests: [t("board.int.test.ts")],
  },
  // ----- Sửa theo review (2026-11-25) -----
  {
    name: "(21) M-1 bỏ trần 50 cột Xong của Việc của tôi",
    replace: [{ file: t("service.ts"), from: "take: STAFF_DONE_LIMIT,", to: "" }],
    tests: [t("staff.int.test.ts")],
  },
  {
    name: "(22) M-2 bỏ giới hạn 50 việc seed khi bật demo",
    replace: [
      {
        file: t("lock.ts"),
        from: "if (seedOpen >= DEMO_OPEN_LIMIT) throw demoLimitReached();",
        to: "",
      },
    ],
    tests: [t("demo.int.test.ts")],
  },
  {
    name: "(23) M-3 không ẩn mô tả với người xem demo",
    replace: [
      {
        file: t("view.ts"),
        from: "description: hidden ? null : row.description,",
        to: "description: row.description,",
      },
    ],
    tests: [t("view.test.ts"), t("demo.int.test.ts")],
  },
  {
    name: "(24) L-3 bỏ 404 cuối router (rơi xuống /api/staff)",
    replace: [
      { file: t("routes.ts"), from: "admin.use(unmatched);", to: "" },
      { file: t("routes.ts"), from: "staff.use(unmatched);", to: "" },
    ],
    tests: [t("query.int.test.ts")],
  },
  {
    name: "(25) L-5 bảng trả lại mô tả",
    replace: [
      { file: t("service.ts"), from: "select: boardTaskSelect,", to: "select: taskSelect," },
      { file: t("service.ts"), from: "select: boardTaskSelect,", to: "select: taskSelect," },
      {
        file: t("service.ts"),
        from: "columns[row.status].push(toBoardTaskView(row));",
        to: "columns[row.status].push(toTaskView(row));",
      },
    ],
    tests: [t("board.int.test.ts"), t("demo.int.test.ts")],
  },
  {
    name: "(26) gợi ý 2: bỏ gắn kèm vẫn kiểm người làm",
    replace: [
      {
        file: t("rules.ts"),
        from: "} else if (attachment !== null && current.assigneeId !== null) {",
        to: "} else if (attachmentChanged && current.assigneeId !== null) {",
      },
    ],
    tests: [t("rules.test.ts"), t("update.int.test.ts")],
  },
  {
    name: "(27) gợi ý 3: PATCH không đổi gì vẫn ghi, tăng version",
    replace: [
      {
        file: t("write.service.ts"),
        from: "if (isNoopUpdate(current, plan.data)) return readView(tx, id, viewer);",
        to: "",
      },
    ],
    tests: [t("update.int.test.ts")],
  },
];
