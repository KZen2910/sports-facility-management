import { z } from "zod";

// Cài đặt phản hồi quét mã theo THIẾT BỊ (ui-polish-2 4.4, ADR-0034): lưu localStorage, không lên máy
// chủ. Hàm thuần, dùng được cả ở test và server snapshot.

export const FEEDBACK_STORAGE_KEY = "sfc-scan-feedback";

export type FeedbackSettings = { sound: boolean; vibrate: boolean };

/** Mặc định: rung bật (không làm ồn chỗ đông người), tiếng tắt. */
export const DEFAULT_FEEDBACK: FeedbackSettings = { sound: false, vibrate: true };

const stored = z.object({ sound: z.boolean().optional(), vibrate: z.boolean().optional() });

/** Chuỗi lưu → cài đặt. Null / JSON hỏng / kiểu sai → mặc định; thiếu trường → lấy mặc định của trường đó. */
export function parseFeedback(raw: string | null | undefined): FeedbackSettings {
  if (!raw) return DEFAULT_FEEDBACK;
  try {
    const parsed = stored.safeParse(JSON.parse(raw));
    return parsed.success
      ? { ...DEFAULT_FEEDBACK, ...stripUndefined(parsed.data) }
      : DEFAULT_FEEDBACK;
  } catch {
    return DEFAULT_FEEDBACK;
  }
}

function stripUndefined(value: Partial<FeedbackSettings>): Partial<FeedbackSettings> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
}
