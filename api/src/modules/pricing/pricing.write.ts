import { Prisma } from "../../generated/prisma/client";

// Lệnh GHI / KHOÁ dùng chung của bảng giá (design pricing 2.7, 2.12, ADR-0005; design excel-import
// 3.9). Tách khỏi pricing.service.ts để nhập Excel dùng đúng một bản, không chép lại. Giữ nguyên hành
// vi: mọi hàm chạy TRONG transaction của bên gọi; thứ tự khoá courts (id tăng dần) → venues FOR SHARE.
// Bên gọi là điểm phát sự kiện lưới giờ (slots.coverage.test.ts), các hàm này không tự phát.

export type Tx = Prisma.TransactionClient;
export type Hours = { openTime: string; closeTime: string };

// Chia nhỏ lệnh ghi lớn (sao chép 50 sân × 7 ngày × 48 khung = 16.800 dòng): 2.000 dòng × 5 cột
// = 10.000 tham số mỗi câu, xa giới hạn 65.535 placeholder của MySQL, gói tin vừa phải.
export const WRITE_CHUNK = 2_000;

// $queryRaw trả cột INT dạng number hoặc bigint tuỳ driver: đổi sang number ngay sau truy vấn,
// phần còn lại của hàm chỉ làm việc với number.
type RawId = number | bigint;
const toId = (value: RawId): number => Number(value);

export type LockedCourt = { id: number; name: string; venueId: number; sportId: number };
export type LockedVenue = Hours & { id: number; name: string };

// Đọc id (đọc thường, an toàn vì đã giữ khoá dòng sân) rồi xoá đúng các dòng đó.
export const deleteRulesByPk = async (tx: Tx, where: Prisma.PriceRuleWhereInput) => {
  const ids = (await tx.priceRule.findMany({ where, select: { id: true } })).map((r) => r.id);
  for (let i = 0; i < ids.length; i += WRITE_CHUNK) {
    await tx.priceRule.deleteMany({ where: { id: { in: ids.slice(i, i + WRITE_CHUNK) } } });
  }
};

// INSERT nhiều dòng bằng câu SQL có tham số (Prisma.sql, không ghép chuỗi): với 16.800 dòng,
// `createMany` qua driver adapter mất khoảng 2,4 giây giữ khoá, câu INSERT thô khoảng 0,5 giây
// (đo bằng pricing.load.int.test.ts). Dữ liệu đã qua Zod / dựng từ bảng giá nguồn.
export type RuleRowInput = {
  courtId: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  pricePerHour: Prisma.Decimal;
};

export const createRules = async (tx: Tx, data: RuleRowInput[]) => {
  for (let i = 0; i < data.length; i += WRITE_CHUNK) {
    const values = data
      .slice(i, i + WRITE_CHUNK)
      .map(
        (r) =>
          Prisma.sql`(${r.courtId}, ${r.dayOfWeek}, ${r.startTime}, ${r.endTime}, ${r.pricePerHour})`,
      );
    await tx.$executeRaw`
      INSERT INTO price_rules (court_id, day_of_week, start_time, end_time, price_per_hour)
      VALUES ${Prisma.join(values)}`;
  }
};

// Khoá sân nguồn + mọi sân đích trong MỘT câu, theo id tăng dần, không JOIN (design 2.12)
export const lockCourtsById = async (tx: Tx, ids: number[]): Promise<Map<number, LockedCourt>> => {
  const rows = await tx.$queryRaw<{ id: RawId; name: string; venueId: RawId; sportId: RawId }[]>`
    SELECT id, name, venue_id AS venueId, sport_id AS sportId
    FROM courts
    WHERE id IN (${Prisma.join(ids)})
    ORDER BY id
    FOR UPDATE`;
  return new Map(
    rows.map((c) => [
      toId(c.id),
      { id: toId(c.id), name: c.name, venueId: toId(c.venueId), sportId: toId(c.sportId) },
    ]),
  );
};

// Khoá các cụm (FOR SHARE) theo id tăng dần, SAU khi đã khoá mọi dòng courts
export const lockVenuesById = async (tx: Tx, ids: number[]): Promise<Map<number, LockedVenue>> => {
  const rows = await tx.$queryRaw<
    { id: RawId; name: string; openTime: string; closeTime: string }[]
  >`
    SELECT id, name, open_time AS openTime, close_time AS closeTime
    FROM venues
    WHERE id IN (${Prisma.join(ids)})
    ORDER BY id
    FOR SHARE`;
  return new Map(rows.map((v) => [toId(v.id), { ...v, id: toId(v.id) }]));
};
