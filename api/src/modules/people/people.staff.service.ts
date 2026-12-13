import bcrypt from "bcryptjs";
import { Prisma } from "../../generated/prisma/client";
import { Role, SessionRevokeReason } from "../../generated/prisma/enums";
import { venueNotFound } from "../../lib/errors";
import { hub } from "../../lib/realtime/hub";
import { revokeUserSessions } from "../../lib/sessions/sessions";
import { loadDemoViewer } from "../../lib/loadDemoViewer";
import { isUniqueViolation } from "../../lib/prismaErrors";
import { isTrue } from "../../lib/rawSql";
import { LOCKING_TX_OPTIONS, prisma } from "../../lib/prisma";
import { withDeadlockRetry } from "../../lib/transaction";
import { BCRYPT_ROUNDS } from "../auth/auth.service";
import { revokeAllTokens } from "../mcp/mcpTokens.service";
import { emailTaken, staffNotFound, venueInactive } from "./people.errors";
import {
  type AssignVenuesBody,
  type CreateStaffBody,
  PEOPLE_PAGE_SIZE,
  type StaffListQuery,
} from "./people.schema";
import { assertStatusChanged, setAccountStatusAtomic } from "./people.status";
import { type StaffItem, staffSelect, toStaffItem, userSearchWhere } from "./people.view";
import { generateTempPassword } from "./tempPassword";

// Nhân viên (people design 2.3–2.8). Người thao tác luôn là Quản lý của phiên (adminId / viewerId).
// Mật khẩu tạm KHÔNG được log, không lưu bản gốc; chỉ trả trong response no-store.

type Tx = Prisma.TransactionClient;
type Page<T> = {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
};

// StaffItem đọc lại sau khi ghi (ngoài transaction). Không có → 404 (không thể xảy ra: không xoá user)
const loadStaffItem = async (id: number, viewerId: number): Promise<StaffItem> => {
  const [row, viewer] = await Promise.all([
    prisma.user.findFirst({ where: { id, role: Role.STAFF }, select: staffSelect }),
    loadDemoViewer(viewerId),
  ]);
  if (!row) throw staffNotFound();
  return toStaffItem(row, viewer);
};

// ----- GET /api/admin/staff (2.3) -----
// loadDemoViewer (0 câu khi biến rỗng) + count + findMany (+1 câu IN cụm của Prisma) = 3–4 câu.
export const listStaff = async (
  query: StaffListQuery,
  viewerId: number,
): Promise<Page<StaffItem>> => {
  const viewer = await loadDemoViewer(viewerId);
  const where: Prisma.UserWhereInput = {
    role: Role.STAFF,
    ...(query.status === undefined ? {} : { isActive: query.status === "ACTIVE" }),
    ...(query.venueId === undefined ? {} : { staffVenues: { some: { venueId: query.venueId } } }),
    ...(query.q === undefined ? {} : userSearchWhere(query.q, viewer)),
  };
  const pageSize = PEOPLE_PAGE_SIZE;
  // KHÔNG kẹp trang: trang vượt → data rỗng (như admin-bookings BR-04)
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: staffSelect,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return {
    data: rows.map((r) => toStaffItem(r, viewer)),
    meta: { page: query.page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
};

// ----- Khoá cụm (2.4, 2.6) -----
// venues (S) theo khoá chính, thứ tự id: thứ tự khoá chung courts → venues → users → staff_venues.
// Quản lý ngừng cụm cùng lúc: chờ commit của ta, hoặc commit trước → ta thấy is_active = 0.
const lockVenues = async (tx: Tx, ids: number[]) => {
  if (ids.length === 0) return new Map<number, boolean>();
  const rows = await tx.$queryRaw<{ id: number; isActive: unknown }[]>`
    SELECT id, is_active AS isActive FROM venues WHERE id IN (${Prisma.join(ids)})
    ORDER BY id FOR SHARE`;
  if (rows.length !== ids.length) throw venueNotFound();
  return new Map(rows.map((r) => [Number(r.id), isTrue(r.isActive)]));
};

// ----- POST /api/admin/staff (2.4) -----
export const createStaff = async (
  body: CreateStaffBody,
  adminId: number,
): Promise<{ staff: StaffItem; temporaryPassword: string }> => {
  // Băm NGOÀI transaction: không giữ khoá trong lúc bcrypt chạy
  const temporaryPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
  const venueIds = [...body.venueIds].sort((a, b) => a - b);

  const id = await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const venues = await lockVenues(tx, venueIds); // thiếu → 404 (kiểm trước ngừng)
        if ([...venues.values()].some((active) => !active)) throw venueInactive();
        let created: { id: number };
        try {
          // Vai trò CỐ ĐỊNH STAFF, không đọc từ body (BR-02). Email trùng → unique index chặn (không
          // đọc trước rồi mới tạo, giống register), không đổi vai trò tài khoản có sẵn (Q3).
          created = await tx.user.create({
            data: {
              name: body.name,
              email: body.email,
              phone: body.phone ?? null,
              passwordHash,
              role: Role.STAFF,
            },
            select: { id: true },
          });
        } catch (err) {
          if (isUniqueViolation(err)) throw emailTaken();
          throw err;
        }
        if (venueIds.length > 0) {
          await tx.staffVenue.createMany({
            data: venueIds.map((venueId) => ({ userId: created.id, venueId })),
          });
        }
        return created.id;
      }, LOCKING_TX_OPTIONS),
    { label: "people.createStaff" },
  );
  return { staff: await loadStaffItem(id, adminId), temporaryPassword };
};

