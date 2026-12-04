import { matchIntent } from "./match";
import { FALLBACK_TEXT, GREETING_SUFFIX, INTENTS } from "./script";
import type {
  AnswerContext,
  AnswerSource,
  Audience,
  BotReply,
  BotReplyKind,
  Intent,
  IntentId,
  MenuEntry,
} from "./types";

// Nguồn trả lời soạn sẵn (bước 15). Bước 17 / 24 thêm nguồn khác cùng interface AnswerSource.

export const intentById = (id: IntentId): Intent | undefined =>
  INTENTS.find((intent) => intent.id === id);

/** Menu của một vai trò, theo thứ tự INTENTS (mục riêng của vai trò đứng trước). */
export function menuFor(audience: Audience): readonly MenuEntry[] {
  return INTENTS.filter((intent) => intent.audiences.includes(audience)).map((intent) => ({
    intentId: intent.id,
    label: intent.label,
  }));
}

/** "Chào <tên>, …"; tên rỗng / chỉ khoảng trắng → "Chào bạn, …". Tên hiện nguyên chữ (BR-10). */
export function greetingText(userName: string | null): string {
  const name = userName?.trim();
  return `Chào ${name ? name : "bạn"}, ${GREETING_SUFFIX}`;
}

/**
 * Dựng lại nội dung bot từ loại + intentId (lịch sử chỉ lưu hai thứ này, BR-09 / BR-10): sửa nội
 * dung trong script.ts thì tin cũ hiện nội dung mới. intentId không thuộc vai trò hiện tại → "chưa hiểu".
 */
export function describeBot(
  kind: BotReplyKind,
  intentId: IntentId | null,
  ctx: AnswerContext,
): BotReply {
  if (kind === "greeting") {
    return { kind, intentId: null, text: greetingText(ctx.userName), links: [] };
  }
  const intent = intentId ? intentById(intentId) : undefined;
  if (!intent || !intent.audiences.includes(ctx.audience)) {
    return { kind: "fallback", intentId: null, text: FALLBACK_TEXT, links: [] };
  }
  const content = intent.variants?.[ctx.audience] ?? intent;
  return {
    kind: intent.kind ?? "answer",
    intentId: intent.id,
    text: content.answer,
    links: content.links ?? [],
    ...(content.action ? { action: content.action } : {}),
    ...(content.tour ? { tour: content.tour } : {}),
  };
}

export const scriptedSource: AnswerSource = {
  id: "scripted",
  menu: (ctx) => menuFor(ctx.audience),
  greet: (ctx) => describeBot("greeting", null, ctx),
  async reply(question, ctx) {
    const intentId =
      question.type === "menu" ? question.intentId : matchIntent(question.text, ctx.audience);
    return describeBot(intentId ? "answer" : "fallback", intentId, ctx);
  },
};
