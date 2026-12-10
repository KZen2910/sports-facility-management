import type Anthropic from "@anthropic-ai/sdk";
import { addDaysToDateString, vietnamDateString } from "../../../utils/time";
import { buildMessage, textBlock, thinkingBlock, toolUseBlock } from "./fake";
import type { ModelClient, ModelRequest } from "./model-client";

// Mô hình giả CỐ ĐỊNH cho Playwright (AI_FAKE_MODEL=1, chỉ database _e2e, TQ-7). Không bao giờ gọi
// mạng. Điều khiển bằng cụm từ trong tin user cuối (không giữ trạng thái):
//   "tim san"                       → tim_san(ngày mai)
//   "don cua toi"                   → don_cua_toi
//   "dat <courtId> <yyyy-MM-dd> <HH:mm> <HH:mm>"  → de_xuat_dat
//   "huy <bookingId>"               → de_xuat_huy
//   "nhan vien"                     → goi_y_nut(gap_nhan_vien)
// Có tool_result ở cuối thì trả một câu kết luận cố định; còn lại trả câu từ chối ngoài phạm vi.

const lastUserText = (messages: Anthropic.MessageParam[]): string | undefined => {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user") return undefined;
  if (typeof last.content === "string") return last.content;
  return undefined;
};

const hasToolResult = (messages: Anthropic.MessageParam[]): boolean => {
  const last = messages[messages.length - 1];
  return (
    last?.role === "user" &&
    Array.isArray(last.content) &&
    last.content.some((b) => b.type === "tool_result")
  );
};

const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").toLowerCase();

const toolStep = (name: string, input: unknown) =>
  buildMessage({
    content: [thinkingBlock(), toolUseBlock(name, input)],
    stopReason: "tool_use",
  });

const answer = (text: string) =>
  buildMessage({ content: [thinkingBlock(), textBlock(text)], stopReason: "end_turn" });

export const createE2eFakeModel = (): ModelClient => ({
  create: (params: ModelRequest) => {
    const messages = params.messages;
    if (hasToolResult(messages)) {
      return Promise.resolve(
        answer("Mình đã tra cứu xong. Nếu có thẻ xác nhận bên dưới, bạn bấm Xác nhận để hoàn tất."),
      );
    }
    const text = fold(lastUserText(messages) ?? "");
    const book = /dat (\d+) (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) (\d{2}:\d{2})/.exec(text);
    if (book) {
      return Promise.resolve(
        toolStep("de_xuat_dat", {
          court_id: Number(book[1]),
          ngay: book[2],
          gio_bat_dau: book[3],
          gio_ket_thuc: book[4],
        }),
      );
    }
    const cancel = /huy (\d+)/.exec(text);
    if (cancel) return Promise.resolve(toolStep("de_xuat_huy", { booking_id: Number(cancel[1]) }));
    if (text.includes("don cua toi")) return Promise.resolve(toolStep("don_cua_toi", {}));
    if (text.includes("nhan vien")) {
      return Promise.resolve(toolStep("goi_y_nut", { loai: "gap_nhan_vien" }));
    }
    if (text.includes("tim san")) {
      const tomorrow = addDaysToDateString(vietnamDateString(new Date()), 1);
      return Promise.resolve(toolStep("tim_san", { ngay: tomorrow }));
    }
    return Promise.resolve(answer("Mình chỉ hỗ trợ về đặt sân thể thao thôi nhé."));
  },
});
