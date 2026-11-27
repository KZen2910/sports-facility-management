import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import { BookingStatus, Role } from "../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import { TEST_EMAIL_PREFIX, ensureTestDatabase } from "../../../test/db";
import {
  DAY_AFTER,
  NOW,
  PLUS_13,
  PLUS_14,
  type R,
  SATURDAY,
  SUNDAY,
  TODAY,
  TOMORROW,
  addRules,
  cellsOf,
  get,
  listNames,
  mkBooking,
  mkCourt,
  mkSport,
  mkVenue,
  setupA,
} from "../../../test/browseFixtures";
import { cleanupVenueData, createUserWithCookie, uid } from "../../../test/venueFixtures";
import { BROWSE_MESSAGES as MSG } from "./browse.schema";
import { listVenues } from "./browse.service";
import { logger } from "../../lib/logger";

// API tra cứu công khai (design venue-browse 2): TC-001..TC-008, TC-010..TC-022, TC-030..TC-033,
// TC-040..TC-047, TC-080, TC-081. Cần MySQL test. "Bây giờ" = 11/11/2026 14:10 giờ VN.
// Mỗi test đặt tên cụm có từ khoá riêng (uid) và lọc V2 bằng `q` để không lẫn dữ liệu test khác.

let booker = { id: 0 };
const BOOKER_NAME = "Nguyễn QA";
const BOOKER_PHONE = "0900000001";
let bookerEmail = "";

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  bookerEmail = `${TEST_EMAIL_PREFIX}booker-${uid()}@test.local`;
  booker = await prisma.user.create({
    data: {
      email: bookerEmail,
      name: BOOKER_NAME,
      phone: BOOKER_PHONE,
      role: Role.CUSTOMER,
      passwordHash: "x",
    },
  });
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

const book = (
  courtId: number,
  date: string,
  start: string,
  end: string,
  status: BookingStatus = BookingStatus.CONFIRMED,
  endDate?: string,
) => mkBooking(booker.id, courtId, date, start, end, status, endDate);

const sortedKeys = (o: object) => Object.keys(o).sort();

