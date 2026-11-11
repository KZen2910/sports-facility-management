import { describe, expect, it } from "vitest";
import { ApiError, INVALID_RESPONSE, NETWORK_ERROR, TOO_MANY_REQUESTS } from "@/lib/api";
import { DEFAULT_ERROR_MESSAGE } from "@/lib/error-messages";
import {
  LOAD_ERROR,
  availabilityError,
  browseErrorMessage,
  isBadRequest,
  serverTodayFrom,
} from "./errors";

// TC-117 (design 2.9)

const err = (status: number, code: string) => new ApiError(status, code, "technical message");

describe("browseErrorMessage", () => {
  it.each([
    [err(429, TOO_MANY_REQUESTS), "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"],
    [err(404, "VENUE_NOT_FOUND"), "Cụm sân không còn nhận đặt"],
    [err(500, "INTERNAL_ERROR"), "Máy chủ đang gặp sự cố, vui lòng thử lại sau"],
    [err(0, NETWORK_ERROR), "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại"],
    [err(502, INVALID_RESPONSE), "Máy chủ đang gặp sự cố, vui lòng thử lại sau"],
    [err(418, "SOMETHING_NEW"), DEFAULT_ERROR_MESSAGE],
    [new Error("x"), DEFAULT_ERROR_MESSAGE],
  ])("%s → câu tiếng Việt", (error, message) => {
    const text = browseErrorMessage(error);
    expect(text).toBe(message);
    expect(text).not.toMatch(/\d{3}|_/);
  });

  it("BAD_REQUEST có câu riêng", () => {
    expect(browseErrorMessage(err(400, "BAD_REQUEST"))).toMatch(/Ngày/);
    expect(isBadRequest(err(400, "BAD_REQUEST"))).toBe(true);
    expect(isBadRequest(err(500, "INTERNAL_ERROR"))).toBe(false);
  });
});

describe("availabilityError", () => {
  it("404 → 'Cụm sân không còn nhận đặt', không thử lại", () => {
    expect(availabilityError(err(404, "VENUE_NOT_FOUND"))).toMatchObject({
      title: "Cụm sân không còn nhận đặt",
      retry: false,
    });
  });

  it("lỗi khác → 'Không tải được lịch sân' + thử lại", () => {
    expect(availabilityError(err(500, "INTERNAL_ERROR"))).toEqual({
      title: LOAD_ERROR.availability,
      message: "Máy chủ đang gặp sự cố, vui lòng thử lại sau",
      retry: true,
    });
  });
});

describe("serverTodayFrom (gợi ý 14: details.today của lỗi ngày)", () => {
  const badDate = (details: unknown) => new ApiError(400, "BAD_REQUEST", "Ngày sai", details);

  it("lấy today hợp lệ đầu tiên trong details", () => {
    expect(serverTodayFrom(badDate([{ field: "date", message: "x", today: "2026-11-12" }]))).toBe(
      "2026-11-12",
    );
    expect(serverTodayFrom(badDate([{ field: "x" }, { today: "2026-11-13" }]))).toBe("2026-11-13");
  });

  it("không có / sai định dạng / ngày không có thật / lỗi khác → null", () => {
    expect(serverTodayFrom(badDate(undefined))).toBeNull();
    expect(serverTodayFrom(badDate({ today: "2026-11-12" }))).toBeNull();
    expect(serverTodayFrom(badDate([{ today: "12/11/2026" }]))).toBeNull();
    expect(serverTodayFrom(badDate([{ today: "2026-02-30" }]))).toBeNull();
    expect(serverTodayFrom(badDate([{ today: 20261112 }]))).toBeNull();
    expect(
      serverTodayFrom(new ApiError(500, "INTERNAL_ERROR", "x", [{ today: "2026-11-12" }])),
    ).toBeNull();
    expect(serverTodayFrom(new Error("x"))).toBeNull();
  });
});
