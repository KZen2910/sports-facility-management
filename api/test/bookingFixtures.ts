import bcrypt from "bcryptjs";
import request from "supertest";
import { app } from "../src/app";
import { Role } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { TEST_PASSWORD, uniqueEmail } from "./db";
import { cookieFor } from "./venueFixtures";

// Tiện ích cho test đặt sân (booking). Đặt sân có giới hạn 10 đơn sắp tới mỗi khách
// (BR-14), nên test tạo khách MỚI cho mỗi ca / mỗi vòng thay vì dùng chung một khách.

// Băm mật khẩu một lần (cost thấp) để tạo hàng trăm khách nhanh; test đặt sân không đăng nhập
// bằng mật khẩu (cookie ký trực tiếp). Email tiền tố "test-" → cleanupTestUsers dọn.
let hashed: Promise<string> | undefined;

export const createCustomer = async (
  data: { name?: string; phone?: string | null; role?: Role } = {},
) => {
  hashed ??= bcrypt.hash(TEST_PASSWORD, 4);
  const user = await prisma.user.create({
    data: {
      email: uniqueEmail("customer"),
      name: data.name ?? "Khách test",
      phone: data.phone ?? null,
      role: data.role ?? Role.CUSTOMER,
      passwordHash: await hashed,
    },
  });
  return { user, cookie: cookieFor(user) };
};

export const customerCookie = async () => (await createCustomer()).cookie;

export type BookingBody = Record<string, unknown>;

export const postBookingBody = (cookie: string | undefined, body: BookingBody) => {
  const req = request(app).post("/api/bookings");
  if (cookie) req.set("Cookie", cookie);
  return req.send(body);
};

export const getQuote = (query: Record<string, string | number>, cookie?: string) => {
  const req = request(app).get("/api/bookings/quote").query(query);
  if (cookie) req.set("Cookie", cookie);
  return req;
};
