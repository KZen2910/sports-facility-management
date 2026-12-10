import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { baoGia } from "./bao-gia";
import { chinhSach } from "./chinh-sach";
import { deXuatDat } from "./de-xuat-dat";
import { deXuatHuy } from "./de-xuat-huy";
import { donCuaToi } from "./don-cua-toi";
import { gioTrong } from "./gio-trong";
import { goiYNut } from "./goi-y-nut";
import { failureOf } from "./shared";
import { ToolError, type ToolContext, type ToolDefinition } from "./tool";
import { timSan } from "./tim-san";
import type { ToolEffects } from "../ai.types";

// Danh sách tool và bộ thực thi (design ai-assistant 2.4, BR-01, BR-02). Bước 25 (MCP) dùng lại.

export const ALL_TOOLS: readonly ToolDefinition[] = [
  timSan,
  gioTrong,
  baoGia,
  chinhSach,
  goiYNut,
  donCuaToi,
  deXuatDat,
  deXuatHuy,
];

// Vãng lai nhận 5 tool công khai; khách đã đăng nhập nhận đủ 8. Hai bộ là hai tiền tố cache riêng.
export const toolsFor = (audience: "guest" | "customer"): readonly ToolDefinition[] =>
  ALL_TOOLS.filter((t) => audience === "customer" || t.audience === "public");

// Chỉ những keyword JSON schema mà strict tool use hỗ trợ: kiểu cơ bản, enum, pattern đơn giản,
// description (+ cấu trúc object / array). Khoảng giá trị, refine, mốc 30 phút chỉ kiểm bằng Zod ở
// máy chủ: gửi keyword lạ (minLength, minimum, format…) thì API trả 400 cho MỌI lượt.
export const STRICT_SCHEMA_KEYWORDS: ReadonlySet<string> = new Set([
  "type",
  "enum",
  "pattern",
  "description",
  "properties",
  "required",
  "additionalProperties",
  "items",
]);

type JsonObject = Record<string, unknown>;

const isObject = (v: unknown): v is JsonObject =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const sanitizeSchema = (node: unknown): unknown => {
  if (!isObject(node)) return node;
  const out: JsonObject = {};
  for (const [key, value] of Object.entries(node)) {
    if (!STRICT_SCHEMA_KEYWORDS.has(key)) continue;
    if (key === "properties" && isObject(value)) {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, sub]) => [name, sanitizeSchema(sub)]),
      );
    } else if (key === "items") {
      out[key] = sanitizeSchema(value);
    } else {
      out[key] = value;
    }
  }
  if (out["type"] === "object") {
    out["additionalProperties"] = false;
    out["required"] = Array.isArray(out["required"]) ? out["required"] : [];
  }
  return out;
};

export const toolJsonSchema = (tool: ToolDefinition): Anthropic.Tool["input_schema"] => {
  const json = z.toJSONSchema(tool.input, { io: "input", unrepresentable: "any" });
  const clean = sanitizeSchema(json);
  return { ...(isObject(clean) ? clean : {}), type: "object" };
};

export const toAnthropicTools = (tools: readonly ToolDefinition[]): Anthropic.Tool[] =>
  tools.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: toolJsonSchema(t),
    strict: true,
  }));

// ----- Chạy một tool_use của mô hình -----
export type ToolRun = {
  name: string;
  // Input THÔ do mô hình đưa ra (chỉ để chấm eval; không bao giờ ghi log)
  input: unknown;
  isError: boolean;
  content: string; // JSON gửi lại cho mô hình
  effects: ToolEffects | undefined;
};

const errorRun = (
  name: string,
  input: unknown,
  code: string,
  message: string,
  effects?: ToolEffects,
  details?: unknown,
): ToolRun => ({
  name,
  input,
  isError: true,
  content: JSON.stringify(details === undefined ? { code, message } : { code, message, details }),
  effects,
});

// Chạy MỘT tool đã chọn (dùng chung chat và MCP): input THÔ được parse lại bằng Zod trong tool.execute,
// lỗi tham số / lỗi nghiệp vụ / lỗi lạ đều đổi thành { code, message } (failureOf), KHÔNG ném ra ngoài.
// Việc kiểm "tool có thuộc bộ của người dùng không" là của nơi gọi (executeTool cho chat, mcp.server).
export const runTool = async (
  tool: ToolDefinition,
  rawInput: unknown,
  ctx: ToolContext,
): Promise<ToolRun> => {
  try {
    const outcome = await tool.execute(rawInput, ctx);
    return {
      name: tool.name,
      input: rawInput,
      isError: false,
      content: JSON.stringify(outcome.data),
      effects: outcome.effects,
    };
  } catch (err) {
    const failure = failureOf(err);
    const effects = err instanceof ToolError ? err.effects : undefined;
    const details = err instanceof ToolError ? err.details : undefined;
    return errorRun(tool.name, rawInput, failure.code, failure.message, effects, details);
  }
};

// Input của mô hình luôn được parse lại bằng Zod trước khi chạy (BR-02); lỗi → is_error, KHÔNG gọi
// service. Tool không thuộc bộ của người dùng, hoặc tool `customer` gọi bởi vãng lai → chặn
// (phòng thủ chiều sâu: vãng lai vốn không nhận bộ tool khách).
export const executeTool = async (
  tools: readonly ToolDefinition[],
  name: string,
  rawInput: unknown,
  ctx: ToolContext,
): Promise<ToolRun> => {
  // Danh tính của tool theo bảng gốc; bản thi hành lấy từ `tools` (eval mock thay bằng bản giả)
  const known = ALL_TOOLS.find((t) => t.name === name);
  if (!known) return errorRun(name, rawInput, "TOOL_KHONG_TON_TAI", "Không có công cụ này");
  if (known.audience === "customer" && ctx.actor.kind !== "customer") {
    return errorRun(name, rawInput, "CAN_DANG_NHAP", "Cần đăng nhập để dùng chức năng này", {
      action: "login",
    });
  }
  const tool = tools.find((t) => t.name === name);
  if (!tool) return errorRun(name, rawInput, "TOOL_KHONG_TON_TAI", "Không có công cụ này");
  return runTool(tool, rawInput, ctx);
};
