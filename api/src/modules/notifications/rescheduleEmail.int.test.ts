import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "../../config/env";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { ensureTestDatabase, uniqueEmail } from "../../../test/db";
import {
  type LogSpies,
  clearLogs,
  emailLogLines,
  hrefsOf,
  MY_BOOKINGS,
  outbox,
  resetMail,
  spyLogs,
} from "../../../test/emailFixtures";
import {
  type MoveWorld,
  N0,
  mkB,
  mkD123,
  moveBody,
  moveWorld,
  plus,
  postMove,
  postUndo,
  vn,
} from "../../../test/moveFixtures";
import { deleteBookings } from "../../../test/bookingCleanup";
import { cleanupVenueData } from "../../../test/venueFixtures";
import { checkInCodeFor } from "../check-in-codes/checkInCode.service";
import { verifyCheckInCode } from "../check-in-codes/checkInCode";
import { RESCHEDULE_EMAIL_DELAY_MS } from "../bookings/booking.move.rules";
import { drain, getMemoryTransport, setRecipientGuardForTest } from "./dispatcher";
import { createRecipientGuard } from "./recipientGuard";

// admin-calendar-dnd email "Đơn đã đổi lịch" (BR-12, TL-4, TL-5): TC-105..TC-119 (trừ TC-115, ở
// delayed.test.ts). Hẹn giờ 45 giây được thay bằng bộ ghi: test "cho thời gian trôi" bằng cách chạy
// các lần hẹn đã ghi, còn việc quyết định gửi hay bỏ vẫn chạy thật (đọc booking_moves).
const { pending } = vi.hoisted(() => ({
  pending: [] as Array<{ run: () => void; ms: number }>,
}));
vi.mock("./delayed", async (importOriginal) => {
  const original = await importOriginal<typeof import("./delayed")>();
  return {
    ...original,
    scheduleDelayed: (run: () => void, ms: number) => {
      pending.push({ run, ms });
      return "scheduled";
    },
  };
});

let w: MoveWorld;
let logs: LogSpies;
const courtIds = () => [w.A1.id, w.A2.id, w.A3.id, w.A4.id, w.A5.id, w.B1.id];
const to = (courtId: number, date: string, time: string) => ({ courtId, date, time });
const NBSP_RE = new RegExp("[\u00a0\u202f]", "g");
const textOf = (html: string) => html.replace(NBSP_RE, " ");

// "Cho thời gian trôi": chạy các hẹn giờ đã ghi (theo thứ tự cho trước) rồi chờ hàng đợi email
const elapse = async (order: number[] = pending.map((_, i) => i)) => {
  for (const i of order) pending[i]?.run();
  pending.length = 0;
  await drain();
};
const move = (
  d: Awaited<ReturnType<typeof mkD123>>,
  dest: ReturnType<typeof to>,
  price = "300000",
) => postMove(w.QL.cookie, d.id, moveBody(d, dest, price));

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await moveWorld();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(N0);
  pending.length = 0;
  await resetMail();
  vi.restoreAllMocks();
  logs = spyLogs();
});
afterEach(async () => {
  vi.useRealTimers();
  await drain();
  await deleteBookings({ where: { courtId: { in: courtIds() } } });
});
afterAll(async () => {
  vi.restoreAllMocks();
  await resetMail();
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-105, TC-116: hẹn giờ 45 giây, chỉ khi dời thành công", () => {
  it("TC-105: dời thành công → đúng 1 hẹn giờ 45 000 ms; 0 thư tới khi hết giờ; rồi đúng 1 thư", async () => {
    const d = await mkD123(w);
    const res = await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    expect(res.status).toBe(200);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.ms).toBe(RESCHEDULE_EMAIL_DELAY_MS);
    expect(RESCHEDULE_EMAIL_DELAY_MS).toBe(45_000);
    await drain();
    expect(outbox()).toHaveLength(0);
    await elapse();
    expect(outbox()).toHaveLength(1);
    expect(outbox()[0]?.to).toBe(w.KA.user.email);
  });

  it("TC-116: dời lỗi (409 / 422 / NO_CHANGE) không hẹn email nào", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"), "1"); // PRICE_CHANGED
    await move(d, to(w.A3.id, "2026-12-10", "18:00")); // SPORT_MISMATCH
    await move(d, to(w.A1.id, "2026-12-09", "18:00")); // NO_CHANGE
    expect(pending).toHaveLength(0);
  });
});

