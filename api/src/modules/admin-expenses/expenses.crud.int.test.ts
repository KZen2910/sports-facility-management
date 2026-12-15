import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma";
import { fromDbDate } from "../../utils/time";
import { dashboardWorld, type DashboardWorld } from "../../../test/dashboardFixtures";
import { ensureTestDatabase } from "../../../test/db";
import {
  NOW_A,
  getExpenses,
  mkExpense,
  mkFreeMonth,
  sendExpense,
  wipeExpenses,
} from "../../../test/analyticsFixtures";
import { cleanupVenueData, cookieFor, createVenue } from "../../../test/venueFixtures";

// admin-analytics TC-1181, TC-1187..TC-1197, TC-1202 (E1–E6: thêm, sửa, xoá, đánh dấu; AC-05.x, BR-13..15)

type Item = {
  id: number;
  category: string;
  amount: string;
  note: string | null;
  version: number;
  updatedAt: string;
  updatedBy: { id: number; name: string };
};
type VenueRow = {
  id: number;
  name: string;
  isActive: boolean;
  status: string;
  total: string;
  items: Item[];
};

let w: DashboardWorld;
let ql: string;
let ids: number[];

const body = (o: Record<string, unknown> = {}) => ({
  month: "2026-12",
  venueId: w.A.id,
  category: "ELECTRICITY",
  amount: "4500000",
  note: "Hoá đơn EVN",
  ...o,
});
const add = async (o: Record<string, unknown> = {}) => {
  const res = await sendExpense("post", "", ql, { body: body(o) });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.data as Item;
};
const list = async (q: Record<string, unknown> = { month: "2026-12" }) => {
  const res = await getExpenses(ql, q);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const data = res.body.data as { month: string; total: string; venues: VenueRow[] };
  // chỉ các cụm của test này (DB test có thể còn cụm khác)
  return { ...data, venues: data.venues.filter((v) => v.name.startsWith(w.run)) };
};
const rowOf = (d: { venues: VenueRow[] }, venueId: number) =>
  d.venues.find((v) => v.id === venueId);

beforeAll(async () => {
  await ensureTestDatabase();
  await cleanupVenueData();
  w = await dashboardWorld();
  ql = await cookieFor(w.QL.user);
  ids = [w.A.id, w.B.id, w.X.id, w.E.id];
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_A);
  await wipeExpenses(ids);
  return () => vi.useRealTimers();
});
afterAll(async () => {
  try {
    await wipeExpenses(ids);
    await cleanupVenueData();
  } finally {
    await prisma.$disconnect();
  }
});

describe("TC-1187: thêm khoản chi (AC-05.2)", () => {
  it("201, version 1, người tạo = người sửa, tháng lưu ngày 1; E1 cập nhật tổng", async () => {
    const created = await add();
    expect(created).toMatchObject({
      category: "ELECTRICITY",
      amount: "4500000",
      note: "Hoá đơn EVN",
      version: 1,
      updatedBy: { id: w.QL.user.id, name: w.QL.user.name },
    });
    const row = await prisma.venueExpense.findUniqueOrThrow({ where: { id: created.id } });
    expect(fromDbDate(row.month)).toBe("2026-12-01");
    expect(row.createdById).toBe(w.QL.user.id);
    expect(row.updatedById).toBe(w.QL.user.id);
    const d = await list();
    expect(rowOf(d, w.A.id)).toMatchObject({ status: "ENTERED", total: "4500000" });
    expect(BigInt(d.total)).toBeGreaterThanOrEqual(4_500_000n);
  });
});

describe("TC-1181: số tiền lớn lưu và đọc lại đúng chuỗi", () => {
  it.each([
    ["1", "1"],
    [10_000_000_000, "10000000000"],
    ["10000000000", "10000000000"],
  ])("%j", async (amount, text) => {
    const created = await add({ amount });
    expect(created.amount).toBe(text);
    expect(rowOf(await list(), w.A.id)?.items[0]?.amount).toBe(text);
  });
});

