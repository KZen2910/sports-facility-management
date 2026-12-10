import { describe, expect, it } from "vitest";
import { ApiError, NETWORK_ERROR } from "@/lib/api";
import { apiCard } from "../chat-test-utils";
import { CARD_FALLBACK_MESSAGE, cardOutcome, closedMessage } from "./card-errors";
import { isExpiredAt, isLivePending, settleExpiry, toCardView } from "./card-state";
import { parseCard } from "./ai-client";

const err = (status: number, code: string, details?: unknown) =>
  new ApiError(status, code, "Thông điệp kỹ thuật", details);

describe("cardOutcome (TC-123)", () => {
  it.each([
    ["BOOKING_CONFLICT", "Khung giờ này đã có người đặt, vui lòng chọn giờ khác"],
    ["ALREADY_BOOKED", "Bạn đã đặt khung giờ này rồi"],
    ["BOOKING_LIMIT_REACHED", "Bạn đã có 10 đơn sắp tới, hãy huỷ bớt hoặc chờ sau khi chơi"],
    ["CANCEL_DEADLINE_PASSED", "Đã quá thời hạn huỷ (24 giờ trước giờ chơi)"],
    ["BOOKING_ALREADY_CANCELLED", "Đơn này đã được huỷ trước đó"],
    ["BOOKING_NOT_CANCELLABLE", "Đơn này không thể huỷ"],
    ["NOT_FOUND", "Không tìm thấy đơn"],
    ["COURT_NOT_FOUND", "Không tìm thấy sân con"],
    ["PAST_TIME", "Không thể đặt khung giờ đã qua"],
    ["OUT_OF_BOOKING_WINDOW", "Chỉ đặt được từ hôm nay đến 13 ngày tới"],
    ["OUTSIDE_OPENING_HOURS", "Khung giờ này nằm ngoài giờ mở cửa của sân"],
    ["COURT_UNAVAILABLE", "Sân này đang tạm ngừng nhận đặt, vui lòng chọn sân khác"],
    ["NO_PRICE_RULE", "Sân chưa có giá cho khung giờ này"],
    ["INVALID_DURATION", "Mỗi lần đặt từ 1 đến 4 giờ"],
  ])("%s → thẻ khoá với câu tiếng Việt", (code, message) => {
    const outcome = cardOutcome(err(409, code));
    expect(outcome).toEqual({ kind: "closed", code });
    expect(closedMessage(code)).toBe(message);
  });

  it("410 PROPOSAL_EXPIRED → hết hạn; 409 PROPOSAL_BUSY → không hiện gì", () => {
    expect(cardOutcome(err(410, "PROPOSAL_EXPIRED"))).toEqual({ kind: "expired" });
    expect(cardOutcome(err(409, "PROPOSAL_BUSY"))).toEqual({ kind: "busy" });
  });

  it("PRICE_CHANGED: thẻ mới + câu giá mới, thẻ vẫn PENDING", () => {
    const card = apiCard({ totalPrice: "150000" });
    const outcome = cardOutcome(err(409, "PRICE_CHANGED", { totalPrice: "150000", card }));
    expect(outcome.kind).toBe("repriced");
    if (outcome.kind === "repriced") {
      expect(outcome.message).toMatch(/^Giá đã thay đổi thành 150\.000\s₫, vui lòng xác nhận lại$/);
      expect(outcome.card.status).toBe("PENDING");
    }
  });

  it("PRICE_CHANGED thiếu thẻ mới → khoá thẻ (không cho bấm với giá không thấy)", () => {
    expect(cardOutcome(err(409, "PRICE_CHANGED", { totalPrice: "1" }))).toEqual({
      kind: "closed",
      code: "PRICE_CHANGED",
    });
  });

  it.each([
    [err(429, "TOO_MANY_REQUESTS"), "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút"],
    [err(503, "SERVER_BUSY"), "Hệ thống đang bận, vui lòng thử lại"],
    [err(0, NETWORK_ERROR), "Không kết nối được tới máy chủ, vui lòng kiểm tra mạng và thử lại"],
    [err(500, "INTERNAL_ERROR"), "Máy chủ đang gặp sự cố, vui lòng thử lại sau"],
    [new Error("boom"), CARD_FALLBACK_MESSAGE],
  ])("lỗi tạm thời → giữ thẻ, câu tiếng Việt, không mã HTTP (%#)", (error, message) => {
    expect(cardOutcome(error)).toEqual({ kind: "retry", message });
  });
});

describe("card-state", () => {
  const card = () => toCardView(parseCard(apiCard({ expiresAt: "2026-12-10T08:10:00.000Z" }))!);
  const at = (iso: string) => Date.parse(iso);

  it("hết hạn khi now >= expiresAt (biên +10:00 thuộc hết hạn)", () => {
    expect(isExpiredAt(card(), at("2026-12-10T08:09:59.999Z"))).toBe(false);
    expect(isExpiredAt(card(), at("2026-12-10T08:10:00.000Z"))).toBe(true);
    expect(settleExpiry(card(), at("2026-12-10T08:10:00.000Z")).status).toBe("EXPIRED");
    expect(settleExpiry(card(), at("2026-12-10T08:09:00.000Z")).status).toBe("PENDING");
  });

  it("chỉ PENDING còn hạn mới tính là 'đang bấm được'", () => {
    expect(isLivePending(card(), at("2026-12-10T08:00:00.000Z"))).toBe(true);
    expect(isLivePending({ ...card(), status: "DONE" }, at("2026-12-10T08:00:00.000Z"))).toBe(
      false,
    );
    expect(isLivePending(card(), at("2026-12-10T09:00:00.000Z"))).toBe(false);
  });
});