// ---------------------------------------------------------------------------------------------
describe("1. Công khai, tham số, bảo mật", () => {
  it("TC-001: không cookie cả 5 route 200; mọi vai trò nhận body giống hệt", async () => {
    const { venue } = await setupA();
    const paths = [
      "/api/sports",
      `/api/venues?q=${encodeURIComponent(venue.name)}`,
      `/api/venues/${venue.slug}`,
      `/api/venues/${venue.slug}/availability?date=${TOMORROW}`,
      "/api/sitemap/venues",
    ];
    const strip = (body: { data?: { generatedAt?: string } }) => {
      if (body.data && "generatedAt" in body.data) delete body.data.generatedAt;
      return body;
    };
    const anonymous = [];
    for (const p of paths) {
      const res = await request(app).get(p);
      expect(res.status, p).toBe(200);
      anonymous.push(strip(res.body));
    }
    for (const role of [Role.CUSTOMER, Role.STAFF, Role.ADMIN]) {
      const { cookie } = await createUserWithCookie(role);
      for (const [i, p] of paths.entries()) {
        const res = await request(app).get(p).set("Cookie", cookie);
        expect(res.status).toBe(200);
        expect(strip(res.body), `${role} ${p}`).toEqual(anonymous[i]);
      }
    }
  });

  it("TC-002: tập khoá đúng bằng thiết kế, không lộ trường nội bộ / người đặt", async () => {
    const { venue, s1 } = await setupA();
    await book(s1.id, TOMORROW, "18:00", "19:30");

    const v2 = await get("/api/venues", { q: venue.name });
    const v3 = await get(`/api/venues/${venue.slug}`);
    const v4 = await get(`/api/venues/${venue.slug}/availability`, { date: TOMORROW });
    const v5 = await get("/api/sitemap/venues");

    // coverImage, gallery thêm ở ui-polish (design-api.md); freeCourtsTonight ở đợt 3 (design-wave3.md)
    expect(sortedKeys(v2.body.data[0])).toEqual([
      "address",
      "closeTime",
      "coverImage",
      "freeCourtsTonight",
      "fromPrice",
      "gallery",
      "id",
      "name",
      "openTime",
      "slug",
      "sports",
    ]);
    // availableSlot thêm theo Q-QA-09 (design 2.4)
    expect(sortedKeys(v2.body.meta)).toEqual([
      "availableSlot",
      "page",
      "pageSize",
      "total",
      "totalPages",
      "truncated",
    ]);
    expect(sortedKeys(v3.body.data)).toEqual([
      "address",
      "closeTime",
      "courts",
      "coverImage",
      "description",
      "fromPrice",
      "gallery",
      "id",
      "name",
      "openTime",
      "slug",
      "sports",
      "updatedAt",
    ]);
    expect(sortedKeys(v3.body.data.courts[0])).toEqual([
      "fromPrice",
      "id",
      "name",
      "priceTable",
      "sport",
    ]);
    expect(sortedKeys(v4.body.data)).toEqual([
      "closeTime",
      "courts",
      "date",
      "generatedAt",
      "openTime",
      "slotMinutes",
    ]);
    expect(sortedKeys(v4.body.data.courts[0])).toEqual(["cells", "id", "name", "sportId"]);
    expect(sortedKeys(v4.body.data.courts[0].cells[0])).toEqual(["start", "status"]);
    expect(sortedKeys(v5.body.data[0])).toEqual(["slug", "updatedAt"]);

    for (const res of [v2, v3, v4, v5]) {
      const text = JSON.stringify(res.body);
      for (const banned of [
        "isActive",
        "createdAt",
        "userId",
        "totalPrice",
        "bookingId",
        bookerEmail,
        BOOKER_NAME,
        BOOKER_PHONE,
      ]) {
        expect(text).not.toContain(banned);
      }
    }
  });

  it("TC-003: chỉ đọc – POST/PUT/PATCH/DELETE → 404, DB không đổi; route admin vẫn 401", async () => {
    const { venue } = await setupA();
    const before = await prisma.venue.count();
    const paths = [
      "/api/venues",
      `/api/venues/${venue.slug}`,
      `/api/venues/${venue.slug}/availability`,
      "/api/sports",
      "/api/sitemap/venues",
    ];
    for (const p of paths) {
      for (const method of ["post", "put", "patch", "delete"] as const) {
        const res = await request(app)[method](p).send({ name: "x" });
        expect(res.status, `${method} ${p}`).toBe(404);
      }
    }
    expect(await prisma.venue.count()).toBe(before);
    expect((await request(app).get("/api/admin/sports")).status).toBe(401);
    expect((await request(app).get("/api/admin/venues")).status).toBe(401);
  });

  it.each<[string, string, string]>([
    ["sport=abc", "sport", MSG.sportInvalid],
    ["sport=0", "sport", MSG.sportInvalid],
    ["sport=-1", "sport", MSG.sportInvalid],
    ["sport=1.5", "sport", MSG.sportInvalid],
    ["sport=99999999999", "sport", MSG.sportInvalid],
    ["q=a", "q", MSG.queryLength],
    [`q=${"a".repeat(101)}`, "q", MSG.queryLength],
    ["q=%20%20a%20%20", "q", MSG.queryLength],
    ["minPrice=150500", "minPrice", MSG.priceInvalid],
    ["minPrice=-1000", "minPrice", MSG.priceInvalid],
    ["minPrice=10001000", "minPrice", MSG.priceInvalid],
    ["minPrice=abc", "minPrice", MSG.priceInvalid],
    ["minPrice=200000&maxPrice=100000", "minPrice", MSG.priceInvalid],
    ["date=2026-02-30", "date", MSG.dateOutOfRange],
    ["date=2026-11-1", "date", MSG.dateOutOfRange],
    ["date=12/11/2026", "date", MSG.dateOutOfRange],
    [`date=${TOMORROW}&time=18:15`, "time", MSG.timeInvalid],
    [`date=${TOMORROW}&time=24:00`, "time", MSG.timeInvalid],
    [`date=${TOMORROW}&time=7:00`, "time", MSG.timeInvalid],
    ["time=18:00", "date", MSG.dateRequired],
    ["page=0", "page", MSG.pageInvalid],
    ["page=-1", "page", MSG.pageInvalid],
    ["page=abc", "page", MSG.pageInvalid],
    ["page=10001", "page", MSG.pageInvalid],
    ["pageSize=0", "pageSize", MSG.pageSizeInvalid],
    ["pageSize=13", "pageSize", MSG.pageSizeInvalid],
    ["sort=price", "sort", MSG.sortInvalid],
  ])("TC-004: V2 ?%s → 400 ở field %s", async (qs, field, message) => {
    const res = await request(app).get(`/api/venues?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("BAD_REQUEST");
    expect(res.body.error.details).toEqual([{ field, message }]);
  });

  it("TC-005: tham số lạ bị bỏ; mảng → 400; q rỗng như không lọc", async () => {
    const t = uid();
    const active = await mkVenue({ name: `QA B tham số ${t}` });
    const inactive = await mkVenue({ name: `QA A tham số ${t}`, isActive: false });
    const sport = await mkSport("Pickleball");
    await mkCourt(active.id, sport.id, "Sân 1");
    await mkCourt(inactive.id, sport.id, "Sân 1");

    const res = await request(app).get(
      `/api/venues?q=${encodeURIComponent(t)}&isActive=false&include=bookings&userId=1&orderBy=createdAt`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data.map((v: { id: number }) => v.id)).toEqual([active.id]);

    for (const qs of ["sport=1&sport=2", "q=ab&q=cd", "page=1&page=2"]) {
      const r = await request(app).get(`/api/venues?${qs}`);
      expect(r.status, qs).toBe(400);
    }
    // Express 5 dùng query parser "simple": q[$ne]=x là một khoá lạ tên "q[$ne]" → bị bỏ, không
    // thành object, không lọt vào Prisma.
    const noq = await request(app).get(`/api/venues?q%5B%24ne%5D=x`);
    const plain = await request(app).get(`/api/venues`);
    expect(noq.status).toBe(200);
    expect(noq.body).toEqual(plain.body);
    const empty = await request(app).get(`/api/venues?q=`);
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual(plain.body);
  });

  it.each(["ab", "a".repeat(101), "San-A", "a_b", "a%20b", "..%2F.."])(
    'TC-006: slug %s → 400 "Đường dẫn không hợp lệ" ở V3 và V4',
    async (slug) => {
      for (const path of [
        `/api/venues/${slug}`,
        `/api/venues/${slug}/availability?date=${TOMORROW}`,
      ]) {
        const res = await request(app).get(path);
        expect(res.status, path).toBe(400);
        expect(res.body.error.details).toEqual([{ field: "slug", message: MSG.slugInvalid }]);
      }
    },
  );

  it("TC-006: slug viết hoa của cụm thật không được đổi về chữ thường", async () => {
    const { venue } = await setupA();
    const res = await request(app).get(`/api/venues/${venue.slug.toUpperCase()}`);
    expect(res.status).toBe(400);
  });

  it("TC-007: slug không có / cụm ngừng / slug cũ → 404 VENUE_NOT_FOUND; slug mới 200", async () => {
    const { venue } = await setupA();
    const stopped = await mkVenue({ isActive: false });
    const admin = await createUserWithCookie(Role.ADMIN);
    const newSlug = `qa-moi-${uid()}`;
    const put = await request(app)
      .put(`/api/admin/venues/${venue.id}`)
      .set("Cookie", admin.cookie)
      .send({
        name: venue.name,
        slug: newSlug,
        address: venue.address,
        description: null,
        openTime: venue.openTime,
        closeTime: venue.closeTime,
      });
    expect(put.status).toBe(200);

    for (const slug of [`qa-khong-ton-tai-${uid()}`, stopped.slug, venue.slug]) {
      for (const path of [
        `/api/venues/${slug}`,
        `/api/venues/${slug}/availability?date=${TOMORROW}`,
      ]) {
        const res = await request(app).get(path);
        expect(res.status, path).toBe(404);
        expect(res.body.error).toMatchObject({
          code: "VENUE_NOT_FOUND",
          message: "Không tìm thấy cụm sân",
        });
      }
    }
    expect((await request(app).get(`/api/venues/${newSlug}`)).status).toBe(200);
  });

  it("TC-008: Cache-Control – 200 public max-age=60, lưới no-store, mọi lỗi no-store", async () => {
    const { venue } = await setupA();
    for (const path of [
      "/api/sports",
      "/api/venues",
      `/api/venues/${venue.slug}`,
      "/api/sitemap/venues",
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.headers["cache-control"], path).toBe("public, max-age=60");
    }
    const grid = await request(app).get(`/api/venues/${venue.slug}/availability?date=${TOMORROW}`);
    expect(grid.status).toBe(200);
    expect(grid.headers["cache-control"]).toBe("no-store");

    for (const [path, status] of [
      ["/api/venues?page=0", 400],
      [`/api/venues/qa-khong-co-${uid()}`, 404],
      [`/api/venues/${venue.slug}/availability?date=${PLUS_14}`, 400],
      [`/api/venues/qa-khong-co-${uid()}/availability?date=${TOMORROW}`, 404],
    ] as const) {
      const res = await request(app).get(path);
      expect(res.status, path).toBe(status);
      expect(res.headers["cache-control"], path).toBe("no-store");
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("2. Danh sách cụm sân V2", () => {
  it("TC-010: sắp theo tên A→Z, trùng tên theo id; mặc định trang 1, 12 cụm; giá chuỗi", async () => {
    const t = uid();
    const badminton = await mkSport("Cầu lông");
    const pickleball = await mkSport("Pickleball");
    const names = ["QA C", "QA A", "QA B", "QA D", "QA D"].map((n) => `${n} ${t}`);
    const venues = [];
    for (const name of names) {
      const v = await mkVenue({ name });
      await mkCourt(v.id, badminton.id, "Sân 1", [["06:00", "23:00", 80_000]]);
      venues.push(v);
    }
    await mkCourt(venues[1]!.id, pickleball.id, "Sân 2");

    const res = await get("/api/venues", { q: t });
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({
      page: 1,
      pageSize: 12,
      total: 5,
      totalPages: 1,
      availableSlot: null,
      truncated: false,
    });
    expect(res.body.data.map((v: { id: number }) => v.id)).toEqual([
      venues[1]!.id,
      venues[2]!.id,
      venues[0]!.id,
      venues[3]!.id,
      venues[4]!.id,
    ]);
    const a = res.body.data[0];
    expect(a).toMatchObject({ openTime: "06:00", closeTime: "23:00", fromPrice: "80000" });
    expect(a.sports.map((s: { id: number }) => s.id)).toEqual([badminton.id, pickleball.id]);
  });

  it("TC-011: cụm ngừng / không có sân hiển thị bị ẩn; sân ngừng không kéo giá", async () => {
    const t = uid();
    const pickleball = await mkSport("Pickleball");
    const badminton = await mkSport("Cầu lông");
    const stoppedSport = await mkSport("Môn ngừng", false);
    const stopped = await mkVenue({ name: `QA 1 ${t}`, isActive: false });
    await mkCourt(stopped.id, pickleball.id, "Sân 1");
    const allStopped = await mkVenue({ name: `QA 2 ${t}` });
    await mkCourt(allStopped.id, pickleball.id, "Sân 1", undefined, { isActive: false });
    const onlyStoppedSport = await mkVenue({ name: `QA 3 ${t}` });
    await mkCourt(onlyStoppedSport.id, stoppedSport.id, "Sân 1");
    const ok = await mkVenue({ name: `QA 4 ${t}` });
    await mkCourt(ok.id, pickleball.id, "Sân 1", [["06:00", "23:00", 120_000]]);
    await mkCourt(ok.id, badminton.id, "Sân 2", [["06:00", "23:00", 50_000]], { isActive: false });

    for (const sort of ["name", "newest"]) {
      const res = await get("/api/venues", { q: t, sort });
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({
        id: ok.id,
        fromPrice: "120000",
        sports: [{ id: pickleball.id, name: pickleball.name }],
      });
    }
    const sitemap = (await get("/api/sitemap/venues")).body.data.map(
      (v: { slug: string }) => v.slug,
    );
    expect(sitemap).toContain(ok.slug);
    for (const v of [stopped, allStopped, onlyStoppedSport]) expect(sitemap).not.toContain(v.slug);
  });

  it("TC-012: lọc môn – chỉ cụm có sân đúng môn, giá từ chỉ xét môn đó", async () => {
    const { venue: a, pickleball, badminton } = await setupA();
    const b = await mkVenue({ name: `QA Cụm B ${uid()}` });
    await mkCourt(b.id, badminton.id, "Sân 1", [["06:00", "23:00", 90_000]]);
    const stoppedSport = await mkSport("Môn ngừng", false);
    await mkCourt(a.id, stoppedSport.id, "Sân ngừng môn");

    const pb = await get("/api/venues", { sport: pickleball.id });
    expect(pb.body.data.map((v: { id: number }) => v.id)).toEqual([a.id]);
    expect(pb.body.data[0].fromPrice).toBe("120000");
    expect(pb.body.data[0].sports.map((s: { id: number }) => s.id).sort()).toEqual(
      [pickleball.id, badminton.id].sort(),
    );

    const cl = await get("/api/venues", { sport: badminton.id });
    const byId = Object.fromEntries(
      cl.body.data.map((v: { id: number; fromPrice: string }) => [v.id, v.fromPrice]),
    );
    expect(Object.keys(byId).map(Number).sort()).toEqual([a.id, b.id].sort());
    expect(byId[a.id]).toBe("80000");

    for (const sport of [stoppedSport.id, 2_147_483_000]) {
      const res = await get("/api/venues", { sport });
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
      expect(res.body.meta).toMatchObject({ total: 0, page: 1, totalPages: 0 });
    }
  });

  it("TC-013: từ khoá trong tên hoặc địa chỉ, không phân biệt hoa thường / dấu; % và _ là chữ", async () => {
    const t = uid();
    const sport = await mkSport("Cầu lông");
    const mk = async (name: string, address = `Số 9 Đường ${t}`) => {
      const v = await mkVenue({ name, address });
      await mkCourt(v.id, sport.id, "Sân 1");
      return v;
    };
    const binhMinh = await mk(`QA Nhà thi đấu Bình Minh ${t}`, `12 Lê Lợi ${t}`);
    const pct = await mk(`QA Sân 50% ${t}`);
    const fiveHundred = await mk(`QA Sân 500 ${t}`);
    const aUnderB = await mk(`QA a_b ${t}`);
    const axb = await mk(`QA axb ${t}`);

    const ids = async (q: string) =>
      (await get("/api/venues", { q })).body.data.map((v: { id: number }) => v.id) as number[];

    for (const q of [
      "bình minh",
      "BÌNH MINH",
      "binh minh",
      "Lê Lợi",
      "Bình".normalize("NFD"),
      "  Bình Minh  ",
    ]) {
      expect(await ids(q), q).toContain(binhMinh.id);
    }
    const p = await ids("50%");
    expect(p).toContain(pct.id);
    expect(p).not.toContain(fiveHundred.id);
    const u = await ids("a_b");
    expect(u).toContain(aUnderB.id);
    expect(u).not.toContain(axb.id);
  });

  it("TC-014: lọc giá theo giá từ; biên bằng được giữ; cụm chưa có giá bị loại khi lọc", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const prices = [90_000, 100_000, 150_000, 160_000, 300_000, 301_000];
    const byPrice = new Map<number | null, number>();
    for (const p of prices) {
      const v = await mkVenue({ name: `QA Giá ${t} ${p}` });
      await mkCourt(v.id, sport.id, "Sân 1", [["06:00", "23:00", p]]);
      byPrice.set(p, v.id);
    }
    const noPrice = await mkVenue({ name: `QA Giá ${t} không` });
    await mkCourt(noPrice.id, sport.id, "Sân 1", []);
    byPrice.set(null, noPrice.id);

    const ids = async (query: Record<string, number>) =>
      ((await get("/api/venues", { q: t, ...query })).body.data as Array<{ id: number }>)
        .map((v) => v.id)
        .sort();
    const expectPrices = (list: Array<number | null>) => list.map((p) => byPrice.get(p)!).sort();

    expect(await ids({ maxPrice: 100_000 })).toEqual(expectPrices([90_000, 100_000]));
    expect(await ids({ maxPrice: 150_000 })).toEqual(expectPrices([90_000, 100_000, 150_000]));
    expect(await ids({ maxPrice: 200_000 })).toEqual(
      expectPrices([90_000, 100_000, 150_000, 160_000]),
    );
    expect(await ids({ maxPrice: 300_000 })).toEqual(
      expectPrices([90_000, 100_000, 150_000, 160_000, 300_000]),
    );
    expect(await ids({ minPrice: 150_000 })).toEqual(
      expectPrices([150_000, 160_000, 300_000, 301_000]),
    );
    expect(await ids({})).toEqual(expectPrices([...prices, null]));
    const all = await get("/api/venues", { q: t });
    expect(all.body.data.find((v: { id: number }) => v.id === noPrice.id).fromPrice).toBeNull();
  });

  it("TC-015: giá từ chỉ xét phần khung nằm trong giờ mở cửa", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const v1 = await mkVenue({ name: `QA Giờ 1 ${t}` });
    await mkCourt(v1.id, sport.id, "Sân 1", [
      ["05:00", "06:00", 50_000],
      ["06:00", "22:00", 150_000],
      ["22:00", "24:00", 60_000],
    ]);
    const v2 = await mkVenue({ name: `QA Giờ 2 ${t}` });
    await mkCourt(v2.id, sport.id, "Sân 1", [["05:00", "06:00", 50_000]]);
    const res = await get("/api/venues", { q: t });
    const price = Object.fromEntries(
      res.body.data.map((v: { id: number; fromPrice: string | null }) => [v.id, v.fromPrice]),
    );
    expect(price[v1.id]).toBe("60000");
    expect(price[v2.id]).toBeNull();
  });

  it("TC-016: giờ trống – đơn chồng loại cụm, đơn chạm mép / huỷ / ngày khác không", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const one = async (label: string) => {
      const v = await mkVenue({ name: `QA ${label} ${t}` });
      const c = await mkCourt(v.id, sport.id, "Sân 1");
      return { v, c };
    };
    const a = await one("A");
    await mkCourt(a.v.id, sport.id, "Sân 2"); // Sân 2 trống → cụm A vẫn còn chỗ
    await book(a.c.id, TOMORROW, "18:00", "19:00");
    const b = await one("B");
    await book(b.c.id, TOMORROW, "18:30", "19:30", BookingStatus.PENDING);
    const c = await one("C");
    await book(c.c.id, TOMORROW, "17:00", "18:00");
    const d = await one("D");
    await book(d.c.id, TOMORROW, "19:00", "20:00");
    const e = await one("E");
    await book(e.c.id, TOMORROW, "18:00", "19:00", BookingStatus.CANCELLED);
    const f = await one("F");
    await book(f.c.id, TOMORROW, "18:00", "19:00", BookingStatus.CHECKED_IN);
    const g = await one("G");
    await book(g.c.id, TOMORROW, "17:30", "18:30");
    const h = await one("H");
    await book(h.c.id, DAY_AFTER, "18:00", "19:00");

    const res = await get("/api/venues", { q: t, date: TOMORROW, time: "18:00" });
    expect(res.status).toBe(200);
    expect(res.body.data.map((v: { name: string }) => v.name.split(" ")[1])).toEqual([
      "A",
      "C",
      "D",
      "E",
      "H",
    ]);
    expect(res.body.meta.availableSlot).toEqual({ date: TOMORROW, start: "18:00", end: "19:00" });
  });

  it("TC-017: giờ trống – giờ mở cửa, bảng giá phủ kín, thứ trong tuần, 24:00", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const mk = async (
      label: string,
      hours: { openTime?: string; closeTime?: string },
      rules?: R[],
      days?: number[],
    ) => {
      const v = await mkVenue({ name: `QA ${label} ${t}`, ...hours });
      await mkCourt(v.id, sport.id, "Sân 1", rules, { days });
      return v.name;
    };
    const close19 = await mk("đóng19", { closeTime: "19:00" });
    const open06 = await mk("mở06", {});
    const gap = await mk("hởgiá", {}, [
      ["06:00", "18:30", 100_000],
      ["19:00", "23:00", 100_000],
    ]);
    const close24 = await mk("đóng24", { closeTime: "24:00" });
    const thuOnly = await mk("thứ5", {}, undefined, [4]);
    const sunOnly = await mk("cn", {}, undefined, [0]);

    const at = (date: string, time: string) => listNames({ q: t, date, time });
    expect(await at(TOMORROW, "18:00")).toContain(close19);
    expect(await at(TOMORROW, "18:30")).not.toContain(close19);
    expect(await at(TOMORROW, "05:30")).not.toContain(open06);
    expect(await at(TOMORROW, "18:00")).not.toContain(gap);
    expect(await at(TOMORROW, "23:00")).toContain(close24);
    const late = await get("/api/venues", { q: t, date: TOMORROW, time: "23:30" });
    expect(late.body.data.map((v: { name: string }) => v.name)).not.toContain(close24);
    expect(late.body.meta.availableSlot).toEqual({ date: TOMORROW, start: "23:30", end: "24:00" });
    expect(await at(TOMORROW, "10:00")).toContain(thuOnly);
    expect(await at(DAY_AFTER, "10:00")).not.toContain(thuOnly);
    expect(await at(SUNDAY, "10:00")).toContain(sunOnly);
    expect(await at(SATURDAY, "10:00")).not.toContain(sunOnly);
  });

  it("TC-018: khung đã bắt đầu (≤ bây giờ) → rỗng; 14:30 còn", async () => {
    const { venue } = await setupA();
    for (const time of ["13:00", "14:00"]) {
      const res = await get("/api/venues", { q: venue.name, date: TODAY, time });
      expect(res.body.data).toEqual([]);
      expect(res.body.meta).toMatchObject({ page: 1, total: 0, totalPages: 0 });
    }
    expect(await listNames({ q: venue.name, date: TODAY, time: "14:30" })).toEqual([venue.name]);
  });

  it("TC-019: giờ trống + môn; chỉ date không lọc giờ", async () => {
    const { venue, pickleball, s1, s2 } = await setupA();
    await book(s1.id, TOMORROW, "18:00", "19:00");
    await book(s2.id, TOMORROW, "18:00", "19:00");
    const q = venue.name;
    expect(await listNames({ q, date: TOMORROW, time: "18:00", sport: pickleball.id })).toEqual([]);
    expect(await listNames({ q, date: TOMORROW, time: "18:00" })).toEqual([venue.name]);
    const onlyDate = await get("/api/venues", { q, date: TOMORROW });
    const plain = await get("/api/venues", { q });
    expect(onlyDate.body).toEqual(plain.body);
  });

  it("TC-020: phân trang, kẹp trang cuối, không trùng / sót", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const created: number[] = [];
    for (let i = 0; i < 14; i++) {
      const v = await mkVenue({ name: `QA Trang ${t} ${String(i).padStart(2, "0")}` });
      await mkCourt(v.id, sport.id, "Sân 1");
      created.push(v.id);
    }
    const page = async (query: Record<string, number>) =>
      (await get("/api/venues", { q: t, ...query })).body;
    const p1 = await page({ page: 1 });
    expect(p1.data).toHaveLength(12);
    expect(p1.meta).toMatchObject({ page: 1, totalPages: 2, total: 14 });
    const p2 = await page({ page: 2 });
    expect(p2.data).toHaveLength(2);
    for (const n of [3, 10_000]) {
      const p = await page({ page: n });
      expect(p.meta.page).toBe(2);
      expect(p.data).toEqual(p2.data);
    }
    const ids = [...p1.data, ...p2.data].map((v: { id: number }) => v.id);
    expect(ids).toEqual(created);
    const small = await page({ pageSize: 6, page: 3 });
    expect(small.data).toHaveLength(2);
    expect(small.meta).toMatchObject({ page: 3, totalPages: 3 });

    const empty = await get("/api/venues", { q: `khong-co-${uid()}`, page: 5 });
    expect(empty.body.data).toEqual([]);
    expect(empty.body.meta).toMatchObject({ page: 1, total: 0, totalPages: 0 });
  });

  it("TC-021: sort=newest&pageSize=6 – 6 cụm hiển thị mới nhất, trùng createdAt theo id giảm", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const base = Date.UTC(2026, 9, 1);
    const visible: Array<{ id: number; createdAt: number }> = [];
    for (let i = 0; i < 8; i++) {
      const createdAt = base + (i === 7 ? 6 : i) * 86_400_000; // cụm 6 và 7 cùng createdAt
      const v = await mkVenue({ name: `QA Mới ${t} ${i}` });
      await prisma.venue.update({ where: { id: v.id }, data: { createdAt: new Date(createdAt) } });
      await mkCourt(v.id, sport.id, "Sân 1");
      visible.push({ id: v.id, createdAt });
    }
    const stopped = await mkVenue({ name: `QA Mới ${t} ngừng`, isActive: false });
    await mkCourt(stopped.id, sport.id, "Sân 1");
    const empty = await mkVenue({ name: `QA Mới ${t} trống` });
    await mkCourt(empty.id, sport.id, "Sân 1", undefined, { isActive: false });

    const res = await get("/api/venues", { q: t, sort: "newest", pageSize: 6 });
    const expected = [...visible]
      .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)
      .slice(0, 6)
      .map((v) => v.id);
    expect(res.body.data.map((v: { id: number }) => v.id)).toEqual(expected);
  });

  it("TC-022: có lọc mà vượt trần ứng viên – chỉ xét N cụm đầu, truncated, cảnh báo 1 lần, log không chứa từ khoá", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const v = await mkVenue({ name: `QA Trần ${t} ${i}` });
      await mkCourt(v.id, sport.id, "Sân 1");
      ids.push(v.id);
    }
    const base = { q: t, page: 1, pageSize: 12 } as const;
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      // Lọc giá: nạp tối đa 3 ứng viên theo thứ tự tên
      const byPrice = await listVenues(
        { ...base, sort: "name", maxPrice: 200_000 },
        { now: NOW, maxCandidates: 3 },
      );
      expect(byPrice.data.map((v) => v.id)).toEqual(ids.slice(0, 3));
      expect(byPrice.meta).toMatchObject({ total: 3, truncated: true });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(t);

      // Lọc giờ trống + sort=newest: N ứng viên đầu theo thứ tự mới nhất
      const byTime = await listVenues(
        { ...base, sort: "newest", date: TOMORROW, time: "18:00" },
        { now: NOW, maxCandidates: 3 },
      );
      expect(byTime.data.map((v) => v.id)).toEqual([...ids].reverse().slice(0, 3));
      expect(byTime.meta.truncated).toBe(true);

      // Có lọc nhưng không vượt trần → truncated false
      const fits = await listVenues(
        { ...base, sort: "name", maxPrice: 200_000 },
        { now: NOW, maxCandidates: 5 },
      );
      expect(fits.meta).toMatchObject({ total: 5, truncated: false });
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      warn.mockRestore();
    }
  });

  it("TC-023: không lọc giá / giờ – phân trang trong DB, không bị trần ứng viên cắt, giữ thứ tự", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const ids: number[] = [];
    for (let i = 0; i < 5; i++) {
      const v = await mkVenue({ name: `QA DB ${t} ${i}` });
      await mkCourt(v.id, sport.id, "Sân 1", [["06:00", "23:00", 100_000 + i * 1_000]]);
      ids.push(v.id);
    }
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    try {
      const all = await listVenues(
        { q: t, page: 1, pageSize: 12, sort: "name" },
        { now: NOW, maxCandidates: 3 },
      );
      expect(all.data.map((v) => v.id)).toEqual(ids);
      expect(all.meta).toMatchObject({ total: 5, totalPages: 1, truncated: false });
      expect(all.data.map((v) => v.fromPrice)).toEqual([
        "100000",
        "101000",
        "102000",
        "103000",
        "104000",
      ]);
      // Chỉ có date (không time) vẫn là "không lọc giờ" → nhánh DB
      const onlyDate = await listVenues(
        { q: t, date: TOMORROW, page: 2, pageSize: 2, sort: "newest" },
        { now: NOW, maxCandidates: 3 },
      );
      expect(onlyDate.data.map((v) => v.id)).toEqual([ids[2], ids[1]]);
      expect(onlyDate.meta).toMatchObject({ page: 2, total: 5, totalPages: 3, truncated: false });
      // Trang vượt → trang cuối (skip tính từ trang thực)
      const last = await listVenues(
        { q: t, page: 99, pageSize: 2, sort: "name" },
        { now: NOW, maxCandidates: 3 },
      );
      expect(last.data.map((v) => v.id)).toEqual([ids[4]]);
      expect(last.meta.page).toBe(3);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------------------------
describe("3. Chi tiết cụm V3", () => {
  it("TC-030: mô tả giữ xuống dòng, sân con sắp theo môn rồi tên kiểu số", async () => {
    const { venue, pickleball, badminton, s1, s2, cl } = await setupA({
      description: "Dòng 1\nDòng 2",
    });
    const s10 = await mkCourt(venue.id, pickleball.id, "Sân 10", [["06:00", "23:00", 150_000]]);
    const res = await get(`/api/venues/${venue.slug}`);
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.description).toBe("Dòng 1\nDòng 2");
    const dbVenue = await prisma.venue.findUniqueOrThrow({ where: { id: venue.id } });
    expect(d.updatedAt).toBe(dbVenue.updatedAt.toISOString());
    expect(d.courts.map((c: { id: number }) => c.id)).toEqual([cl.id, s1.id, s2.id, s10.id]);
    expect(d.sports).toEqual([
      { id: badminton.id, name: badminton.name },
      { id: pickleball.id, name: pickleball.name },
    ]);
    expect(d.fromPrice).toBe("80000");
    expect(d.courts[0]).toMatchObject({
      name: "Sân CL",
      sport: { id: badminton.id, name: badminton.name },
      fromPrice: "80000",
    });
  });

  it("TC-031: sân con ngừng / môn ngừng không hiện, không kéo giá", async () => {
    const { venue, pickleball, s1, s2, cl } = await setupA();
    const stoppedSport = await mkSport("Môn ngừng", false);
    await mkCourt(venue.id, pickleball.id, "Sân ngừng", [["06:00", "23:00", 50_000]], {
      isActive: false,
    });
    await mkCourt(venue.id, stoppedSport.id, "Sân môn ngừng", [["06:00", "23:00", 40_000]]);
    const d = (await get(`/api/venues/${venue.slug}`)).body.data;
    expect(d.courts.map((c: { id: number }) => c.id)).toEqual([cl.id, s1.id, s2.id]);
    expect(d.sports.map((s: { id: number }) => s.id)).not.toContain(stoppedSport.id);
    expect(d.fromPrice).toBe("80000");
  });

  it("TC-032: cụm hoạt động, mọi sân con ngừng → V3 200 courts [], V4 200 courts []", async () => {
    const sport = await mkSport("Pickleball");
    const v = await mkVenue();
    await mkCourt(v.id, sport.id, "Sân 1", undefined, { isActive: false });
    const v3 = await get(`/api/venues/${v.slug}`);
    expect(v3.status).toBe(200);
    expect(v3.body.data).toMatchObject({ courts: [], sports: [], fromPrice: null });
    const v4 = await get(`/api/venues/${v.slug}/availability`, { date: TOMORROW });
    expect(v4.status).toBe(200);
    expect(v4.body.data.courts).toEqual([]);
  });

  it("TC-033: priceTable gom ngày giống nhau, cắt ngoài giờ, ngày trống slots []", async () => {
    const sport = await mkSport("Pickleball");
    const v = await mkVenue();
    const weekday: R[] = [
      ["06:00", "17:00", 120_000],
      ["17:00", "23:00", 200_000],
    ];
    const weekend: R[] = [["06:00", "23:00", 250_000]];
    const c1 = await mkCourt(v.id, sport.id, "Sân 1", weekday, { days: [1, 2, 3, 4, 5] });
    await addRules(c1.id, weekend, [6, 0]);
    const c2 = await mkCourt(v.id, sport.id, "Sân 2", weekday, { days: [1, 2, 4, 5] });
    await addRules(c2.id, weekend, [6, 0]);
    await addRules(c2.id, [["05:00", "06:00", 10_000]], [1]);

    const courts = (await get(`/api/venues/${v.slug}`)).body.data.courts;
    const slotsWeekday = [
      { startTime: "06:00", endTime: "17:00", pricePerHour: "120000" },
      { startTime: "17:00", endTime: "23:00", pricePerHour: "200000" },
    ];
    const slotsWeekend = [{ startTime: "06:00", endTime: "23:00", pricePerHour: "250000" }];
    expect(courts[0].priceTable).toEqual([
      { days: [1, 2, 3, 4, 5], slots: slotsWeekday },
      { days: [6, 0], slots: slotsWeekend },
    ]);
    expect(courts[1].priceTable).toEqual([
      { days: [1, 2, 4, 5], slots: slotsWeekday },
      { days: [3], slots: [] },
      { days: [6, 0], slots: slotsWeekend },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------
describe("4. Lưới giờ V4", () => {
  const grid = (slug: string, date: string) => get(`/api/venues/${slug}/availability`, { date });

  it("TC-040: 34 ô 06:00…22:30, trạng thái hợp lệ, thứ tự sân như V3", async () => {
    const { venue } = await setupA();
    const res = await grid(venue.slug, TOMORROW);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      date: TOMORROW,
      slotMinutes: 30,
      openTime: "06:00",
      closeTime: "23:00",
      generatedAt: NOW.toISOString(),
    });
    const v3 = await get(`/api/venues/${venue.slug}`);
    expect(res.body.data.courts.map((c: { id: number }) => c.id)).toEqual(
      v3.body.data.courts.map((c: { id: number }) => c.id),
    );
    for (const c of res.body.data.courts) {
      expect(c.cells).toHaveLength(34);
      expect(c.cells[0].start).toBe("06:00");
      expect(c.cells.at(-1).start).toBe("22:30");
      for (const cell of c.cells) {
        expect(["AVAILABLE", "BOOKED", "UNAVAILABLE", "PAST"]).toContain(cell.status);
      }
    }
  });

  it.each([BookingStatus.PENDING, BookingStatus.CONFIRMED, BookingStatus.CHECKED_IN])(
    "TC-041: đơn %s 18:00–19:30 phủ 3 ô; chạm mép, đơn huỷ, ngày khác không",
    async (status) => {
      const { venue, s1, s2 } = await setupA();
      await book(s1.id, TOMORROW, "18:00", "19:30", status);
      await book(s1.id, TOMORROW, "20:00", "21:00", BookingStatus.CANCELLED);
      await book(s2.id, DAY_AFTER, "18:00", "19:00");
      const res = await grid(venue.slug, TOMORROW);
      const c1 = cellsOf(res.body, s1.id);
      expect(
        ["17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30"].map((s) => c1[s]),
      ).toEqual(["AVAILABLE", "BOOKED", "BOOKED", "BOOKED", "AVAILABLE", "AVAILABLE", "AVAILABLE"]);
      expect(Object.values(cellsOf(res.body, s2.id))).not.toContain("BOOKED");
    },
  );

  it("TC-042: hôm nay 14:10 – ô ≤ 14:00 PAST (PAST hơn BOOKED); ngày mai không PAST", async () => {
    const { venue, s1 } = await setupA();
    await book(s1.id, TODAY, "08:00", "09:00");
    await book(s1.id, TODAY, "16:00", "17:00");
    const today = cellsOf((await grid(venue.slug, TODAY)).body, s1.id);
    const starts = Object.keys(today);
    for (const s of starts) {
      if (s <= "14:00") expect(today[s], s).toBe("PAST");
      else expect(today[s], s).not.toBe("PAST");
    }
    expect(today["08:00"]).toBe("PAST");
    expect(today["14:30"]).toBe("AVAILABLE");
    expect(today["16:00"]).toBe("BOOKED");
    const tomorrow = cellsOf((await grid(venue.slug, TOMORROW)).body, s1.id);
    expect(Object.values(tomorrow)).not.toContain("PAST");

    vi.setSystemTime(new Date("2026-11-11T07:30:00.000Z")); // đúng 14:30 VN
    expect(cellsOf((await grid(venue.slug, TODAY)).body, s1.id)["14:30"]).toBe("PAST");
  });

  it("TC-043: hở giá → UNAVAILABLE, BOOKED ưu tiên hơn; khung ngoài giờ không sinh ô", async () => {
    const sport = await mkSport("Pickleball");
    const v = await mkVenue();
    const s1 = await mkCourt(v.id, sport.id, "Sân 1", [
      ["06:00", "11:00", 100_000],
      ["13:00", "23:00", 100_000],
    ]);
    const s2 = await mkCourt(v.id, sport.id, "Sân 2", [["06:00", "23:00", 100_000]], {
      days: [0, 1, 2, 3, 5, 6],
    });
    const cl = await mkCourt(v.id, sport.id, "Sân CL", [
      ["05:00", "06:00", 50_000],
      ["06:00", "23:00", 100_000],
    ]);
    await book(s1.id, TOMORROW, "12:00", "13:00");
    const body = (await grid(v.slug, TOMORROW)).body;
    const c1 = cellsOf(body, s1.id);
    expect(["10:30", "11:00", "11:30", "12:00", "12:30", "13:00"].map((s) => c1[s])).toEqual([
      "AVAILABLE",
      "UNAVAILABLE",
      "UNAVAILABLE",
      "BOOKED",
      "BOOKED",
      "AVAILABLE",
    ]);
    const c2 = Object.values(cellsOf(body, s2.id));
    expect(c2).toHaveLength(34);
    expect(new Set(c2)).toEqual(new Set(["UNAVAILABLE"]));
    expect(Object.keys(cellsOf(body, cl.id))[0]).toBe("06:00");
  });

  it("TC-044: cụm 00:00–24:00 – 48 ô, đơn qua nửa đêm không lấn sang ngày khác", async () => {
    const sport = await mkSport("Pickleball");
    const v = await mkVenue({ openTime: "00:00", closeTime: "24:00" });
    const s1 = await mkCourt(v.id, sport.id, "Sân 1");
    await book(s1.id, TOMORROW, "23:00", "24:00");
    await book(s1.id, DAY_AFTER, "00:00", "01:00");
    await book(s1.id, TODAY, "23:30", "24:00");
    const c = cellsOf((await grid(v.slug, TOMORROW)).body, s1.id);
    expect(Object.keys(c)).toHaveLength(48);
    expect(Object.keys(c).at(-1)).toBe("23:30");
    expect([c["23:00"], c["23:30"], c["00:00"], c["00:30"]]).toEqual([
      "BOOKED",
      "BOOKED",
      "AVAILABLE",
      "AVAILABLE",
    ]);
  });

  it("TC-045: Chủ nhật dùng khung dayOfWeek 0; kết quả không đổi theo TZ của máy", async () => {
    const sport = await mkSport("Pickleball");
    const v = await mkVenue();
    const s1 = await mkCourt(
      v.id,
      sport.id,
      "Sân 1",
      [
        ["06:00", "11:00", 100_000],
        ["13:00", "23:00", 100_000],
      ],
      { days: [6] },
    );
    await addRules(s1.id, [["06:00", "23:00", 150_000]], [0]);
    const originalTz = process.env["TZ"];
    try {
      const results = [];
      for (const tz of ["UTC", "America/New_York", "Asia/Ho_Chi_Minh"]) {
        process.env["TZ"] = tz;
        const sun = Object.values(cellsOf((await grid(v.slug, SUNDAY)).body, s1.id));
        const sat = Object.values(cellsOf((await grid(v.slug, SATURDAY)).body, s1.id));
        expect(sun).not.toContain("UNAVAILABLE");
        expect(sat.filter((s) => s === "UNAVAILABLE")).toHaveLength(4);
        results.push([sun, sat]);
      }
      expect(results[1]).toEqual(results[0]);
      expect(results[2]).toEqual(results[0]);
    } finally {
      if (originalTz === undefined) delete process.env["TZ"];
      else process.env["TZ"] = originalTz;
    }
  });

  it("TC-046: biên nửa đêm VN – 23:30 và 00:10", async () => {
    const sport = await mkSport("Pickleball");
    const v = await mkVenue({ openTime: "00:00", closeTime: "24:00" });
    const s1 = await mkCourt(v.id, sport.id, "Sân 1");

    vi.setSystemTime(new Date("2026-11-11T16:30:00.000Z")); // 23:30 VN 11/11
    const late = await grid(v.slug, "2026-11-11");
    expect(late.status).toBe(200);
    expect(new Set(Object.values(cellsOf(late.body, s1.id)))).toEqual(new Set(["PAST"]));
    expect((await grid(v.slug, "2026-11-24")).status).toBe(200);
    expect((await grid(v.slug, "2026-11-25")).status).toBe(400);

    vi.setSystemTime(new Date("2026-11-11T17:10:00.000Z")); // 00:10 VN 12/11
    const yesterday = await grid(v.slug, "2026-11-11");
    expect(yesterday.status).toBe(400);
    // details.today theo giờ VN của API để web hồi phục khi đồng hồ máy khách lệch (gợi ý 14)
    expect(yesterday.body.error.details).toEqual([
      { field: "date", message: MSG.dateOutOfRange, today: "2026-11-12" },
    ]);
    const early = await grid(v.slug, "2026-11-12");
    expect(early.status).toBe(200);
    const c = cellsOf(early.body, s1.id);
    expect(c["00:00"]).toBe("PAST");
    expect(c["00:30"]).toBe("AVAILABLE");
    expect((await grid(v.slug, "2026-11-25")).status).toBe(200);
  });

  it("TC-047: ngày thiếu / hôm qua / +14 / không có thật → 400 field date; hôm nay, +13 → 200", async () => {
    const { venue } = await setupA();
    const missing = await request(app).get(`/api/venues/${venue.slug}/availability`);
    expect(missing.status).toBe(400);
    expect(missing.body.error.details).toEqual([{ field: "date", message: MSG.dateRequired }]);
    for (const date of ["2026-11-10", PLUS_14, "2026-02-30"]) {
      const res = await grid(venue.slug, date);
      expect(res.status, date).toBe(400);
      expect(res.body.error.details).toEqual([
        { field: "date", message: MSG.dateOutOfRange, today: TODAY },
      ]);
    }
    for (const date of [TODAY, PLUS_13]) expect((await grid(venue.slug, date)).status).toBe(200);
  });
});

// ---------------------------------------------------------------------------------------------
describe("8. Môn, sitemap", () => {
  it("TC-080: chỉ môn hoạt động có sân con hiển thị; sắp theo tên; đúng { id, name }", async () => {
    const shown = await mkSport("Pickleball");
    const stopped = await mkSport("Môn ngừng", false);
    const empty = await mkSport("Môn trống");
    const hidden = await mkSport("Môn ẩn");
    const v = await mkVenue();
    const stoppedVenue = await mkVenue({ isActive: false });
    await mkCourt(v.id, shown.id, "Sân 1");
    await mkCourt(v.id, stopped.id, "Sân 2");
    await mkCourt(v.id, hidden.id, "Sân 3", undefined, { isActive: false });
    await mkCourt(stoppedVenue.id, hidden.id, "Sân 1");

    const res = await get("/api/sports");
    const ids = res.body.data.map((s: { id: number }) => s.id);
    expect(ids).toContain(shown.id);
    for (const s of [stopped, empty, hidden]) expect(ids).not.toContain(s.id);
    for (const s of res.body.data) expect(sortedKeys(s)).toEqual(["id", "name"]);
    // Sắp theo tên (collation MySQL) – so với chính DB sắp
    const expected = await prisma.sport.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    expect(res.body.data).toEqual(expected);
  });

  it("TC-081: sitemap chỉ cụm hiển thị, sắp theo slug; updatedAt không đổi khi đổi giá", async () => {
    const t = uid();
    const sport = await mkSport("Pickleball");
    const a = await mkVenue({ slug: `qa-${t}-a` });
    const b = await mkVenue({ slug: `qa-${t}-b` });
    const stopped = await mkVenue({ slug: `qa-${t}-c`, isActive: false });
    const empty = await mkVenue({ slug: `qa-${t}-d` });
    const ca = await mkCourt(a.id, sport.id, "Sân 1");
    await mkCourt(b.id, sport.id, "Sân 1");
    await mkCourt(stopped.id, sport.id, "Sân 1");
    await mkCourt(empty.id, sport.id, "Sân 1", undefined, { isActive: false });

    const list = async () =>
      (
        (await get("/api/sitemap/venues")).body.data as Array<{ slug: string; updatedAt: string }>
      ).filter((v) => v.slug.startsWith(`qa-${t}-`));
    const first = await list();
    expect(first.map((v) => v.slug)).toEqual([a.slug, b.slug]);
    const dbA = await prisma.venue.findUniqueOrThrow({ where: { id: a.id } });
    expect(first[0]?.updatedAt).toBe(dbA.updatedAt.toISOString());

    await addRules(ca.id, [["05:00", "06:00", 1_000]], [1]);
    expect(await list()).toEqual(first);
  });
});
