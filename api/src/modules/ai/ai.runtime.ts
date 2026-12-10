import { env } from "../../config/env";
import { logger } from "../../lib/logger";
import { startProposalSweeper, ProposalStore } from "./ai.proposals";
import { AiQuota } from "./ai.quota";
import { type AiService, createAiService } from "./ai.service";
import { createE2eFakeModel } from "./model/e2e-fake";
import { AnthropicModelClient } from "./model/anthropic";
import type { ModelClient } from "./model/model-client";

// Chọn mô hình theo cấu hình (design ai-assistant 3.2, 3.5, AC-06.1):
//  - AI_ENABLED=false → tắt;
//  - AI_ENABLED=true mà thiếu ANTHROPIC_API_KEY → tắt, ghi cảnh báo MỘT lần (chỉ tên biến), KHÔNG dừng app;
//  - AI_FAKE_MODEL (chỉ database _e2e, đã khoá ở envSchema) → mô hình giả cho Playwright;
//  - còn lại → client Anthropic thật (khoá do SDK đọc từ env, không log).
export type AiModelConfig = {
  enabled: boolean;
  apiKey: string | undefined;
  fakeModel: boolean;
};

export const resolveModelClient = (
  config: AiModelConfig,
  warn: (message: string) => void = (m) => logger.warn(m),
): ModelClient | null => {
  if (!config.enabled) return null;
  if (config.fakeModel) return createE2eFakeModel();
  if (config.apiKey === undefined || config.apiKey === "") {
    warn("AI_ENABLED=true nhưng thiếu ANTHROPIC_API_KEY: trợ lý AI tắt");
    return null;
  }
  return new AnthropicModelClient(config.apiKey);
};

export type AiRuntime = { service: AiService; proposals: ProposalStore; quota: AiQuota };

export const createAiRuntime = (client: ModelClient | null, budgetMicroUsd: number): AiRuntime => {
  const proposals = new ProposalStore();
  const quota = new AiQuota();
  return {
    service: createAiService({ client, proposals, quota, budgetMicroUsd }),
    proposals,
    quota,
  };
};

// Bản dùng thật của app: dựng một lần khi nạp module
let runtime: AiRuntime | undefined;
export const defaultAiRuntime = (): AiRuntime => {
  if (runtime) return runtime;
  const client = resolveModelClient({
    enabled: env.AI_ENABLED,
    apiKey: env.ANTHROPIC_API_KEY,
    fakeModel: env.AI_FAKE_MODEL,
  });
  runtime = createAiRuntime(client, env.aiDailyBudgetMicroUsd);
  if (env.NODE_ENV !== "test") startProposalSweeper(runtime.proposals);
  return runtime;
};