describe("TC-1188: nhiều khoản cùng danh mục", () => {
  it("lưu cả hai, sắp theo danh mục rồi id, tổng đúng", async () => {
    const e1 = await add({ amount: "1000000", note: "HĐ 1" });
    const w1 = await add({ category: "WATER", amount: "200000", note: null });
    const e2 = await add({ amount: "2500000", note: "HĐ 2" });
    const row = rowOf(await list(), w.A.id);
    expect(row?.items.map((i) => i.id)).toEqual([e1.id, e2.id, w1.id]);
    expect(row?.total).toBe("3700000");
  });
});

describe("TC-1189: thêm khoản đầu tiên tự bỏ đánh dấu", () => {
  it("dòng free_months bị xoá; E1 trả ENTERED", async () => {
    await mkFreeMonth(w.A.id, "2026-12", w.QL.user.id);
    expect(rowOf(await list(), w.A.id)?.status).toBe("NO_EXPENSE");
    await add();
    expect(await prisma.venueExpenseFreeMonth.count({ where: { venueId: w.A.id } })).toBe(0);
    expect(rowOf(await list(), w.A.id)?.status).toBe("ENTERED");
  });
});

describe("TC-1190: cụm không tồn tại / đã ngừng", () => {
  it("404 VENUE_NOT_FOUND; cụm ngừng thêm được", async () => {
    const nf = await sendExpense("post", "", ql, { body: body({ venueId: 999_999 }) });
    expect(nf.status).toBe(404);
    expect(nf.body.error).toEqual({ code: "VENUE_NOT_FOUND", message: "Không tìm thấy cụm sân" });
    const ok = await sendExpense("post", "", ql, { body: body({ venueId: w.X.id }) });
    expect(ok.status).toBe(201);
  });
});

describe("TC-1191: E1 theo cụm (AC-05.1)", () => {
  it("ENTERED / MISSING / NO_EXPENSE; cụm ngừng chỉ hiện khi có khoản hoặc dấu; sắp xếp", async () => {
    const Y = await createVenue({ name: `${w.run} Zzz ngừng`, isActive: false });
    const U = w.QL.user.id;
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 1_000_000, userId: U });
    await mkExpense({
      venueId: w.A.id,
      month: "2026-12",
      category: "WATER",
      amount: 500_000,
      userId: U,
    });
    await mkFreeMonth(w.E.id, "2026-12", U);
    await mkExpense({ venueId: w.X.id, month: "2026-12", amount: 250_000, userId: U });
    const d = await list();
    expect(rowOf(d, w.A.id)).toMatchObject({ status: "ENTERED", total: "1500000", isActive: true });
    expect(rowOf(d, w.B.id)).toMatchObject({ status: "MISSING", total: "0", items: [] });
    expect(rowOf(d, w.E.id)).toMatchObject({ status: "NO_EXPENSE" });
    expect(rowOf(d, w.X.id)).toMatchObject({ status: "ENTERED", isActive: false });
    expect(rowOf(d, Y.id)).toBeUndefined(); // ngừng, không có gì
    // đang hoạt động trước, rồi A→Z tiếng Việt
    const order = d.venues.map((v) => `${v.isActive ? 1 : 0}:${v.name}`);
    expect(order[order.length - 1]?.startsWith("0:")).toBe(true);
    const active = d.venues.filter((v) => v.isActive).map((v) => v.name);
    expect(active).toEqual([...active].sort((a, b) => a.localeCompare(b, "vi")));
    await prisma.venue.delete({ where: { id: Y.id } });
  });
  it("total của tháng = Σ khoản của mọi cụm", async () => {
    const U = w.QL.user.id;
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 1_000, userId: U });
    await mkExpense({ venueId: w.B.id, month: "2026-12", amount: 2_000, userId: U });
    const res = await getExpenses(ql, { month: "2026-12" });
    const all = (res.body.data.venues as VenueRow[]).reduce((n, v) => n + BigInt(v.total), 0n);
    expect(res.body.data.total).toBe(all.toString());
  });
});

