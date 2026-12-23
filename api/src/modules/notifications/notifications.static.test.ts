import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NotificationType } from "../../generated/prisma/enums";
import { NOTIFICATIONS_READ_LIMIT } from "./notifications.config";
import { idParamsSchema, listQuerySchema, readAllBodySchema } from "./notifications.schema";

// notification-center TC-1818 (quét tĩnh, không DB): schema.prisma + migration khớp thiết kế; TC-1762
// (phần schema Zod): dữ liệu sai bị từ chối; không SQL thô không bind.

const root = path.resolve(__dirname, "../../..");
const schema = readFileSync(path.join(root, "prisma/schema.prisma"), "utf8");
const migrationDir = readdirSync(path.join(root, "prisma/migrations")).find((d) =>
  d.endsWith("_notifications"),
);
const sql = readFileSync(
  path.join(root, "prisma/migrations", migrationDir ?? "", "migration.sql"),
  "utf8",
);
const modelBlock = /model Notification \{[\s\S]*?\n\}/.exec(schema)?.[0] ?? "";

describe("TC-1818 – schema và migration", () => {
  it("enum NotificationType đủ 10 giá trị", () => {
    expect(Object.keys(NotificationType)).toEqual([
      "BOOKING_CREATED",
      "SERIES_CREATED",
      "BOOKING_CANCELLED",
      "SERIES_CANCELLED",
      "BOOKING_CANCELLED_BY_ADMIN",
      "SERIES_CANCELLED_BY_ADMIN",
      "CUSTOMER_BOOKINGS_CANCELLED",
      "BOOKING_RESCHEDULED",
      "TASK_ASSIGNED",
      "TASK_UPDATED",
    ]);
  });

  it("3 index đúng thứ tự cột", () => {
    expect(modelBlock).toContain("@@index([userId, id])");
    expect(modelBlock).toContain("@@index([userId, readAt, createdAt])");
    expect(modelBlock).toContain("@@index([createdAt])");
    expect(sql).toMatch(/INDEX `notifications_user_id_id_idx`\(`user_id`, `id`\)/);
    expect(sql).toMatch(/\(`user_id`, `read_at`, `created_at`\)/);
    expect(sql).toMatch(/INDEX `notifications_created_at_idx`\(`created_at`\)/);
  });

  it("venue_id và task_id KHÔNG có @relation / khoá ngoại; user_id cascade", () => {
    expect(modelBlock).toMatch(/venueId\s+Int\?\s+@map\("venue_id"\)\s*\r?\n/);
    expect(modelBlock).toMatch(/taskId\s+Int\?\s+@map\("task_id"\)\s*\r?\n/);
    expect(sql).not.toMatch(/FOREIGN KEY \(`venue_id`\)/);
    expect(sql).not.toMatch(/FOREIGN KEY \(`task_id`\)/);
    expect(sql).toMatch(/FOREIGN KEY \(`user_id`\) REFERENCES `users`\(`id`\) ON DELETE CASCADE/);
    expect(modelBlock).toContain("onDelete: Cascade");
  });

  it("quan hệ ngược ở User; migration chỉ thêm bảng", () => {
    expect(/model User \{[\s\S]*?notifications\s+Notification\[\]/.test(schema)).toBe(true);
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/ALTER TABLE `(?!notifications`)/i);
  });

  it("hạn mức đánh dấu đã đọc là 120 / phút", () => {
    expect(NOTIFICATIONS_READ_LIMIT).toBe(120);
  });
});

describe("TC-1762 (schema Zod) – dữ liệu sai", () => {
  it.each(["abc", "0", "-1", "1.5", "99999999999"])("id %s bị từ chối", (id) => {
    expect(idParamsSchema.safeParse({ id }).success).toBe(false);
  });
  it("id hợp lệ được ép sang số", () => {
    expect(idParamsSchema.parse({ id: "12" })).toEqual({ id: 12 });
  });
  it.each([{ upToId: "a" }, { upToId: -1 }, { upToId: 1.5 }, { foo: 1 }, { upToId: "5" }])(
    "body read-all %j bị từ chối",
    (body) => {
      expect(readAllBodySchema.safeParse(body).success).toBe(false);
    },
  );
  it("read-all nhận không body, {} và upToId hợp lệ", () => {
    expect(readAllBodySchema.parse(undefined)).toEqual({});
    expect(readAllBodySchema.parse({ upToId: 12 })).toEqual({ upToId: 12 });
  });
  it.each([{ cursor: "abc" }, { limit: "0" }, { limit: "51" }, { foo: "1" }, { cursor: "0" }])(
    "query %j bị từ chối",
    (query) => {
      expect(listQuerySchema.safeParse(query).success).toBe(false);
    },
  );
  it("query mặc định limit 20; limit 1 và 50 hợp lệ", () => {
    expect(listQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(listQuerySchema.parse({ limit: "1" }).limit).toBe(1);
    expect(listQuerySchema.parse({ limit: "50", cursor: "9" })).toEqual({ limit: 50, cursor: 9 });
  });
});

describe("không SQL thô không bind trong module", () => {
  it("không dùng $queryRawUnsafe / $executeRawUnsafe / Prisma.raw", () => {
    for (const file of readdirSync(__dirname).filter(
      (f) => /^(notifications|inApp)\.[\w.]+\.ts$/.test(f) && !f.includes("test"),
    )) {
      const code = readFileSync(path.join(__dirname, file), "utf8");
      expect(code, file).not.toMatch(/\$(query|execute)RawUnsafe|Prisma\s*\.\s*raw\b/);
    }
  });
});