describe("TC-106, TC-118: nội dung thư", () => {
  it("TC-106: tiêu đề, lịch cũ → mới, lời nhắn, nút Xem đơn của tôi; không tên khách", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    await elapse();
    const mail = outbox()[0]!;
    expect(mail.subject).toBe(`Đơn #${d.id} đã đổi lịch`);
    const html = textOf(mail.html);
    expect(html).toContain("Lịch cũ");
    expect(html).toContain("Lịch mới");
    expect(html).toMatch(/Sân 1[^<]*09\/12\/2026/);
    expect(html).toMatch(/Sân 2[^<]*10\/12\/2026/);
    expect(html).toContain("18:00");
    expect(html).toContain("Nếu không phù hợp, vui lòng liên hệ sân");
    expect(hrefsOf(mail.html)).toContain(MY_BOOKINGS);
    expect(html).toContain("Xem đơn của tôi");
    expect(html + textOf(mail.text)).not.toContain("Nguyễn Văn An");
  });

  it("TC-118: chỉ đổi sân, giá không đổi → thư không có dòng giá; đổi giá → có `→`", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    await elapse();
    expect(textOf(outbox()[0]!.html)).not.toMatch(/300\.000[^<]*→/);
    const d2 = await mkD123(w, { startAt: vn("2026-12-09", "08:00") });
    await move(d2, to(w.A2.id, "2026-12-12", "08:00"), "360000");
    await elapse();
    const html = textOf(outbox()[1]!.html);
    expect(html).toMatch(/300\.000[^<]*→[^<]*360\.000/);
  });
});

describe("TC-107: mã QR mới theo giờ kết thúc mới (TL-5, ADR-0015)", () => {
  const codeIn = (html: string) => /SFC1\.\d+\.\d+\.[A-Za-z0-9_-]{22}/.exec(html)?.[0] ?? "";

  it("dời sang giờ muộn hơn: thư có QR mới hợp lệ ngày mới; mã cũ EXPIRED nhưng không check-in sai giờ", async () => {
    const d = await mkD123(w);
    const oldCode = checkInCodeFor(d.id, d.endAt); // mã trong email xác nhận (hết hạn 19:30 ngày 09/12)
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    await elapse();
    const mail = outbox()[0]!;
    expect(mail.attachments?.length).toBe(1);
    const code = codeIn(mail.html + mail.text);
    expect(code).not.toBe("");
    const onNewDay = vn("2026-12-10", "18:30");
    expect(verifyCheckInCode(code, env.CHECKIN_QR_SECRET, onNewDay)).toMatchObject({
      ok: true,
      bookingId: d.id,
    });
    expect(verifyCheckInCode(oldCode, env.CHECKIN_QR_SECRET, onNewDay)).toEqual({
      ok: false,
      reason: "EXPIRED",
    });
  });

  it("dời sang giờ sớm hơn: mã cũ vẫn xác thực được", async () => {
    const d = await mkD123(w);
    const oldCode = checkInCodeFor(d.id, d.endAt);
    await move(d, to(w.A2.id, "2026-12-08", "18:00"));
    expect(verifyCheckInCode(oldCode, env.CHECKIN_QR_SECRET, vn("2026-12-08", "18:30")).ok).toBe(
      true,
    );
  });
});

