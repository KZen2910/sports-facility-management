import { z } from "zod";
import { toNfc } from "../../lib/zodText";
import { AI_MAX_ASSISTANT_TEXT, AI_MAX_MESSAGES, AI_MAX_QUESTION } from "./ai.config";

// Dữ liệu gửi lên của /api/ai/* (design ai-assistant 2.3, 2.7). Body KHÔNG có userId, vai trò hay ngày
// giờ: mọi thứ đó máy chủ tự lấy (BR-05). strictObject: trường lạ → 400.

const BAD_TEXT = "Tin nhắn không hợp lệ";

const userText = z
  .string({ error: BAD_TEXT })
  .transform(toNfc) // NFC + trim TRƯỚC khi đếm độ dài (chữ Việt dạng tổ hợp)
  .pipe(
    z
      .string()
      .min(1, "Câu hỏi không được để trống")
      .max(AI_MAX_QUESTION, `Câu hỏi tối đa ${AI_MAX_QUESTION} ký tự`),
  );

// Tin assistant do client gửi lên là DỮ LIỆU KHÔNG TIN CẬY (design mục 5): chỉ kiểm độ dài.
const assistantText = z
  .string({ error: BAD_TEXT })
  .transform(toNfc)
  .pipe(
    z
      .string()
      .min(1, BAD_TEXT)
      .max(AI_MAX_ASSISTANT_TEXT, `Tin trả lời tối đa ${AI_MAX_ASSISTANT_TEXT} ký tự`),
  );

const messageSchema = z.discriminatedUnion("role", [
  z.strictObject({ role: z.literal("user"), text: userText }),
  z.strictObject({ role: z.literal("assistant"), text: assistantText }),
]);

export const askSchema = z
  .strictObject({
    messages: z
      .array(messageSchema, { error: "Danh sách tin nhắn không hợp lệ" })
      .min(1, "Cần ít nhất một tin nhắn")
      .max(AI_MAX_MESSAGES, `Tối đa ${AI_MAX_MESSAGES} tin nhắn`),
  })
  .refine((v) => v.messages[v.messages.length - 1]?.role === "user", {
    path: ["messages"],
    message: "Tin cuối cùng phải là của người dùng",
  });

export type AskInput = z.infer<typeof askSchema>;
export type ChatMessage = AskInput["messages"][number];

export const proposalIdParam = z.strictObject({ id: z.uuid("Mã đề xuất không hợp lệ") });
// Express 5 để req.body = undefined khi không có body → coi như {}; trường lạ → 400
export const emptyBody = z.preprocess((v) => v ?? {}, z.strictObject({}));
