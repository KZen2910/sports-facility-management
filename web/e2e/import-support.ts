import { createRequire } from "node:module";
import path from "node:path";
import { expect, type APIRequestContext } from "@playwright/test";

// Dữ liệu và file cho E2E nhập Excel (excel-import). Mọi thứ TỰ DỰNG qua API admin, không dùng
// "Sân 1" hay số liệu của seed (seed đổi theo ngày chạy): mỗi test có CỤM RIÊNG tên ngẫu nhiên, mở
// 06:00 – 23:00, 2 sân (Sân 1, Sân 2) cùng một môn, mỗi ngày 3 khung (100.000 / 150.000 / 200.000 ₫).
// Sửa file .xlsx bằng exceljs nạp từ api/node_modules (như xlsx.ts), không thêm thư viện cho web.

const apiRequire = createRequire(path.resolve(__dirname, "..", "..", "api", "package.json"));

type Cell = { value: unknown };
type Row = { getCell(column: number): Cell };
export type EditSheet = {
  name: string;
  rowCount: number;
  getRow(index: number): Row;
  addRow(values: unknown[]): unknown;
  spliceRows(start: number, count: number): void;
};
type EditWorkbook = {
  worksheets: EditSheet[];
  xlsx: { readFile(file: string): Promise<unknown>; writeFile(file: string): Promise<void> };
};
type ExcelJs = { Workbook: new () => EditWorkbook };

export const COURT_NAMES = ["Sân 1", "Sân 2"] as const;
export const BASE_RULES = [
  { startTime: "06:00", endTime: "12:00", pricePerHour: 100_000 },
  { startTime: "12:00", endTime: "17:00", pricePerHour: 150_000 },
  { startTime: "17:00", endTime: "23:00", pricePerHour: 200_000 },
] as const;
export const DAY_NAMES = [
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
  "Chủ nhật",
] as const;

export type ImportVenue = {
  id: number;
  slug: string;
  name: string;
  sportName: string;
  courts: { id: number; name: string }[];
};

type Data<T> = { data: T };

export async function createImportVenue(admin: APIRequestContext): Promise<ImportVenue> {
  const sports = await admin.get("/api/admin/sports");
  expect(sports.status(), "GET /api/admin/sports").toBe(200);
  const sport = (
    (await sports.json()) as Data<Array<{ id: number; name: string; isActive: boolean }>>
  ).data.find((s) => s.isActive);
  if (!sport) throw new Error("Không có môn nào đang hoạt động");

  const suffix = Math.random().toString(36).slice(2, 8);
  const name = `zz E2E Nhập ${suffix}`;
  const slug = `e2e-import-${suffix}`;
  const created = await admin.post("/api/admin/venues", {
    data: {
      name,
      slug,
      address: "1 Đường Thử Nghiệm",
      description: null,
      openTime: "06:00",
      closeTime: "23:00",
      gallery: [],
    },
  });
  expect(created.status(), "POST /api/admin/venues").toBe(201);
  const venueId = ((await created.json()) as Data<{ id: number }>).data.id;

  const courts: ImportVenue["courts"] = [];
  for (const courtName of COURT_NAMES) {
    const res = await admin.post(`/api/admin/venues/${venueId}/courts`, {
      data: { name: courtName, sportId: sport.id },
    });
    expect(res.status(), "POST courts").toBe(201);
    const court = ((await res.json()) as Data<{ id: number }>).data;
    courts.push({ id: court.id, name: courtName });
    for (let day = 0; day <= 6; day += 1) {
      const rules = await admin.put(`/api/admin/courts/${court.id}/price-rules/days/${day}`, {
        data: { rules: BASE_RULES },
      });
      expect(rules.status(), "PUT price-rules").toBe(200);
    }
  }
  return { id: venueId, slug, name, sportName: sport.name, courts };
}

/** Thêm sân con qua API (người khác sửa dữ liệu giữa lúc xem trước và xác nhận). */
export async function addCourt(
  admin: APIRequestContext,
  venueId: number,
  name: string,
): Promise<void> {
  const sports = (
    (await (await admin.get("/api/admin/sports")).json()) as Data<
      Array<{ id: number; isActive: boolean }>
    >
  ).data;
  const sport = sports.find((s) => s.isActive);
  const res = await admin.post(`/api/admin/venues/${venueId}/courts`, {
    data: { name, sportId: sport?.id },
  });
  expect(res.status(), "POST courts").toBe(201);
}

/** Mở file, cho `mutate` sửa, ghi ra `out`; trả `out`. */
export async function editWorkbook(
  source: string,
  out: string,
  mutate: (sheets: { courts: EditSheet; prices: EditSheet }) => void,
): Promise<string> {
  const ExcelJS = apiRequire("exceljs") as ExcelJs;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(source);
  const byName = (name: string): EditSheet => {
    const sheet = workbook.worksheets.find((s) => s.name === name);
    if (!sheet) throw new Error(`File mẫu không có sheet "${name}"`);
    return sheet;
  };
  mutate({ courts: byName("Sân con"), prices: byName("Bảng giá") });
  await workbook.xlsx.writeFile(out);
  return out;
}

export const PRICE_COL = { court: 1, day: 2, start: 3, end: 4, price: 5 } as const;

/** Giờ hiển thị "HH:mm" theo giờ Việt Nam của một mốc ISO (để so với chú thích hết hạn). */
export function vnClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
