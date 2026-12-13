import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "../../generated/prisma/client";
import { type Gender, MediaPurpose, MediaStatus, Role } from "../../generated/prisma/enums";
import { mediaDisplayUrl } from "../../lib/media/mediaDisplayUrl";
import { fromDbDate } from "../../utils/time";
import { AppError, conflict, sessionExpired } from "../../lib/errors";
import { isUniqueViolation } from "../../lib/prismaErrors";
import { prisma } from "../../lib/prisma";
import type { LoginInput, RegisterInput } from "./auth.schema";

export const BCRYPT_ROUNDS = 10;

// Chuỗi bcrypt của một mật khẩu ngẫu nhiên không ai biết, sinh lúc khởi động với CÙNG cost như
// hash thật. Khi email không tồn tại vẫn so sánh với chuỗi này để thời gian trả lời giống trường hợp
// sai mật khẩu (BR-09); đổi BCRYPT_ROUNDS thì chuỗi này đổi theo. Tốn khoảng 50–100 ms một lần.
export const DUMMY_HASH = bcrypt.hashSync(randomBytes(32).toString("hex"), BCRYPT_ROUNDS);

// Các cột được phép trả ra ngoài. KHÔNG bao giờ có passwordHash (BR-05, BR-14).
// account-tabs (design 2.1): thêm ngày sinh, giới tính và quan hệ ảnh hồ sơ (chỉ để dựng URL hiển thị).
const mediaSelect = { select: { url: true, purpose: true, status: true } } as const;

export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  birthDate: true,
  gender: true,
  avatar: mediaSelect,
  cover: mediaSelect,
} as const satisfies Prisma.UserSelect;

export type UserRow = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

// Dạng DUY NHẤT của người dùng trong mọi response (/auth/me, login, register, PATCH /me, route ảnh).
// Không có storageKey, mediaId, provider, passwordHash, tokenVersion.
export type PublicUser = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  birthDate: string | null; // "YYYY-MM-DD" (ngày lịch)
  gender: Gender | null;
  avatarUrl: string | null;
  coverUrl: string | null; // chỉ ADMIN / STAFF; khách luôn null
};

type MediaRow = UserRow["avatar"];

// Chỉ trả ảnh ATTACHED đúng loại (phòng thủ dữ liệu lệch)
const displayUrlOf = (media: MediaRow, purpose: MediaPurpose): string | null =>
  media && media.status === MediaStatus.ATTACHED && media.purpose === purpose
    ? mediaDisplayUrl(media.url, purpose)
    : null;

export const toPublicUser = (row: UserRow): PublicUser => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  role: row.role,
  birthDate: row.birthDate ? fromDbDate(row.birthDate) : null,
  gender: row.gender,
  avatarUrl: displayUrlOf(row.avatar, MediaPurpose.USER_AVATAR),
  coverUrl: row.role === Role.CUSTOMER ? null : displayUrlOf(row.cover, MediaPurpose.PROFILE_COVER),
});

// Kết quả đăng ký / đăng nhập: `tokenVersion` chỉ để controller ký cookie (claim `tv`, ADR-0008),
// KHÔNG đưa vào response.
export type SessionUser = { user: PublicUser; tokenVersion: number };

const sessionSelect = {
  ...publicUserSelect,
  tokenVersion: true,
} as const satisfies Prisma.UserSelect;

export const invalidCredentials = () =>
  new AppError(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng");

// people BR-08, Q4: chỉ báo khi ĐÚNG mật khẩu (sai mật khẩu vẫn câu chung, không lộ trạng thái).
// loginLimiter (skipSuccessfulRequests) tự đếm 403 là một lần thất bại.
export const accountDisabled = () =>
  new AppError(
    403,
    "ACCOUNT_DISABLED",
    "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân",
  );

// Không "kiểm tra email rồi mới tạo" (hai request song song đều thấy chưa có);
// để unique index users.email chặn và đổi lỗi P2002 thành 409.
export const register = async (input: RegisterInput): Promise<SessionUser> => {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  try {
    const { tokenVersion, ...row } = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        role: Role.CUSTOMER, // tự đăng ký luôn là khách (BR-06), không đọc từ input
      },
      select: sessionSelect,
    });
    return { user: toPublicUser(row), tokenVersion };
  } catch (err) {
    if (isUniqueViolation(err)) throw conflict("EMAIL_TAKEN", "Email này đã được sử dụng");
    throw err;
  }
};

export const login = async (input: LoginInput): Promise<SessionUser> => {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...sessionSelect, passwordHash: true, isActive: true },
  });

  // Luôn chạy bcrypt.compare đúng 1 lần, kể cả khi không có user.
  const matches = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) throw invalidCredentials();
  // SAU bcrypt: tài khoản ngừng hoạt động chỉ lộ trạng thái cho người biết mật khẩu (ADR-0012)
  if (!user.isActive) throw accountDisabled();

  const { passwordHash: _passwordHash, isActive: _isActive, tokenVersion, ...row } = user;
  return { user: toPublicUser(row), tokenVersion };
};

export const getMe = async (userId: number): Promise<PublicUser> => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  // Tài khoản bị xoá ngay sau khi requireAuth kiểm tra: coi như mất phiên (BR-18).
  if (!user) throw sessionExpired();
  return toPublicUser(user);
};