describe("TC-108, TC-109, TC-110, TC-117: gộp, hoàn tác, tách nhóm", () => {
  it("TC-108: dời 2 lần trong 20 giây → đúng 1 thư theo trạng thái cuối, lịch cũ = ban đầu; dòng cũ superseded", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    vi.setSystemTime(plus(N0, 20_000));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    expect(pending).toHaveLength(2);
    await elapse();
    expect(outbox()).toHaveLength(1);
    const html = textOf(outbox()[0]!.html);
    expect(html).toMatch(/Lịch cũ[^]*Sân 1[^<]*09\/12\/2026/);
    expect(html).toMatch(/Lịch mới[^]*Sân 5[^<]*11\/12\/2026/);
    expect(emailLogLines(logs).some((l) => l.includes("reason=superseded"))).toBe(true);
  });

  it("TC-117: hai hẹn giờ chạy ngược thứ tự (như hai tiến trình) → vẫn đúng 1 thư", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    await elapse([1, 0]);
    expect(outbox()).toHaveLength(1);
    expect(textOf(outbox()[0]!.html)).toMatch(/Lịch mới[^]*Sân 5/);
  });

  it("TC-109: dời rồi hoàn tác → 0 thư (unchanged), không thư riêng cho hoàn tác", async () => {
    const d = await mkD123(w);
    const moved = await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    vi.setSystemTime(plus(N0, 5_000));
    const undo = await postUndo(w.QL.cookie, d.id, { moveId: moved.body.data.move.id });
    expect(undo.status).toBe(200);
    await elapse();
    expect(outbox()).toHaveLength(0);
    const lines = emailLogLines(logs);
    expect(lines.some((l) => l.includes("reason=unchanged"))).toBe(true);
    expect(lines.some((l) => l.includes("reason=superseded"))).toBe(true);
  });

  it("TC-110: dời, chờ > 30 giây (đã gửi thư 1), dời lần 2 → 2 thư độc lập; lịch cũ của thư 2 = sau lần dời 1", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    await elapse();
    expect(outbox()).toHaveLength(1);
    vi.setSystemTime(plus(N0, 60_000));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    await elapse();
    expect(outbox()).toHaveLength(2);
    const second = textOf(outbox()[1]!.html);
    expect(second).toMatch(/Lịch cũ[^]*Sân 2[^<]*10\/12\/2026/);
    expect(second).toMatch(/Lịch mới[^]*Sân 5[^<]*11\/12\/2026/);
  });
});

describe("TC-188: dời lần 2 cách lần 1 khoảng 35 giây (giữa hạn hoàn tác 30 s và hạn gửi thư 45 s)", () => {
  it('đúng 1 thư, "Lịch cũ" là chỗ ban đầu (không phải chỗ sau lần dời 1)', async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    vi.setSystemTime(plus(N0, 35_000));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    await elapse();
    expect(outbox()).toHaveLength(1);
    const html = textOf(outbox()[0]!.html);
    expect(html).toMatch(/Lịch cũ[^]*Sân 1[^<]*09\/12\/2026/);
    expect(html).toMatch(/Lịch mới[^]*Sân 5[^<]*11\/12\/2026/);
    // Cả hai dòng lịch sử đã được đánh dấu: lần dời sau không gom lại chúng
    const rows = await prisma.bookingMove.findMany({ where: { bookingId: d.id } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.notifiedAt !== null)).toBe(true);
  });

  it("chỉ hẹn giờ của dòng đầu chạy (hẹn của dòng sau bị thay trong bộ nhớ) → vẫn đúng 1 thư từ ban đầu", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    vi.setSystemTime(plus(N0, 35_000));
    await postMove(
      w.QL.cookie,
      d.id,
      moveBody(
        { courtId: w.A2.id, startAt: vn("2026-12-10", "18:00"), status: BookingStatus.CONFIRMED },
        to(w.A5.id, "2026-12-11", "18:00"),
      ),
    );
    await elapse([1]); // hẹn của dòng mới nhất
    expect(outbox()).toHaveLength(1);
    expect(textOf(outbox()[0]!.html)).toMatch(/Lịch cũ[^]*Sân 1[^<]*09\/12\/2026/);
    // Hẹn của dòng đầu chạy muộn: không còn gì để gửi (đã đánh dấu) → vẫn 1 thư
    pending.push({ run: () => undefined, ms: 0 });
    await drain();
    expect(outbox()).toHaveLength(1);
  });
});

