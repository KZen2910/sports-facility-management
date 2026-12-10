import { addDaysToDateString, vietnamDateString, vietnamDayStartUtc } from "../../utils/time";
import { AI_DAILY_TURNS_CUSTOMER, AI_DAILY_TURNS_GUEST } from "./ai.config";

// Lượt hỏi AI theo ngày giờ VN (design ai-assistant 3.4, BR-09). Lưu trong bộ nhớ (một instance, như
// rate limit và hub SSE, ADR-0017); khởi động lại là đếm lại, ngân sách ở DB vẫn chặn. Khoá thật do
// người gọi dựng: `user:<id>[:<ip>]` (khách), IP (vãng lai, chung IP chia chung 10 lượt) [Q2].
// Chỉ tính khi câu trả lời là 200 (kể cả `refusal`); lỗi 503 / 400 / 429 không trừ. Người gọi GIỮ
// lượt ngay sau khi kiểm (consume, đồng bộ, không có await xen giữa) rồi TRẢ lại (release) nếu lỗi,
// để nhiều request song song không cùng lọt qua khi chỉ còn 1 lượt.

export type Audience = "guest" | "customer";

export const dailyLimitOf = (audience: Audience): number =>
  audience === "customer" ? AI_DAILY_TURNS_CUSTOMER : AI_DAILY_TURNS_GUEST;

// 00:00 giờ VN của ngày kế tiếp, tính theo UTC (khi lượt mở lại)
export const resetAtOf = (now: Date): Date =>
  vietnamDayStartUtc(addDaysToDateString(vietnamDateString(now), 1));

export type QuotaView = { limit: number; remaining: number; resetAt: string };

export class AiQuota {
  private day = "";
  private counts = new Map<string, number>();

  // Sang ngày VN mới thì bỏ sạch bộ đếm cũ (không rò bộ nhớ)
  private roll(now: Date): void {
    const today = vietnamDateString(now);
    if (today !== this.day) {
      this.day = today;
      this.counts = new Map();
    }
  }

  used(key: string, now: Date): number {
    this.roll(now);
    return this.counts.get(key) ?? 0;
  }

  remaining(key: string, audience: Audience, now: Date): number {
    return Math.max(0, dailyLimitOf(audience) - this.used(key, now));
  }

  consume(key: string, now: Date): void {
    this.roll(now);
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
  }

  // Trả lại lượt đã giữ. Bỏ qua nếu đã sang ngày VN khác (bộ đếm cũ đã bị xoá khi roll).
  release(key: string, reservedAt: Date): void {
    if (vietnamDateString(reservedAt) !== this.day) return;
    const used = this.counts.get(key) ?? 0;
    if (used <= 1) this.counts.delete(key);
    else this.counts.set(key, used - 1);
  }

  view(key: string, audience: Audience, now: Date): QuotaView {
    return {
      limit: dailyLimitOf(audience),
      remaining: this.remaining(key, audience, now),
      resetAt: resetAtOf(now).toISOString(),
    };
  }
}