describe("TC-1192: E1 biên", () => {
  it("thiếu month → tháng hiện tại giờ VN; venueId lọc một cụm; không có → 404", async () => {
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 7_000, userId: w.QL.user.id });
    const res = await getExpenses(ql, { venueId: w.A.id });
    expect(res.status).toBe(200);
    expect(res.body.data.month).toBe("2026-12");
    expect(res.body.data.venues).toHaveLength(1);
    expect(res.body.data.venues[0].total).toBe("7000");
    const nf = await getExpenses(ql, { venueId: 999_999 });
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe("VENUE_NOT_FOUND");
    // lọc cụm ngừng không có gì: vẫn trả đúng cụm đó
    const x = await getExpenses(ql, { venueId: w.X.id, month: "2026-12" });
    expect(x.body.data.venues).toHaveLength(1);
    expect(x.body.data.venues[0].status).toBe("MISSING");
  });
  it("dấu cũ còn sót khi đã có khoản bị bỏ qua; không trả email người sửa", async () => {
    await mkFreeMonth(w.A.id, "2026-12", w.QL.user.id);
    await mkExpense({ venueId: w.A.id, month: "2026-12", amount: 5_000, userId: w.QL.user.id });
    const res = await getExpenses(ql, { month: "2026-12", venueId: w.A.id });
    expect(res.body.data.venues[0].status).toBe("ENTERED");
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(w.QL.user.email);
    expect(text).not.toContain("@");
  });
});

