import { prisma } from "../../lib/prisma";
import { toDbDate, vietnamDateString } from "../../utils/time";
import { AI_PRICE_MICRO_USD_PER_MTOK as PRICE } from "./ai.config";
import type { TokenUsage } from "./model/model-client";

// Chi phí và ngân sách ngày (design ai-assistant 3.4, 4). Tiền tính bằng micro-USD SỐ NGUYÊN
// (1 USD = 1.000.000), không dùng Float.

// ceil(Σ token x giá / 1.000.000). BigInt để tổng không mất chính xác dù token rất lớn.
export const costMicroUsd = (usage: TokenUsage): number => {
  const total =
    BigInt(usage.input) * BigInt(PRICE.input) +
    BigInt(usage.output) * BigInt(PRICE.output) +
    BigInt(usage.cacheRead) * BigInt(PRICE.cacheRead) +
    BigInt(usage.cacheWrite) * BigInt(PRICE.cacheWrite);
  return Number((total + 999_999n) / 1_000_000n);
};

// Chi phí đã ghi của HÔM NAY (giờ VN), tổng và riêng phần vãng lai; chưa có dòng → 0. Đọc theo khoá chính.
export type TodayUsage = { total: number; guest: number };
export const todayUsage = async (now: Date): Promise<TodayUsage> => {
  const row = await prisma.aiUsageDay.findUnique({
    where: { day: toDbDate(vietnamDateString(now)) },
    select: { costMicroUsd: true, guestCostMicroUsd: true },
  });
  return { total: row?.costMicroUsd ?? 0, guest: Number(row?.guestCostMicroUsd ?? 0n) };
};

// Cộng dồn nguyên tử: INSERT … ON DUPLICATE KEY UPDATE col = col + VALUES(col). Hai request song song
// không mất cập nhật (khác upsert của Prisma: SELECT rồi INSERT dễ đua). `turns` = số lần gọi mô hình.
// `guest`: lượt của vãng lai, cộng thêm vào guest_cost_micro_usd (phần ngân sách riêng của vãng lai).
export const recordUsage = async (
  now: Date,
  usage: TokenUsage,
  turns: number,
  guest = false,
): Promise<number> => {
  const day = vietnamDateString(now);
  const cost = costMicroUsd(usage);
  const guestCost = guest ? cost : 0;
  await prisma.$executeRaw`
    INSERT INTO ai_usage_days
      (day, turns, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
       cost_micro_usd, guest_cost_micro_usd, updated_at)
    VALUES
      (${day}, ${turns}, ${usage.input}, ${usage.output}, ${usage.cacheRead}, ${usage.cacheWrite},
       ${cost}, ${guestCost}, NOW(3))
    ON DUPLICATE KEY UPDATE
      turns = turns + VALUES(turns),
      input_tokens = input_tokens + VALUES(input_tokens),
      output_tokens = output_tokens + VALUES(output_tokens),
      cache_read_tokens = cache_read_tokens + VALUES(cache_read_tokens),
      cache_write_tokens = cache_write_tokens + VALUES(cache_write_tokens),
      cost_micro_usd = cost_micro_usd + VALUES(cost_micro_usd),
      guest_cost_micro_usd = guest_cost_micro_usd + VALUES(guest_cost_micro_usd),
      updated_at = NOW(3)`;
  return cost;
};
