import cookieParser from "cookie-parser";
import express, { type Request, type RequestHandler } from "express";
import request from "supertest";
import { vi } from "vitest";
import { Prisma } from "../src/generated/prisma/client";
import { BookingStatus } from "../src/generated/prisma/enums";
import { prisma } from "../src/lib/prisma";
import { errorHandler, notFoundHandler } from "../src/middlewares/errorHandler";
import { createBookingRouter } from "../src/modules/bookings/booking.routes";
import { createMeRouter } from "../src/modules/me/me.routes";
import { createAiRouter } from "../src/modules/ai/ai.routes";
import { createAiMinuteLimiter } from "../src/modules/ai/ai.rateLimit";
import { createAiRuntime } from "../src/modules/ai/ai.runtime";
import { FakeModelClient, type FakeScript } from "../src/modules/ai/model/fake";
import type { ModelClient } from "../src/modules/ai/model/model-client";
import { resetSportsCache } from "../src/modules/ai/tools/shared";
import { createCustomer, rule, setRules } from "./bookingFixtures";
import { createBookingRow, createCourt, createSport, createVenue, uid } from "./venueFixtures";

// Dữ liệu và tiện ích dùng chung cho test tích hợp của trợ lý AI (test-cases ai-assistant, mục Quy ước).
// "Bây giờ" = Thứ Năm 10/12/2026 14:05 giờ VN. Mô hình LUÔN là FakeModelClient (không gọi mạng).

export const NOW = new Date("2026-12-10T07:05:00.000Z");
export const TODAY = "2026-12-10"; // Thứ Năm
export const TOMORROW = "2026-12-11"; // Thứ Sáu
export const SAT = "2026-12-12";
export const D13 = "2026-12-23"; // hôm nay + 13
export const D14 = "2026-12-24"; // hôm nay + 14

export const vn = (date: string, hhmm: string): Date => new Date(`${date}T${hhmm}:00+07:00`);

export const freezeNow = (): void => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetSportsCache();
};

// Cụm riêng cho từng ca (tên / địa chỉ có mã ngẫu nhiên để lọc `khu_vuc` ra đúng cụm này, không lẫn dữ
// liệu seed của database test): 2 sân pickleball, 06:00–23:00 @120.000 (17:00–23:00 @180.000).
export const aiWorld = async () => {
  const tag = uid();
  const sport = await createSport({ name: `QA Pickleball ${tag}` });
  const venue = await createVenue({
    name: `QA Cụm ABC ${tag}`,
    address: `Địa chỉ ${tag} Quận 7`,
    openTime: "06:00",
    closeTime: "23:00",
  });
  const s1 = await createCourt(venue.id, sport.id, { name: "Sân 1", withPrices: false });
  const s2 = await createCourt(venue.id, sport.id, { name: "Sân 2", withPrices: false });
  const rules = [rule("06:00", "17:00", 120_000), rule("17:00", "23:00", 180_000)];
  await setRules(s1.id, rules);
  await setRules(s2.id, rules);
  const an = await createCustomer({ name: "Khách An" });
  const binh = await createCustomer({ name: "Khách Bình" });
  return { tag, sport, venue, s1, s2, an, binh, area: `Địa chỉ ${tag}`, sportName: sport.name };
};
export type AiWorld = Awaited<ReturnType<typeof aiWorld>>;

// Đơn có sẵn bằng Prisma (không qua API)
export const bookRow = (
  userId: number,
  courtId: number,
  date: string,
  from: string,
  to: string,
  status: BookingStatus = BookingStatus.CONFIRMED,
  price = 100_000,
) =>
  prisma.booking.create({
    data: {
      userId,
      courtId,
      startAt: vn(date, from),
      endAt: vn(date, to),
      status,
      totalPrice: new Prisma.Decimal(price),
    },
  });

// Không có 2 đơn chưa huỷ chồng giờ trên một sân (start < otherEnd && end > otherStart)
export const noOverlap = async (courtIds: number[]): Promise<boolean> => {
  const rows = await prisma.booking.findMany({
    where: { courtId: { in: courtIds }, status: { not: BookingStatus.CANCELLED } },
    select: { courtId: true, startAt: true, endAt: true },
  });
  for (const [i, a] of rows.entries()) {
    for (const b of rows.slice(i + 1)) {
      if (a.courtId === b.courtId && a.startAt < b.endAt && a.endAt > b.startAt) return false;
    }
  }
  return true;
};

export type HarnessOptions = {
  script?: FakeScript;
  // null = AI tắt (OFF)
  client?: ModelClient | null;
  budgetMicroUsd?: number;
  minuteLimit?: number;
  bookingLimiter?: RequestHandler;
  cancelLimiter?: RequestHandler;
  guestKey?: (req: Request) => string;
  trustProxy?: boolean;
};

