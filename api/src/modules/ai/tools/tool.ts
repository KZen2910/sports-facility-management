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

export type ToolAudience = "public" | "customer";

// Lỗi nghiệp vụ của tool: trả cho mô hình dưới dạng tool_result `is_error`, KHÔNG làm hỏng request.
export class ToolError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly effects?: ToolOutcome["effects"],
  ) {
    super(message);
    this.name = "ToolError";
  }
}

export type ToolDefinition = {
  name: string;
  description: string;
  audience: ToolAudience;
  input: z.ZodType;
  // Nhận input THÔ của mô hình: tự parse lại bằng Zod (executeTool bắt lỗi) rồi gọi service
  execute: (raw: unknown, ctx: ToolContext) => Promise<ToolOutcome>;
};

export const defineTool = <S extends z.ZodType>(def: {
  name: string;
  description: string;
  audience: ToolAudience;
  input: S;
  run: (input: z.output<S>, ctx: ToolContext) => Promise<ToolOutcome>;
}): ToolDefinition => ({
  name: def.name,
  description: def.description,
  audience: def.audience,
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
