import type { Role } from "@/lib/roles";
import type { TourId } from "@/features/guided-tours/config";
import type { AllowedHref } from "../links";
import type { AiMessage, RecentMessage } from "./ai-types";

/** Người đang hỏi: khách chưa đăng nhập hoặc một vai trò (BR-05). Chỉ quyết định menu, không phải bảo mật. */
export type Audience = "guest" | Role;
export type ChatLink = { label: string; href: AllowedHref };
/** Liên kết đã dựng xong để hiển thị: của câu soạn sẵn (AllowedHref) hoặc của AI (đã kiểm ở links.ts). */
export type BotLink = { label: string; href: string };
/** Tối đa 2 nút liên kết mỗi câu trả lời (BR-07), ép ở compile time. */
export type ChatLinks = readonly [ChatLink] | readonly [ChatLink, ChatLink];

export const INTENT_IDS = [
  "staff-scan",
  "staff-tasks",
  "admin-pricing",
  "admin-kanban",
  "how-to-book",
  "recurring",
  "cancel-policy",
  "check-in-qr",
  "hours-price",
  "contact",
  "tours",
  "talk-to-staff",
] as const;
export type IntentId = (typeof INTENT_IDS)[number];

export const isIntentId = (value: unknown): value is IntentId =>
  typeof value === "string" && (INTENT_IDS as readonly string[]).includes(value);

/**
 * Hành động kèm câu trả lời (design live-chat 4.1): "handoff" = nút chuyển sang nhân viên; "login" = nút
 * Đăng nhập; "tours" = mở danh sách hướng dẫn trong khung chat (guided-tours AC-01.3).
 */
export type BotAction = "handoff" | "login" | "tours";

export type IntentContent = {
  /** Nhiều đoạn cách nhau bằng xuống dòng; hiển thị dạng chữ. */
  answer: string;
  links?: ChatLinks;
  action?: BotAction;
  /** Bài hướng dẫn liên quan: nút "Xem hướng dẫn từng bước" (là hành động, không tính vào 2 nút liên kết, QT-4). */
  tour?: TourId;
};

export type Intent = IntentContent & {
  id: IntentId;
  /** Chữ trên nút menu. */
  label: string;
  audiences: readonly Audience[];
  /** Viết có dấu cho dễ đọc; bỏ dấu lúc nạp (match.ts). */
  keywords: readonly string[];
  /** sorry: "Gặp nhân viên" (linh vật xin lỗi). */
  mood: "happy" | "sorry";
  /** "soon": tính năng chưa có (BotReply.kind = soon, linh vật xin lỗi). Mặc định "answer". */
  kind?: "answer" | "soon";
  /** Câu trả lời riêng cho một vai trò. */
  variants?: Partial<Record<Audience, IntentContent>>;
};

/** "ai": câu trả lời của trợ lý AI (nội dung nằm trong `BotReply.ai`, lưu cả vào lịch sử). */
export const BOT_REPLY_KINDS = ["greeting", "answer", "fallback", "soon", "ai"] as const;
export type BotReplyKind = (typeof BOT_REPLY_KINDS)[number];
export const isBotReplyKind = (value: unknown): value is BotReplyKind =>
  typeof value === "string" && (BOT_REPLY_KINDS as readonly string[]).includes(value);

export type BotReply = {
  kind: BotReplyKind;
  intentId: IntentId | null;
  text: string;
  links: readonly BotLink[];
  action?: BotAction;
  tour?: TourId;
  /** Chỉ có khi kind = "ai". */
  ai?: AiMessage;
};

export type AnswerContext = {
  audience: Audience;
  userName: string | null;
  /** Tối đa 10 tin gần nhất (tin cuối là câu đang hỏi), tin bot đã cắt ≤ 1000 ký tự: chỉ nguồn AI dùng. */
  recent?: readonly RecentMessage[];
};
export type Question = { type: "menu"; intentId: IntentId } | { type: "text"; text: string };
export type MenuEntry = { intentId: IntentId; label: string };

/** Nguồn trả lời thay được (BR-15a): soạn sẵn bây giờ, chat nhân viên / AI về sau. */
export interface AnswerSource {
  readonly id: "scripted" | (string & {});
  menu(ctx: AnswerContext): readonly MenuEntry[];
  greet(ctx: AnswerContext): BotReply;
  reply(question: Question, ctx: AnswerContext, signal: AbortSignal): Promise<BotReply>;
}
