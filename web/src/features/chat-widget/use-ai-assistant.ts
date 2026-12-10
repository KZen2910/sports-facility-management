"use client";

import { useContext, useEffect, useState } from "react";
import { QueryClientContext, type QueryClient } from "@tanstack/react-query";
import { fetchAiStatus } from "./answers/ai-client";
import { createAiSource } from "./answers/ai-source";
import type { AiQuota } from "./answers/ai-types";
import { scriptedSource } from "./answers/scripted-source";
import type { AnswerSource, Audience } from "./answers/types";
import { withFallback } from "./answers/with-fallback";
import type { AiInputInfo } from "./components/chat-input";

// Trợ lý AI của khung chat (ai-assistant design 5): hỏi /api/ai/status mỗi lần mở khung, rồi ghép
// withFallback(ai, scripted). Chỉ khách vãng lai và CUSTOMER dùng AI; Nhân viên / Quản lý, AI tắt,
// hết ngân sách, hoặc status lỗi → widget chạy y như bước 15–17 (không gọi /ask, không hiện gì về AI).

/** Trạng thái đọc lúc có câu hỏi (không lúc render); đổi qua phương thức để khỏi sửa giá trị của useState. */
class Live {
  quota: AiQuota | null = null;
  // Câu hỏi gõ trước khi status về thì đợi status (không đoán)
  status: Promise<boolean> = Promise.resolve(false);
  queryClient: QueryClient | null = null;
  setStatus(status: Promise<boolean>) {
    this.status = status;
  }
  setQuota(quota: AiQuota | null) {
    this.quota = quota;
  }
  setQueryClient(queryClient: QueryClient | null) {
    this.queryClient = queryClient;
  }
}

const AI_AUDIENCES: readonly Audience[] = ["guest", "CUSTOMER"];

export function useAiAssistant(audience: Audience): {
  source: AnswerSource;
  /** undefined = AI không bật (không đổi gì trên ô nhập). */
  input: AiInputInfo | undefined;
} {
  const eligible = AI_AUDIENCES.includes(audience);
  const queryClient = useContext(QueryClientContext);
  const [available, setAvailable] = useState(false);
  const [quota, setQuota] = useState<AiQuota | null>(null);
  // Trạng thái dùng chung cho các hàm gọi lại của nguồn AI (đọc lúc có câu hỏi, không lúc render)
  const [live] = useState(() => new Live());
  useEffect(() => {
    live.setQueryClient(queryClient ?? null);
  }, [live, queryClient]);

  useEffect(() => {
    if (!eligible) {
      live.setStatus(Promise.resolve(false));
      return;
    }
    const controller = new AbortController();
    const status = fetchAiStatus(controller.signal).then(
      (status) => {
        if (controller.signal.aborted) return false;
        // Luôn theo status mới nhất: audience đổi (đăng nhập / đăng xuất) có thể làm AI tắt
        const nextQuota = status.available ? status.quota : null;
        live.setQuota(nextQuota);
        setQuota(nextQuota);
        setAvailable(status.available);
        return status.available;
      },
      () => {
        if (controller.signal.aborted) return false;
        live.setQuota(null);
        setQuota(null);
        setAvailable(false);
        return false;
      },
    );
    live.setStatus(status);
    return () => controller.abort();
  }, [eligible, live]);

  const [source] = useState(() =>
    withFallback(
      createAiSource(scriptedSource, {
        getQuota: () => live.quota,
        onQuota: (next) => {
          // 429 chỉ biết lượt còn 0 và giờ mở lại: giữ `limit` cũ
          const merged = { ...next, limit: next.limit || (live.quota?.limit ?? 0) };
          live.setQuota(merged);
          setQuota(merged);
        },
        // Phiên hết hạn: làm mới trạng thái đăng nhập để menu / tên khớp thực tế
        onSessionExpired: () => {
          void live.queryClient?.invalidateQueries({ queryKey: ["me"] });
        },
      }),
      scriptedSource,
      () => live.status,
    ),
  );

  return {
    source,
    input: eligible && available ? { remaining: quota ? quota.remaining : null } : undefined,
  };
}
