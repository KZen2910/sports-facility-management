import { foldVietnamese } from "@/lib/text";
import { INTENTS } from "./script";
import type { Audience, Intent, IntentId } from "./types";

// So khớp câu gõ tự do với từ khoá của từng câu soạn sẵn (BR-08):
// - bỏ dấu, chữ thường, ký tự lạ thành khoảng trắng (foldVietnamese);
// - từ khoá khớp NGUYÊN TỪ (cụm từ): "huy" không khớp "huyen";
// - điểm = số từ khoá KHÁC NHAU khớp; điểm cao nhất thắng, hoà thì intent đứng trước (thứ tự menu);
// - chỉ xét intent của vai trò hiện tại (AC-02.5).

type Compiled = { intent: Intent; keywords: readonly string[] };

/** Gấp dấu từ khoá một lần, bỏ trùng (ví dụ "huỷ" và "hủy" cùng thành "huy"). */
export function compileIntents(intents: readonly Intent[]): readonly Compiled[] {
  return intents.map((intent) => ({
    intent,
    keywords: [...new Set(intent.keywords.map(foldVietnamese).filter(Boolean))],
  }));
}

const DEFAULT_COMPILED = compileIntents(INTENTS);

/** Trả id câu khớp nhất, hoặc null khi không có từ khoá nào khớp. */
export function matchIntent(
  text: string,
  audience: Audience,
  intents?: readonly Intent[],
): IntentId | null {
  const compiled = intents ? compileIntents(intents) : DEFAULT_COMPILED;
  const padded = ` ${foldVietnamese(text)} `;
  if (padded.trim() === "") return null;

  let best: IntentId | null = null;
  let bestScore = 0;
  for (const { intent, keywords } of compiled) {
    if (!intent.audiences.includes(audience)) continue;
    const score = keywords.filter((keyword) => padded.includes(` ${keyword} `)).length;
    if (score > bestScore) {
      best = intent.id;
      bestScore = score;
    }
  }
  return best;
}