// ----- PUT /api/admin/staff/:id/venues (2.6) -----
// venues (S) → users (X, xếp hàng hai Quản lý gán cùng nhân viên: người sau ghi đè – TL-2) → đọc
// staff_venues (snapshot sau hai khoá) → DELETE theo khoá chính + INSERT phần chênh lệch.
export const assignVenues = async (
  staffId: number,
  body: AssignVenuesBody,
  adminId: number,
): Promise<StaffItem> => {
  const wanted = [...body.venueIds].sort((a, b) => a - b);
  await withDeadlockRetry(
    () =>
      prisma.$transaction(async (tx) => {
        const venues = await lockVenues(tx, wanted);
        const staff = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM users WHERE id = ${staffId} AND role = 'STAFF' FOR UPDATE`;
        if (staff.length === 0) throw staffNotFound();

        const current = new Set(
          (
            await tx.staffVenue.findMany({ where: { userId: staffId }, select: { venueId: true } })
          ).map((r) => r.venueId),
        );
        const toAdd = wanted.filter((v) => !current.has(v));
        const keep = new Set(wanted);
        const toRemove = [...current].filter((v) => !keep.has(v));
        // Chỉ THÊM mới phải là cụm đang hoạt động; cụm ngừng đã gán giữ / gỡ được (Q5)
        if (toAdd.some((v) => venues.get(v) !== true)) throw venueInactive();
        if (toRemove.length > 0) {
          await tx.staffVenue.deleteMany({ where: { userId: staffId, venueId: { in: toRemove } } });
        }
        if (toAdd.length > 0) {
          await tx.staffVenue.createMany({
            data: toAdd.map((venueId) => ({ userId: staffId, venueId })),
          });
        }
      }, LOCKING_TX_OPTIONS),
    { label: "people.assignVenues" },
  );
  return loadStaffItem(staffId, adminId);
};

// ----- POST /api/admin/staff/:id/reset-password (2.7) -----
// Mật khẩu mới + token_version + 1 (mọi phiên chết – ADR-0008) và thu hồi mọi token MCP của nhân viên
// (mcp-server BR-04, TQ-4), CÙNG một transaction. Cho phép với nhân viên đang ngừng (TL-1). Chỉ STAFF:
// khách / Quản lý → 404 (không có đường chiếm tài khoản khác – Q2).
export const resetStaffPassword = async (
  staffId: number,
): Promise<{ id: number; temporaryPassword: string }> => {
  const temporaryPassword = generateTempPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_ROUNDS);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: staffId, role: Role.STAFF },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    if (count === 0) throw staffNotFound();
    await revokeAllTokens(tx, staffId);
    // ADR-0030: thu hồi mọi phiên (thứ tự khoá users → mcp_tokens → sessions)
    await revokeUserSessions(tx, staffId, { reason: SessionRevokeReason.ADMIN });
  }, LOCKING_TX_OPTIONS);
  hub.closeUserSessions(staffId);
  return { id: staffId, temporaryPassword };
};

// ----- PATCH /api/admin/staff/:id/status (2.8) -----
export const setStaffStatus = async (
  staffId: number,
  isActive: boolean,
  adminId: number,
): Promise<StaffItem> => {
  const changed = await setAccountStatusAtomic(staffId, Role.STAFF, isActive);
  if (!changed) await assertStatusChanged(staffId, Role.STAFF, staffNotFound);
  return loadStaffItem(staffId, adminId);
};
