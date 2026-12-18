import { beforeEach, describe, expect, it, vi } from "vitest";

// Unit (không cần DB): ghi cột ngày của updateTheme theo loại chủ đề, và rowHasDates khi đọc.
// Mock prisma; test tích hợp thật nằm ở seasonalThemes.update.int.test.ts (CI).

const tx = vi.hoisted(() => ({
  seasonalTheme: {
    create: vi.fn(),
    updateMany: vi.fn(),
    findUnique: vi.fn(),
  },
}));
const prismaMock = vi.hoisted(() => ({
  seasonalTheme: { findMany: vi.fn() },
  $transaction: vi.fn(),
}));
vi.mock("../../lib/prisma", () => ({ prisma: prismaMock }));

import { listPublic, updateTheme } from "./seasonal-themes.service";

const row = (over: Record<string, unknown> = {}) => ({
  themeId: "noel",
  mode: "AUTO",
  scope: "TOGGLE",
  startMonth: 12,
  startDay: 1,
  endMonth: 1,
  endDay: 6,
  version: 1,
  updatedAt: new Date("2026-12-18T00:00:00Z"),
  updatedBy: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  prismaMock.$transaction.mockImplementation(async (fn: (t: typeof tx) => unknown) => fn(tx));
  tx.seasonalTheme.findUnique.mockResolvedValue(row());
});

describe("updateTheme: cột ngày theo loại chủ đề", () => {
  it("Tết (âm lịch) ghi NULL cả 4 cột ngày", async () => {
    tx.seasonalTheme.findUnique.mockResolvedValue(
      row({ themeId: "tet", startMonth: null, startDay: null, endMonth: null, endDay: null }),
    );
    await updateTheme("tet", { mode: "ON", scope: "SITE", version: 0 }, 7);
    expect(tx.seasonalTheme.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        themeId: "tet",
        startMonth: null,
        startDay: null,
        endMonth: null,
        endDay: null,
        updatedById: 7,
      }),
    });
  });

  it("Noel ghi đủ ngày từ body", async () => {
    await updateTheme(
      "noel",
      {
        mode: "AUTO",
        scope: "SITE",
        version: 0,
        start: { month: 12, day: 5 },
        end: { month: 1, day: 3 },
      },
      7,
    );
    expect(tx.seasonalTheme.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ startMonth: 12, startDay: 5, endMonth: 1, endDay: 3 }),
    });
  });

  it("chủ đề cố định mà body thiếu start / end: ném lỗi, KHÔNG ghi NULL", async () => {
    await expect(
      updateTheme("noel", { mode: "AUTO", scope: "SITE", version: 0 }, 7),
    ).rejects.toThrow(/thiếu start/);
    expect(tx.seasonalTheme.create).not.toHaveBeenCalled();
    expect(tx.seasonalTheme.updateMany).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });
});

describe("listPublic: dòng cố định thiếu ngày", () => {
  it("Noel có dòng NULL ngày → mặc định danh mục; có đủ ngày → ngày trong dòng; Tết không có ngày", async () => {
    prismaMock.seasonalTheme.findMany.mockResolvedValue([row({ startMonth: null })]);
    let { themes } = await listPublic();
    expect(themes.find((t) => t.id === "noel")).toMatchObject({
      start: { month: 12, day: 1 },
      end: { month: 1, day: 6 },
    });
    expect(themes.find((t) => t.id === "tet")).toEqual({
      id: "tet",
      mode: "AUTO",
      scope: "TOGGLE",
      priority: 0,
      calendar: "LUNAR",
    });
    prismaMock.seasonalTheme.findMany.mockResolvedValue([
      row({ startMonth: 11, startDay: 20, endMonth: 1, endDay: 2 }),
    ]);
    ({ themes } = await listPublic());
    expect(themes.find((t) => t.id === "noel")).toMatchObject({
      start: { month: 11, day: 20 },
      end: { month: 1, day: 2 },
    });
  });
});