// App Express nhỏ chỉ có /api/ai (+ /api/bookings, /api/me dùng CHUNG limiter để test bộ đếm dùng
// chung), mô hình giả, kho đề xuất và quota riêng cho từng ca.
export const createHarness = (opts: HarnessOptions = {}) => {
  const fake = new FakeModelClient(opts.script ?? []);
  const client = opts.client === undefined ? fake : opts.client;
  const runtime = createAiRuntime(client, opts.budgetMicroUsd ?? 1_000_000_000);
  const app = express();
  if (opts.trustProxy) app.set("trust proxy", true);
  app.use(express.json());
  app.use(cookieParser());
  const bookingLimiter: RequestHandler = opts.bookingLimiter ?? ((_q, _s, n) => n());
  const cancelLimiter: RequestHandler = opts.cancelLimiter ?? ((_q, _s, n) => n());
  app.use(
    "/api/ai",
    createAiRouter({
      service: runtime.service,
      proposals: runtime.proposals,
      minuteLimiter: createAiMinuteLimiter(opts.minuteLimit, opts.guestKey),
      bookingLimiter,
      cancelLimiter,
      ...(opts.guestKey ? { guestKey: opts.guestKey } : {}),
    }),
  );
  app.use("/api/bookings", createBookingRouter(bookingLimiter));
  app.use("/api/me", createMeRouter({ cancelLimiter }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  const send = (
    method: "get" | "post",
    path: string,
    cookie?: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const req = request(app)[method](path);
    if (cookie) req.set("Cookie", cookie);
    for (const [k, v] of Object.entries(headers)) req.set(k, v);
    return body === undefined ? req : req.send(body as object);
  };

  const ask = (cookie: string | undefined, text: string, headers?: Record<string, string>) =>
    send("post", "/api/ai/ask", cookie, { messages: [{ role: "user", text }] }, headers);

  return {
    app,
    fake,
    runtime,
    send,
    ask,
    status: (cookie?: string, headers?: Record<string, string>) =>
      send("get", "/api/ai/status", cookie, undefined, headers),
    confirm: (cookie: string | undefined, id: string, body?: unknown) =>
      send("post", `/api/ai/proposals/${id}/confirm`, cookie, body ?? {}),
    dismiss: (cookie: string | undefined, id: string) =>
      send("post", `/api/ai/proposals/${id}/dismiss`, cookie, {}),
  };
};
export type Harness = ReturnType<typeof createHarness>;

export const countAllBookings = () => prisma.booking.count();
export const countStatusEvents = () => prisma.bookingStatusEvent.count();

// Đơn thuộc một nhóm sân (để kiểm "không đổi")
export const countBookingsOn = (courtIds: number[]) =>
  prisma.booking.count({ where: { courtId: { in: courtIds } } });

export { createBookingRow };

// ----- Gọi thẳng một tool (không qua HTTP) -----
import { ProposalStore } from "../src/modules/ai/ai.proposals";
import type { ToolActor } from "../src/modules/ai/ai.types";
import { executeTool, toolsFor } from "../src/modules/ai/tools/registry";
import type { ToolContext } from "../src/modules/ai/tools/tool";

export const callTool = async (
  name: string,
  input: unknown,
  actor: ToolActor = { kind: "guest" },
  proposals: ProposalStore = new ProposalStore(),
  turn: ToolContext["turn"] = { cardIssued: false },
) => {
  const ctx: ToolContext = { actor, now: new Date(), proposals, turn };
  const run = await executeTool(
    toolsFor(actor.kind === "customer" ? "customer" : "guest"),
    name,
    input,
    ctx,
  );
  return { run, body: JSON.parse(run.content) as Record<string, unknown>, proposals, ctx };
};

export const customerActor = (userId: number): ToolActor => ({ kind: "customer", userId });

// ----- Tạo thẻ qua /ask (mô hình giả) hoặc dựng thẳng đề xuất trong kho -----
import { textStep, toolUseBlock, toolUseStep } from "../src/modules/ai/model/fake";
import type { ProposalCard } from "../src/modules/ai/ai.types";

export const cardVia = async (
  h: Harness,
  cookie: string,
  tool: "de_xuat_dat" | "de_xuat_huy",
  input: Record<string, unknown>,
): Promise<ProposalCard> => {
  h.fake.load([
    toolUseStep([toolUseBlock(tool, input)]),
    textStep("Bạn bấm Xác nhận trên thẻ nhé."),
  ]);
  const res = await h.ask(cookie, "đặt giúp tôi");
  const card = (res.body.data as { card: ProposalCard | null } | undefined)?.card;
  if (!card) throw new Error(`Không tạo được thẻ: ${JSON.stringify(res.body)}`);
  return card;
};

export const bookInput = (courtId: number, date: string, from: string, to: string) => ({
  court_id: courtId,
  ngay: date,
  gio_bat_dau: from,
  gio_ket_thuc: to,
});

// Dựng đề xuất BOOK thẳng trong kho (không tốn lượt hỏi AI) – dùng cho test đồng thời
export const directBookProposal = (
  h: Harness,
  userId: number,
  w: { venue: { slug: string; name: string }; sportName: string },
  court: { id: number; name: string },
  date: string,
  from: string,
  to: string,
  price: string,
) =>
  h.runtime.proposals.create(
    {
      userId,
      kind: "BOOK",
      payload: { courtId: court.id, startAt: vn(date, from), endAt: vn(date, to) },
      price,
      display: {
        venue: w.venue,
        court: { id: court.id, name: court.name, sport: w.sportName },
        startAt: vn(date, from),
        endAt: vn(date, to),
      },
    },
    new Date(),
  );

// Tên các tool đã gửi trong một request tới mô hình (kiểu ToolUnion có nhiều loại, chỉ lấy tool tự định nghĩa)
export const toolNamesOf = (request: { tools?: ReadonlyArray<object> } | undefined): string[] =>
  (request?.tools ?? []).flatMap((t) =>
    "name" in t && typeof t.name === "string" ? [t.name] : [],
  );
