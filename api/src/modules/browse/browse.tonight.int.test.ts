import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingStatus } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { createUser, ensureTestDatabase } from "../../../test/db";
import {
  NOW,
  TODAY,
  TOMORROW,
  get,
  mkBooking,
  mkCourt,
  mkSport,
  mkVenue,
  vnAt,
} from "../../../test/browseFixtures";
import { cleanupVenueData, uid } from "../../../test/venueFixtures";

// Số sân trống tối nay của GET /api/venues (ui-polish design-wave3 mục 1, 3). "Tối nay" = 17:00–22:00
// giờ VN hôm nay giao giờ mở cửa; sân trống khi còn khoảng liền 60 phút bắt đầu ở mốc 30 phút,
// không sớm hơn bây giờ. "Bây giờ" mặc định = 14:10 giờ VN; test khác đặt lại bằng `at`.

let userId = 0;

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  userId = (await createUser()).id;
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  try {
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

const cid = (courts: Array<{ id: number }>, i: number): number => {
  const court = courts[i];
  if (!court) throw new Error(`Không có sân thứ ${i}`);
  return court.id;
};

const at = (hhmm: string) => vi.setSystemTime(vnAt(TODAY, hhmm));

const book = (
  courtId: number,
  start: string,
  end: string,
  status: BookingStatus = BookingStatus.CONFIRMED,
) => mkBooking(userId, courtId, TODAY, start, end, status);

// Tạo cụm 1 môn với `n` sân, trả về hàm đọc freeCourtsTonight của cụm đó qua API
const setup = async (n: number, hours: { openTime?: string; closeTime?: string } = {}) => {
  const tag = `tonight${uid()}`;
  const sport = await mkSport("Pickleball");
  const venue = await mkVenue({ name: `QA ${tag}`, ...hours });
  const courts = [];
  for (let i = 0; i < n; i++) courts.push(await mkCourt(venue.id, sport.id, `Sân ${i + 1}`));
  const read = async (extra: Record<string, string | number> = {}) => {
    const res = await get("/api/venues", { q: tag, ...extra });
    expect(res.status).toBe(200);
    return (res.body.data as Array<{ freeCourtsTonight: number | null }>)[0]?.freeCourtsTonight;
  };
  return { sport, venue, courts, read };
};

describe("freeCourtsTonight", () => {
  it("mọi sân trống → bằng số sân; trường cũ giữ nguyên", async () => {
    const { read } = await setup(3);
    expect(await read()).toBe(3);
    const res = await get("/api/venues", { q: "QA tonight" });
    expect(res.body.data[0]).toHaveProperty("fromPrice");
  });

  it("một sân kín 17:00–22:00 → trừ đi sân đó; sân kín hết → 0", async () => {
    const { courts, read } = await setup(2);
    await book(cid(courts, 0), "17:00", "22:00");
    expect(await read()).toBe(1);
    await book(cid(courts, 1), "16:00", "23:00");
    expect(await read()).toBe(0);
  });

  it("đơn CANCELLED không chiếm chỗ", async () => {
    const { courts, read } = await setup(1);
    await book(cid(courts, 0), "17:00", "22:00", BookingStatus.CANCELLED);
    expect(await read()).toBe(1);
  });

  it("đơn chồng một phần chỉ còn 30 phút liền → sân không được tính", async () => {
    const { courts, read } = await setup(1, { openTime: "06:00", closeTime: "18:30" });
    // Khung tối nay: 17:00–18:30. Đơn 17:30–18:30 chỉ chừa 17:00–17:30 (30 phút)
    await book(cid(courts, 0), "17:30", "18:30");
    expect(await read()).toBe(0);
  });

  it("còn đúng 60 phút liền ở giữa → được tính (đơn chạm mép không trùng)", async () => {
    const { courts, read } = await setup(1);
    await book(cid(courts, 0), "17:00", "19:00");
    await book(cid(courts, 0), "20:00", "22:00");
    expect(await read()).toBe(1);
  });

  it("lọc theo môn chỉ đếm sân của môn đó", async () => {
    const { venue, sport, read } = await setup(2);
    const other = await mkSport("Cầu lông");
    await mkCourt(venue.id, other.id, "Sân CL");
    expect(await read()).toBe(3);
    expect(await read({ sport: sport.id })).toBe(2);
    expect(await read({ sport: other.id })).toBe(1);
  });

  it("sân ngừng hoạt động không tính", async () => {
    const { venue, sport, read } = await setup(1);
    await mkCourt(venue.id, sport.id, "Sân ngừng", undefined, { isActive: false });
    expect(await read()).toBe(1);
  });

  it("trước 17:00 → tính cả khung; ngay mốc 30 phút kế tiếp làm tròn lên", async () => {
    const { courts, read } = await setup(1);
    at("10:00");
    expect(await read()).toBe(1);
    // 20:40 → khoảng sớm nhất bắt đầu 21:00 (21:00–22:00)
    at("20:40");
    expect(await read()).toBe(1);
    await book(cid(courts, 0), "21:00", "22:00");
    expect(await read()).toBe(0);
  });

  it("đơn đã qua trong tối nay không chặn khoảng còn lại; khoảng bắt đầu trước bây giờ không tính", async () => {
    const { courts, read } = await setup(1);
    await book(cid(courts, 0), "19:00", "22:00");
    at("18:10"); // sớm nhất 18:30 → 18:30–19:30 trùng đơn 19:00
    expect(await read()).toBe(0);
    at("17:50"); // sớm nhất 18:00 → 18:00–19:00 trống
    expect(await read()).toBe(1);
  });

  it("sau 21:00 → null; 20:59 vẫn còn 21:00–22:00", async () => {
    const { read } = await setup(2);
    at("20:59");
    expect(await read()).toBe(2);
    at("21:00");
    expect(await read()).toBeNull();
    at("23:30");
    expect(await read()).toBeNull();
  });

  it("cụm đóng cửa trước 18:00 → null; đóng 18:00 → còn khung 17:00–18:00", async () => {
    const early = await setup(1, { closeTime: "17:30" });
    expect(await early.read()).toBeNull();
    const late = await setup(1, { closeTime: "18:00" });
    expect(await late.read()).toBe(1);
    at("17:30");
    expect(await late.read()).toBeNull();
  });

  it("giờ mở cửa cắt khung: mở 19:30 thì chỉ xét từ 19:30", async () => {
    const { courts, read } = await setup(1, { openTime: "19:30", closeTime: "22:00" });
    // Khoảng hợp lệ: 19:30, 20:00, 20:30, 21:00. Đơn 19:30–21:00 chừa 21:00–22:00
    await book(cid(courts, 0), "19:30", "21:00");
    expect(await read()).toBe(1);
    await book(cid(courts, 0), "21:00", "21:30");
    expect(await read()).toBe(0);
  });

  it("đơn của ngày khác không ảnh hưởng", async () => {
    const { courts, read } = await setup(1);
    await mkBooking(userId, cid(courts, 0), TOMORROW, "17:00", "22:00");
    expect(await read()).toBe(1);
  });

  it("khoảng chưa có giá hôm nay không tính là trống (giống lưới giờ trống)", async () => {
    const tag = `tonight${uid()}`;
    const sport = await mkSport("Pickleball");
    const venue = await mkVenue({ name: `QA ${tag}` });
    // Không có khung giá nào
    await mkCourt(venue.id, sport.id, "Sân chưa giá", []);
    // Chỉ có giá ban ngày
    await mkCourt(venue.id, sport.id, "Sân giá ngày", [["06:00", "17:00", 100_000]]);
    // Có giá tối nay nhưng chỉ cho ngày khác (TODAY là Thứ 4 = 3)
    await mkCourt(venue.id, sport.id, "Sân giá T5", [["17:00", "22:00", 100_000]], { days: [4] });
    // Giá tối chỉ 30 phút → không đủ khoảng 60 phút
    await mkCourt(venue.id, sport.id, "Sân giá 30 phút", [["20:00", "20:30", 100_000]]);
    const read = async () => {
      const res = await get("/api/venues", { q: tag });
      expect(res.status).toBe(200);
      return (res.body.data as Array<{ freeCourtsTonight: number | null }>)[0]?.freeCourtsTonight;
    };
    expect(await read()).toBe(0);
    // Giá đủ 60 phút liền (hai khung nối nhau) → được tính
    await mkCourt(venue.id, sport.id, "Sân giá 20–21", [
      ["20:00", "20:30", 100_000],
      ["20:30", "21:00", 150_000],
    ]);
    expect(await read()).toBe(1);
  });
});