describe("TC-111..TC-114, TC-119: huỷ, lỗi gửi, demo, escape, hạn mức", () => {
  it("TC-111: khách huỷ đơn trước hết giờ → không thư đổi lịch (not_found)", async () => {
    const d = await mkD123(w);
    await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    await prisma.booking.update({ where: { id: d.id }, data: { status: BookingStatus.CANCELLED } });
    await elapse();
    expect(outbox()).toHaveLength(0);
    expect(
      emailLogLines(logs).some(
        (l) => l.includes("kind=BOOKING_RESCHEDULED") && l.includes("reason=not_found"),
      ),
    ).toBe(true);
  });

  it("TC-112: SMTP lỗi → response vẫn 200 từ trước, log failed không chứa nội dung / địa chỉ đầy đủ", async () => {
    getMemoryTransport().behavior = () => {
      throw Object.assign(new Error(`Không gửi được tới ${w.KA.user.email}`), {
        code: "ECONNECTION",
      });
    };
    const d = await mkD123(w);
    const res = await move(d, to(w.A2.id, "2026-12-10", "18:00"));
    expect(res.status).toBe(200);
    clearLogs(logs);
    await elapse();
    const lines = emailLogLines(logs).join("\n");
    expect(lines).toContain("result=failed");
    expect(lines).not.toContain(w.KA.user.email);
    expect(lines).not.toContain("Lịch cũ");
  });

  it("TC-113: production + chủ đơn *.demo.local → không gửi (demo_domain)", async () => {
    setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "production" }));
    await prisma.user.update({
      where: { id: w.KA.user.id },
      data: { email: uniqueEmail("x").replace("@test.local", "@demo.local") },
    });
    try {
      const d = await mkD123(w);
      await move(d, to(w.A2.id, "2026-12-10", "18:00"));
      await elapse();
      expect(outbox()).toHaveLength(0);
      expect(emailLogLines(logs).some((l) => l.includes("reason=demo_domain"))).toBe(true);
    } finally {
      await prisma.user.update({ where: { id: w.KA.user.id }, data: { email: w.KA.user.email } });
    }
  });

  it("TC-114: tên sân có HTML được escape", async () => {
    await prisma.court.update({
      where: { id: w.A2.id },
      data: { name: `<script>alert(1)</script> "Sân"` },
    });
    try {
      const d = await mkD123(w);
      await move(d, to(w.A2.id, "2026-12-10", "18:00"));
      await elapse();
      const html = outbox()[0]!.html;
      expect(html).not.toContain("<script>");
      expect(html).toContain("&lt;script&gt;");
    } finally {
      await prisma.court.update({ where: { id: w.A2.id }, data: { name: "Sân 2" } });
    }
  });

  it("TC-119: Quản lý dời 12 đơn của cùng khách → 12 thư (không tính vào hạn mức 10 / tài khoản)", async () => {
    const bookings = [];
    for (let h = 6; h < 18; h++) {
      bookings.push(
        await mkB({
          userId: w.KA.user.id,
          courtId: w.A1.id,
          startAt: vn("2026-12-09", `${String(h).padStart(2, "0")}:00`),
          minutes: 60,
          price: 200_000,
        }),
      );
    }
    for (const b of bookings) {
      const hh = new Date(b.startAt.getTime() + 7 * 3_600_000).toISOString().slice(11, 16);
      const res = await postMove(
        w.QL.cookie,
        b.id,
        moveBody(b, to(w.A2.id, "2026-12-10", hh), "200000"),
      );
      expect(res.status).toBe(200);
    }
    await elapse();
    expect(outbox()).toHaveLength(12);
    expect(emailLogLines(logs).filter((l) => l.includes("reason=account_limit"))).toEqual([]);
  });
});
