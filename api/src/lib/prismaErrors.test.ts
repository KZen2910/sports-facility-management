import { describe, expect, it } from "vitest";
import { Prisma } from "../generated/prisma/client";
import { isRecordNotFound, isUniqueViolation } from "./prismaErrors";

const knownError = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError("lỗi giả", { code, clientVersion: "7.0.0", meta });

// Dạng meta thật của Prisma 7 + adapter MariaDB khi trùng unique index
const adapterMeta = (index: string) => ({
  modelName: "Venue",
  driverAdapterError: {
    name: "DriverAdapterError",
    cause: { kind: "UniqueConstraintViolation", constraint: { index }, table: "venues" },
  },
});

describe("isUniqueViolation (TC-040)", () => {
  it("P2002 đúng index (meta của driver adapter) → true", () => {
    expect(
      isUniqueViolation(knownError("P2002", adapterMeta("venues_slug_key")), "venues_slug_key"),
    ).toBe(true);
  });

  it("P2002 đúng target dạng meta.target (chuỗi hoặc mảng) → true", () => {
    expect(
      isUniqueViolation(knownError("P2002", { target: "sports_name_key" }), "sports_name_key"),
    ).toBe(true);
    expect(
      isUniqueViolation(knownError("P2002", { target: ["sports_name_key"] }), "sports_name_key"),
    ).toBe(true);
  });

  it("P2002 của index khác → false", () => {
    const err = knownError("P2002", adapterMeta("courts_venue_id_name_key"));
    expect(isUniqueViolation(err, "venues_slug_key")).toBe(false);
  });

  it("P2002 không có meta mà vẫn truyền target → false", () => {
    expect(isUniqueViolation(knownError("P2002"), "venues_slug_key")).toBe(false);
  });

  it("không truyền target: mọi P2002 → true", () => {
    expect(isUniqueViolation(knownError("P2002"))).toBe(true);
  });

  it("P2025, lỗi thường, giá trị không phải lỗi → false", () => {
    expect(isUniqueViolation(knownError("P2025"), "venues_slug_key")).toBe(false);
    expect(isUniqueViolation(new Error("P2002"), "venues_slug_key")).toBe(false);
    expect(isUniqueViolation({ code: "P2002" })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});

describe("isRecordNotFound", () => {
  it("chỉ nhận P2025", () => {
    expect(isRecordNotFound(knownError("P2025"))).toBe(true);
    expect(isRecordNotFound(knownError("P2002"))).toBe(false);
    expect(isRecordNotFound(new Error("x"))).toBe(false);
  });
});
