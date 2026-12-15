import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import {
  SCAN_OUTCOME_VIEW,
  scanOutcomeOfBooking,
  scanOutcomeOfError,
  type ScanKind,
} from "./scan-outcome";

// ui-polish-2 TC-1334..1341: phân loại kết quả quét ở web (design 2.1, ADR-0034)

const api = (code: string, status = 400) => new ApiError(status, code, "x");

describe("scanOutcomeOfError", () => {
  it.each(["INVALID_CHECK_IN_CODE", "BAD_REQUEST"])("TC-1334 %s → invalid, đỏ, CircleX", (code) => {
    const outcome = scanOutcomeOfError(api(code))!;
    expect(outcome.kind).toBe("invalid");
    expect(outcome.title).toBe("Mã không hợp lệ");
    expect(outcome.tone).toBe("danger");
    expect(outcome.Icon.displayName ?? outcome.Icon.name).toMatch(/CircleX/);
    expect(outcome.feedback).toBe("error");
  });

  it("TC-1335 CHECK_IN_CODE_UNAVAILABLE → used với tiêu đề riêng; NOT_FOUND → wrong-venue", () => {
    const used = scanOutcomeOfError(api("CHECK_IN_CODE_UNAVAILABLE", 409))!;
    expect([used.kind, used.title, used.tone]).toEqual([
      "used",
      "Mã đã dùng hoặc đơn đã huỷ",
      "neutral",
    ]);
    const wrong = scanOutcomeOfError(api("NOT_FOUND", 404))!;
    expect([wrong.kind, wrong.title, wrong.tone]).toEqual([
      "wrong-venue",
      "Đơn không thuộc cụm sân của bạn",
      "warning",
    ]);
  });

  it("TC-1336 not-today và expired", () => {
    const today = scanOutcomeOfError(api("CHECK_IN_CODE_NOT_TODAY", 422))!;
    expect([today.kind, today.title, today.tone]).toEqual([
      "not-today",
      "Không đúng ngày chơi",
      "warning",
    ]);
    const expired = scanOutcomeOfError(api("CHECK_IN_CODE_EXPIRED", 422))!;
    expect([expired.kind, expired.title, expired.tone]).toEqual([
      "expired",
      "Mã đã hết hạn",
      "warning",
    ]);
  });

  it("TC-1337 FORBIDDEN: xám, không thử lại, không phản hồi; 401 → null", () => {
    const outcome = scanOutcomeOfError(api("FORBIDDEN", 403))!;
    expect(outcome.kind).toBe("forbidden");
    expect(outcome.tone).toBe("neutral");
    expect(outcome.retry).toBe(false);
    expect(outcome.feedback).toBeNull();
    expect(scanOutcomeOfError(api("UNAUTHORIZED", 401))).toBeNull();
    expect(scanOutcomeOfError(api("SESSION_EXPIRED", 401))).toBeNull();
  });

  it.each([
    api("NETWORK_ERROR", 0),
    api("INTERNAL_ERROR", 500),
    api("SERVER_BUSY", 503),
    api("TOO_MANY_REQUESTS", 429),
    api("MA_LA", 418),
    undefined,
    null,
    "chuỗi",
    new Error("x"),
  ])("TC-1338 lỗi tạm thời / lạ %#: temporary, viền đứt, có Thử lại", (error) => {
    const outcome = scanOutcomeOfError(error)!;
    expect(outcome.kind).toBe("temporary");
    expect(outcome.title).toBe("Chưa kiểm tra được mã");
    expect(outcome.dashed).toBe(true);
    expect(outcome.retry).toBe(true);
  });
});

describe("scanOutcomeOfBooking", () => {
  it("TC-1339 CONFIRMED → valid, xanh dương, phản hồi valid (không tiếng)", () => {
    const outcome = scanOutcomeOfBooking("CONFIRMED");
    expect([outcome.kind, outcome.title, outcome.tone, outcome.feedback]).toEqual([
      "valid",
      "Mã hợp lệ",
      "info",
      "valid",
    ]);
  });

  it("TC-1340 CHECKED_IN / CANCELLED / PENDING → used / cancelled / pending, phản hồi lỗi", () => {
    const used = scanOutcomeOfBooking("CHECKED_IN");
    const cancelled = scanOutcomeOfBooking("CANCELLED");
    const pending = scanOutcomeOfBooking("PENDING");
    expect([used.kind, used.title]).toEqual(["used", "Mã đã dùng"]);
    expect([cancelled.kind, cancelled.title]).toEqual(["cancelled", "Đơn đã huỷ"]);
    expect([pending.kind, pending.title, pending.tone]).toEqual([
      "pending",
      "Đơn chưa xác nhận",
      "warning",
    ]);
    for (const outcome of [used, cancelled, pending]) expect(outcome.feedback).toBe("error");
  });
});

describe("SCAN_OUTCOME_VIEW", () => {
  const kinds = Object.keys(SCAN_OUTCOME_VIEW) as ScanKind[];

  it("TC-1341 đủ tiêu đề, biểu tượng, tông; chỉ invalid là danger; retry chỉ ở temporary", () => {
    expect(kinds).toHaveLength(11);
    for (const kind of kinds) {
      const v = SCAN_OUTCOME_VIEW[kind];
      expect(v.title.length, kind).toBeGreaterThan(0);
      expect(v.Icon, kind).toBeTruthy();
      expect(v.tone, kind).toBeTruthy();
    }
    expect(kinds.filter((k) => SCAN_OUTCOME_VIEW[k].tone === "danger")).toEqual(["invalid"]);
    expect(kinds.filter((k) => SCAN_OUTCOME_VIEW[k].retry)).toEqual(["temporary"]);
  });

  it("phản hồi: success → success; chỉ forbidden không phản hồi", () => {
    expect(SCAN_OUTCOME_VIEW.success.feedback).toBe("success");
    expect(kinds.filter((k) => SCAN_OUTCOME_VIEW[k].feedback === null)).toEqual(["forbidden"]);
  });
});
