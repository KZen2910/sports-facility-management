import { TOO_MANY_REQUESTS, isApiError } from "@/lib/api";
import type { AiAction } from "./ai-types";

// Câu tiếng Việt cho trợ lý AI theo error.code của /ask (design ai-assistant 2.3, requirements US-06).
// Không câu nào chứa mã HTTP hay tên mã. Mọi câu đều dẫn về menu soạn sẵn (luôn hiện dưới tin bot).

export const AI_UNAVAILABLE_TEXT = "Trợ lý AI đang tạm nghỉ, bạn chọn câu hỏi bên dưới nhé";
export const AI_QUOTA_TEXT =
  "Bạn đã dùng hết lượt hỏi Rái Cá AI hôm nay. Bạn vẫn có thể chọn câu hỏi bên dưới";
export const AI_RATE_TEXT = "Bạn hỏi nhanh quá, đợi một chút rồi hỏi tiếp nhé";
export const AI_SESSION_TEXT = "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại";
/** Thay cho câu từ chối của mô hình (`kind: "refusal"`, AC-02.2). */
export const AI_REFUSAL_TEXT =
  "Rái Cá không trả lời được câu này. Bạn chọn một câu hỏi bên dưới hoặc gặp nhân viên nhé";

/** Câu hiển thị khi một câu hỏi tới AI không thành. `scripted` = cho nguồn soạn sẵn trả lời thay. */
export type AskFailure =
  | { kind: "notice"; text: string; action: AiAction | null; resetAt?: string }
  | { kind: "scripted" };

export function askFailure(error: unknown): AskFailure {
  const notice = (text: string, action: AiAction | null = null, resetAt?: string): AskFailure => ({
    kind: "notice",
    text,
    action,
    ...(resetAt ? { resetAt } : {}),
  });
  if (!isApiError(error)) return notice(AI_UNAVAILABLE_TEXT);
  switch (error.code) {
    case "BAD_REQUEST":
      return { kind: "scripted" };
    case TOO_MANY_REQUESTS:
      return notice(AI_RATE_TEXT);
    case "AI_QUOTA_EXCEEDED": {
      const d = error.details;
      const resetAt =
        typeof d === "object" && d !== null && "resetAt" in d && typeof d.resetAt === "string"
          ? d.resetAt
          : undefined;
      return notice(AI_QUOTA_TEXT, null, resetAt);
    }
    case "SESSION_EXPIRED":
    case "UNAUTHORIZED":
      return notice(AI_SESSION_TEXT, "login");
    default:
      // AI_UNAVAILABLE (OFF / BUDGET / UPSTREAM), mạng, quá 20 giây, phản hồi hỏng, 5xx, 403
      return notice(AI_UNAVAILABLE_TEXT);
  }
}
