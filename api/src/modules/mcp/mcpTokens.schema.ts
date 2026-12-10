import { z } from "zod";
import { positiveIntId } from "../../lib/commonSchemas";
import { collapseText } from "../../lib/zodText";
import { MCP_DEFAULT_EXPIRES_DAYS, MCP_NAME_MAX } from "./mcp.config";

// Dữ liệu gửi lên của /api/me/mcp-tokens (design mcp-server 3.3). BODY dùng z.strictObject: trường lạ
// (userId, tokenHash, expiresAt…) → 400, không bao giờ đi vào Prisma. KHÔNG ép kiểu: "30" và null → 400.

export const MCP_TOKEN_MESSAGES = {
  name: "Tên token từ 1 đến 50 ký tự",
  scope: "Loại token không hợp lệ",
  expires: "Hạn chỉ chọn 30 hoặc 90 ngày",
  unknownField: "Dữ liệu có trường không được phép",
  bodyInvalid: "Dữ liệu gửi lên phải là JSON",
} as const;

const M = MCP_TOKEN_MESSAGES;

// Tên: cắt khoảng trắng hai đầu và gộp khoảng trắng liên tiếp; 1–50 ký tự (đếm theo .length)
const nameSchema = z.string({ error: M.name }).transform((raw, ctx) => {
  const text = collapseText(raw.normalize("NFC"));
  if (text.length < 1 || text.length > MCP_NAME_MAX) {
    ctx.addIssue({ code: "custom", message: M.name });
    return z.NEVER;
  }
  return text;
});

export const createMcpTokenSchema = z.strictObject(
  {
    name: nameSchema,
    scope: z.enum(["READ", "READ_WRITE"], { error: M.scope }).default("READ"),
    // Số thật 30 hoặc 90: chuỗi "30", null, số khác → 400
    expiresInDays: z
      .union([z.literal(30), z.literal(90)], { error: M.expires })
      .default(MCP_DEFAULT_EXPIRES_DAYS),
  },
  { error: (issue) => (issue.code === "unrecognized_keys" ? M.unknownField : M.bodyInvalid) },
);

export const mcpTokenIdParamSchema = z.object({ id: positiveIntId });

export type CreateMcpTokenBody = z.infer<typeof createMcpTokenSchema>;