describe("TC-1193: sửa khoản chi (AC-05.3)", () => {
  it("200, version tăng, người sửa đổi, người tạo giữ nguyên", async () => {
    const other = w.QLD.user;
    const created = await add();
    await prisma.venueExpense.update({
      where: { id: created.id },
      data: { updatedAt: new Date("2026-12-01T00:00:00Z") },
    });
    const res = await sendExpense("put", `/${created.id}`, await cookieFor(other), {
      body: { version: 1, category: "RENT", amount: "4800000", note: null },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({
      id: created.id,
      version: 2,
      amount: "4800000",
      category: "RENT",
      note: null,
      updatedBy: { id: other.id },
    });
    expect(new Date(res.body.data.updatedAt).getTime()).toBeGreaterThan(
      new Date("2026-12-01T00:00:01Z").getTime(),
    );
    const row = await prisma.venueExpense.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.createdById).toBe(w.QL.user.id);
    expect(rowOf(await list(), w.A.id)?.items[0]?.amount).toBe("4800000");
  });
});

describe("TC-1194: sửa với version lệch / khoản đã xoá", () => {
  it("409 EXPENSE_CHANGED không đổi dữ liệu; 404 EXPENSE_NOT_FOUND", async () => {
    const created = await add();
    await sendExpense("put", `/${created.id}`, ql, {
      body: { version: 1, category: "ELECTRICITY", amount: "1", note: null },
    });
    const stale = await sendExpense("put", `/${created.id}`, ql, {
      body: { version: 1, category: "ELECTRICITY", amount: "999", note: null },
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toEqual({
      code: "EXPENSE_CHANGED",
      message: "Khoản chi phí vừa được người khác sửa, vui lòng tải lại",
    });
    expect(
      (await prisma.venueExpense.findUniqueOrThrow({ where: { id: created.id } })).amount.toFixed(
        0,
      ),
    ).toBe("1");
    await prisma.venueExpense.delete({ where: { id: created.id } });
    const gone = await sendExpense("put", `/${created.id}`, ql, {
      body: { version: 2, category: "ELECTRICITY", amount: "5", note: null },
    });
    expect(gone.status).toBe(404);
    expect(gone.body.error).toEqual({
      code: "EXPENSE_NOT_FOUND",
      message: "Khoản chi phí không còn tồn tại",
    });
  });
});

describe("TC-1195: xoá khoản chi (AC-05.3)", () => {
  it("204; sai version → 409; đã xoá → 404", async () => {
    const created = await add();
    const bad = await sendExpense("delete", `/${created.id}`, ql, { query: { version: 7 } });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe("EXPENSE_CHANGED");
    const ok = await sendExpense("delete", `/${created.id}`, ql, { query: { version: 1 } });
    expect(ok.status).toBe(204);
    expect(await prisma.venueExpense.count({ where: { id: created.id } })).toBe(0);
    const again = await sendExpense("delete", `/${created.id}`, ql, { query: { version: 1 } });
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe("EXPENSE_NOT_FOUND");
  });
});

describe("TC-1196: đánh dấu không có chi phí (E5, E6)", () => {
  it("E5 200 NO_EXPENSE, gọi lại vẫn 200; E6 204 cả khi có và không có dấu; /no-expense không bị /:id nuốt", async () => {
    const q = { month: "2026-12", venueId: w.B.id };
    const first = await sendExpense("put", "/no-expense", ql, { body: q });
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.data).toEqual({ month: "2026-12", venueId: w.B.id, status: "NO_EXPENSE" });
    expect((await sendExpense("put", "/no-expense", ql, { body: q })).status).toBe(200);
    expect(await prisma.venueExpenseFreeMonth.count({ where: { venueId: w.B.id } })).toBe(1);
    expect(rowOf(await list(), w.B.id)?.status).toBe("NO_EXPENSE");
    const del = await sendExpense("delete", "/no-expense", ql, { query: q });
    expect(del.status).toBe(204);
    expect((await sendExpense("delete", "/no-expense", ql, { query: q })).status).toBe(204);
    expect(rowOf(await list(), w.B.id)?.status).toBe("MISSING");
  });
});

describe("TC-1197: lỗi của E5", () => {
  it("đã có khoản → 409; cụm không tồn tại → 404; tháng ngoài phạm vi → 400", async () => {
    await add();
    const has = await sendExpense("put", "/no-expense", ql, {
      body: { month: "2026-12", venueId: w.A.id },
    });
    expect(has.status).toBe(409);
    expect(has.body.error).toEqual({
      code: "EXPENSE_MONTH_HAS_ITEMS",
      message: "Cụm sân này đã có khoản chi phí trong tháng",
    });
    const nf = await sendExpense("put", "/no-expense", ql, {
      body: { month: "2026-12", venueId: 999_999 },
    });
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe("VENUE_NOT_FOUND");
    const bad = await sendExpense("put", "/no-expense", ql, {
      body: { month: "2030-01", venueId: w.B.id },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.details[0].message).toBe("Tháng không hợp lệ");
  });
});

describe("TC-1202: ghi chú giống công thức hoặc HTML lưu và trả nguyên văn", () => {
  it.each(['=HYPERLINK("http://x")', "+1", "-1", "@a", "<script>alert(1)</script>"])(
    "%s",
    async (note) => {
      const created = await add({ note });
      expect(created.note).toBe(note);
      expect(rowOf(await list(), w.A.id)?.items.at(-1)?.note).toBe(note);
    },
  );
});

describe("400 trả câu theo ô qua API (AC-05.4)", () => {
  it("số tiền, danh mục, ghi chú, sửa tháng", async () => {
    const msg = async (o: Record<string, unknown>) => {
      const r = await sendExpense("post", "", ql, { body: body(o) });
      expect(r.status).toBe(400);
      return r.body.error.details.map(
        (d: { field: string; message: string }) => `${d.field}: ${d.message}`,
      );
    };
    expect(await msg({ amount: 0 })).toEqual(["amount: Số tiền phải lớn hơn 0"]);
    expect(await msg({ amount: "1.5" })).toEqual(["amount: Số tiền phải là số nguyên (đồng)"]);
    expect(await msg({ category: undefined })).toEqual(["category: Vui lòng chọn danh mục"]);
    expect(await msg({ category: "OTHER", note: "" })).toEqual([
      "note: Vui lòng ghi rõ khoản chi ở ghi chú",
    ]);
    const created = await add();
    const imm = await sendExpense("put", `/${created.id}`, ql, {
      body: { version: 1, month: "2026-11", category: "RENT", amount: "1", note: null },
    });
    expect(imm.status).toBe(400);
    expect(imm.body.error.details[0].message).toContain("Không đổi được tháng hoặc cụm sân");
  });
});
