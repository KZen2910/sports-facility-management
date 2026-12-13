import bcrypt from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import { Role } from "../../generated/prisma/enums";
import { AppError } from "../../lib/errors";
import {
  BCRYPT_ROUNDS,
  DUMMY_HASH,
  getMe,
  login,
  publicUserSelect,
  register,
} from "./auth.service";

// Unit test service với Prisma giả (không cần DB): TC-055, P2002 → 409, vai trò cố định, TC-142.

const db = vi.hoisted(() => ({
  user: { create: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("../../lib/prisma", () => ({ prisma: db }));

const input = {
  name: "Nguyễn Văn A",
  email: "a@test.local",
  password: "abcd1234",
  confirmPassword: "abcd1234",
};
// Dòng DB theo publicUserSelect (chưa có ảnh, ngày sinh, giới tính) và dạng PublicUser tương ứng
const userRow = {
  id: 1,
  name: input.name,
  email: input.email,
  phone: null,
  role: Role.CUSTOMER,
  birthDate: null,
  gender: null,
  avatar: null,
  cover: null,
};
const publicUser = {
  id: 1,
  name: input.name,
  email: input.email,
  phone: null,
  role: Role.CUSTOMER,
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
};

const p2002 = () =>
  new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
  });

beforeEach(() => {
  vi.restoreAllMocks();
  db.user.create.mockReset();
  db.user.findUnique.mockReset();
});

describe("register", () => {
  it("băm bcrypt cost 10, gán cứng CUSTOMER, chỉ select cột công khai", async () => {
    db.user.create.mockResolvedValue({ ...userRow, tokenVersion: 0 });
    await expect(register({ ...input, phone: "0912345678" })).resolves.toEqual({
      user: publicUser,
      tokenVersion: 0,
    });

    const arg = db.user.create.mock.calls[0]?.[0];
    // tokenVersion chỉ để ký cookie (ADR-0008), không nằm trong `user` trả ra response
    expect(arg.select).toEqual({ ...publicUserSelect, tokenVersion: true });
    expect(arg.select).not.toHaveProperty("passwordHash");
    expect(arg.data).toMatchObject({
      name: input.name,
      email: input.email,
      phone: "0912345678",
      role: Role.CUSTOMER,
    });
    expect(arg.data).not.toHaveProperty("password");
    expect(arg.data).not.toHaveProperty("confirmPassword");
    expect(arg.data.passwordHash).toMatch(/^\$2[ab]\$10\$/);
    expect(await bcrypt.compare(input.password, arg.data.passwordHash)).toBe(true);
  });

  it("không có phone thì lưu null", async () => {
    db.user.create.mockResolvedValue({ ...userRow, tokenVersion: 0 });
    await register(input);
    expect(db.user.create.mock.calls[0]?.[0].data.phone).toBeNull();
  });

  it("P2002 (trùng email) → 409 EMAIL_TAKEN, không lộ chi tiết Prisma", async () => {
    db.user.create.mockRejectedValue(p2002());
    const err = await register(input).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({
      status: 409,
      code: "EMAIL_TAKEN",
      message: "Email này đã được sử dụng",
    });
  });

  it("TC-142: lỗi khác (mất kết nối DB) được ném nguyên để errorHandler trả 500", async () => {
    const dbDown = new Error("connect ECONNREFUSED");
    db.user.create.mockRejectedValue(dbDown);
    await expect(register(input)).rejects.toBe(dbDown);
  });
});

describe("login", () => {
  const stored = async (password = "abcd1234", isActive = true) => ({
    ...userRow,
    tokenVersion: 2,
    isActive,
    passwordHash: await bcrypt.hash(password, 4),
  });

  // people TC-070 (BR-08, Q4, ADR-0012): trạng thái chỉ lộ khi đúng mật khẩu, bcrypt đúng 1 lần
  it("people TC-070: tài khoản ngừng + đúng mật khẩu → 403 ACCOUNT_DISABLED", async () => {
    db.user.findUnique.mockResolvedValue(await stored("abcd1234", false));
    const compare = vi.spyOn(bcrypt, "compare");
    await expect(login({ email: input.email, password: "abcd1234" })).rejects.toMatchObject({
      status: 403,
      code: "ACCOUNT_DISABLED",
      message: "Tài khoản đã bị ngừng hoạt động. Vui lòng liên hệ quản lý sân",
    });
    expect(compare).toHaveBeenCalledTimes(1);
    compare.mockRestore();
  });

  it("people TC-070: tài khoản ngừng + sai mật khẩu → 401 câu chung", async () => {
    db.user.findUnique.mockResolvedValue(await stored("abcd1234", false));
    await expect(login({ email: input.email, password: "sai12345" })).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
  });

  it("đúng mật khẩu → trả user không có passwordHash, tokenVersion tách riêng", async () => {
    db.user.findUnique.mockResolvedValue(await stored());
    const { user, tokenVersion } = await login({ email: input.email, password: "abcd1234" });
    expect(user).toEqual(publicUser);
    expect(user).not.toHaveProperty("passwordHash");
    expect(user).not.toHaveProperty("tokenVersion");
    expect(tokenVersion).toBe(2);
  });

  it("sai mật khẩu → 401 INVALID_CREDENTIALS", async () => {
    db.user.findUnique.mockResolvedValue(await stored());
    await expect(login({ email: input.email, password: "sai12345" })).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Email hoặc mật khẩu không đúng",
    });
  });

  it("TC-055: email không tồn tại vẫn gọi bcrypt.compare đúng 1 lần với DUMMY_HASH", async () => {
    db.user.findUnique.mockResolvedValue(null);
    const compare = vi.spyOn(bcrypt, "compare");
    await expect(login({ email: "none@test.local", password: "x" })).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
    });
    expect(compare).toHaveBeenCalledTimes(1);
    expect(compare).toHaveBeenCalledWith("x", DUMMY_HASH);
  });

  it("L-3: DUMMY_HASH là bcrypt hợp lệ với đúng cost của hash thật (BCRYPT_ROUNDS)", () => {
    expect(DUMMY_HASH).toMatch(/^\$2[ab]\$\d{2}\$[./A-Za-z0-9]{53}$/);
    expect(bcrypt.getRounds(DUMMY_HASH)).toBe(BCRYPT_ROUNDS);
    expect(BCRYPT_ROUNDS).toBe(10);
  });
});

describe("getMe", () => {
  it("trả thông tin công khai", async () => {
    db.user.findUnique.mockResolvedValue(userRow);
    await expect(getMe(1)).resolves.toEqual(publicUser);
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      select: publicUserSelect,
    });
  });

  it("không còn tài khoản → 401 SESSION_EXPIRED", async () => {
    db.user.findUnique.mockResolvedValue(null);
    await expect(getMe(1)).rejects.toMatchObject({ status: 401, code: "SESSION_EXPIRED" });
  });
});
