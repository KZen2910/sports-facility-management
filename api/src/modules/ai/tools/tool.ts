import type { z } from "zod";
import type { ProposalStore } from "../ai.proposals";
import type { ToolActor, ToolOutcome } from "../ai.types";

// Định nghĩa một tool (design ai-assistant 2.4). `tools/` KHÔNG import Express để bước 25 (MCP) dùng
// lại với ToolContext khác. Không tool nào có tham số `userId`: danh tính nằm trong `ctx.actor`, lấy từ
// phiên ở máy chủ (BR-05).

export type ToolContext = {
  actor: ToolActor;
  now: Date;
  proposals: ProposalStore;
  // Trạng thái của MỘT lượt hỏi: mỗi câu trả lời tối đa 1 thẻ (AC-05.3)
  turn: { cardIssued: boolean };
};

// Đối tượng dùng tool. Chat (bước 24) chỉ dùng "public" và "customer"; "staff" và "admin" chỉ có trong bộ
// tool của MCP (bước 25, mcp-registry.ts), KHÔNG nằm trong ALL_TOOLS nên chat không bao giờ thấy.
export type ToolAudience = "public" | "customer" | "staff" | "admin";

// "write": tool có ghi dữ liệu (MCP đánh dấu để ứng dụng AI hỏi người dùng duyệt, và cần token Đọc và ghi).
export type ToolEffect = "read" | "write";

// Lỗi nghiệp vụ của tool: trả cho mô hình dưới dạng tool_result `is_error`, KHÔNG làm hỏng request.
export class ToolError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly effects?: ToolOutcome["effects"],
    // Chi tiết theo trường (chỉ MCP dùng, ví dụ tao_viec: [{ field, message }]); chat bỏ qua
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ToolError";
  }
}

export type ToolDefinition = {
  name: string;
  description: string;
  audience: ToolAudience;
  effect: ToolEffect;
  input: z.ZodType;
  // Nhận input THÔ của mô hình: tự parse lại bằng Zod (executeTool bắt lỗi) rồi gọi service
  execute: (raw: unknown, ctx: ToolContext) => Promise<ToolOutcome>;
};

export const defineTool = <S extends z.ZodType>(def: {
  name: string;
  description: string;
  audience: ToolAudience;
  effect: ToolEffect; // bắt buộc khai báo, không mặc định (review bảo mật L4)
  input: S;
  run: (input: z.output<S>, ctx: ToolContext) => Promise<ToolOutcome>;
}): ToolDefinition => ({
  name: def.name,
  description: def.description,
  audience: def.audience,
  effect: def.effect,
  input: def.input,
  execute: (raw, ctx) => {
    const parsed = def.input.safeParse(raw);
    if (!parsed.success) {
      const message = parsed.error.issues
        .map((i) => (i.path.length > 0 ? `${i.path.join(".")}: ${i.message}` : i.message))
        .join("; ");
      return Promise.reject(new ToolError("THAM_SO_SAI", message));
    }
    return def.run(parsed.data, ctx);
  },
});
