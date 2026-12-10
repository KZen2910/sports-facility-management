import { logger } from "../../lib/logger";
import type { Audience } from "./ai.quota";
import type { TokenUsage } from "./model/model-client";

// Mỗi lượt đúng MỘT dòng log siêu dữ liệu (design ai-assistant 3.6, BR-11). KHÔNG có câu hỏi, câu
// trả lời, tham số tool, userId, email, SĐT, khoá API. Chỉ nhận đúng các trường dưới đây.
export type AiTurnLog = {
  audience: Audience;
  tools: string[];
  rounds: number;
  stopReason: string | null;
  usage: TokenUsage;
  costMicroUsd: number;
  errorCode?: string;
  ms: number;
};

export const logAiTurn = (turn: AiTurnLog): void => {
  logger.info(
    {
      event: "ai.turn",
      audience: turn.audience,
      tools: turn.tools,
      rounds: turn.rounds,
      stopReason: turn.stopReason,
      inputTokens: turn.usage.input,
      outputTokens: turn.usage.output,
      cacheReadTokens: turn.usage.cacheRead,
      cacheWriteTokens: turn.usage.cacheWrite,
      costMicroUsd: turn.costMicroUsd,
      ...(turn.errorCode === undefined ? {} : { errorCode: turn.errorCode }),
      ms: turn.ms,
    },
    "ai.turn",
  );
};
