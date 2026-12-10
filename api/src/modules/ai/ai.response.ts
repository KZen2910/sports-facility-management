import { AI_MAX_LINKS, AI_MAX_REPLY } from "./ai.config";
import type { AiAction, AiLink, ProposalCard } from "./ai.types";
import type { ToolRun } from "./tools/registry";

// Dựng câu trả lời gửi cho web (design ai-assistant 2.3, 2.6). Liên kết, thẻ và nút do MÁY CHỦ dựng
// từ kết quả tool; chữ của mô hình không bao giờ thành liên kết.

export type AiReply = {
  kind: "ai" | "refusal";
  text: string;
  links: AiLink[];
  action: AiAction | null;
  card: ProposalCard | null;
};

// Cắt tối đa `max` ký tự ở ranh giới câu gần nhất (. ! ? …), không có thì ở dấu cách, không có nữa
// thì cắt cứng. Không tách giữa cặp thay thế UTF-16.
export const truncateText = (text: string, max: number = AI_MAX_REPLY): string => {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  let cut = clean.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  const sentenceEnd = Math.max(
    cut.lastIndexOf(". "),
    cut.lastIndexOf("! "),
    cut.lastIndexOf("? "),
    cut.lastIndexOf("…"),
    cut.lastIndexOf("\n"),
  );
  if (sentenceEnd > 0) return cut.slice(0, sentenceEnd + 1).trim();
  const space = cut.lastIndexOf(" ");
  return (space > 0 ? cut.slice(0, space) : cut).trim();
};

// Thứ tự ưu tiên (design 2.6): 2 định kỳ → 3 cụm sân → 4 Đơn của tôi → 5 trang chính sách
const priorityOf = (link: AiLink): number => {
  if (link.type === "booking") return 2;
  if (link.type === "venue") return 3;
  return link.href === "/account/bookings" ? 4 : 5;
};

export const buildReply = (outcome: {
  kind: "ai" | "refusal";
  text: string;
  runs: readonly ToolRun[];
}): AiReply => {
  const ok = outcome.runs.filter((r) => !r.isError);
  // Mỗi câu trả lời tối đa 1 thẻ (đề xuất đầu tiên); có thẻ thì không thêm liên kết (1)
  const card =
    ok.map((r) => r.effects?.card).find((c): c is ProposalCard => c !== undefined) ?? null;
  // Nút lấy từ MỌI lần chạy (kể cả lỗi CAN_DANG_NHAP), lần đầu tiên có
  const action =
    outcome.runs.map((r) => r.effects?.action).find((a): a is AiAction => a !== undefined) ?? null;

  let links: AiLink[] = [];
  if (card === null) {
    const all = ok.flatMap((r) => r.effects?.links ?? []);
    const seen = new Set<string>();
    links = all
      .map((link, index) => ({ link, index }))
      .sort((a, b) => priorityOf(a.link) - priorityOf(b.link) || a.index - b.index)
      .map((x) => x.link)
      .filter((link) => {
        const key = JSON.stringify(link);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, AI_MAX_LINKS);
  }

  return {
    kind: outcome.kind,
    text: outcome.kind === "refusal" ? "" : truncateText(outcome.text),
    links,
    action,
    card,
  };
};
