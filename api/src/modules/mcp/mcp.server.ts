// Lớp `Server` cấp thấp của SDK được đánh dấu @deprecated ("chỉ dùng cho trường hợp nâng cao"). Chủ ý
// dùng ở ĐÂY và CHỈ ở đây (design mcp-server 2, TQ-5): McpServer.registerTool tự parse input bằng Zod
// (tool của dự án đã tự parse + transform trong execute, parse hai lần thì lệch) và trả lỗi giao thức
// chung cho tool không đăng ký (dự án cần MCP_TOKEN_READONLY / FORBIDDEN riêng bằng isError).
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  type CallToolResult,
  type Tool,
} from "@modelcontextprotocol/sdk/types.js";
import { McpTokenScope } from "../../generated/prisma/enums";
import { ProposalStore } from "../ai/ai.proposals";
import { runTool, toolJsonSchema } from "../ai/tools/registry";
import {
  actorFor,
  findMcpTool,
  toolAllowedForRole,
  toolsForPrincipal,
} from "../ai/tools/mcp-registry";
import type { ToolDefinition } from "../ai/tools/tool";
import { consumeTasksWrite } from "../tasks/tasks.rateLimit";
import { MCP_INSTRUCTIONS, MCP_MESSAGES, MCP_SERVER_NAME, MCP_SERVER_VERSION } from "./mcp.config";
import { absoluteLinks } from "./mcp.links";
import { logMcpCall } from "./mcp.log";
import type { McpPrincipal } from "./mcp.types";

// Máy chủ MCP của MỘT request (stateless: mỗi POST tạo một Server + một transport, đóng khi response đóng).
// tools/list lọc theo vai trò (đọc từ DB ở mcpAuth) và loại token; tools/call kiểm: tool có trong bộ MCP →
// đúng vai trò → đúng loại token → bộ đếm ghi Kanban → runTool (design mcp-server 3.7).

const TITLES: Readonly<Record<string, string>> = {
  tim_san: "Tìm sân",
  gio_trong: "Giờ trống",
  bao_gia: "Báo giá",
  chinh_sach: "Chính sách",
  don_cua_toi: "Đơn của tôi",
  lich_san_hom_nay: "Lịch sân hôm nay",
  viec_cua_toi: "Việc của tôi",
  cap_nhat_viec: "Cập nhật việc",
  lich_tong: "Lịch tổng",
  bao_cao_ngay: "Báo cáo ngày",
  danh_sach_viec: "Danh sách việc",
  danh_sach_nhan_vien: "Danh sách nhân viên",
  tao_viec: "Tạo việc",
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

// JSON schema gửi ứng dụng AI: CÙNG hàm với chat (toolJsonSchema) rồi đổi sang kiểu `inputSchema` của MCP
const inputSchemaOf = (tool: ToolDefinition): Tool["inputSchema"] => {
  const json: Record<string, unknown> = { ...toolJsonSchema(tool) };
  const properties = isRecord(json["properties"]) ? json["properties"] : {};
  const required = Array.isArray(json["required"])
    ? json["required"].filter((r): r is string => typeof r === "string")
    : [];
  const rest = Object.fromEntries(
    Object.entries(json).filter(([k]) => !["type", "properties", "required"].includes(k)),
  );
  return {
    ...rest,
    type: "object",
    properties: Object.fromEntries(
      Object.entries(properties).filter((e): e is [string, object] => isRecord(e[1])),
    ),
    required,
  };
};

// Annotation chỉ là GỢI Ý để ứng dụng AI hỏi người dùng duyệt (spec: client coi là không tin cậy, ADR-0024)
const annotationsOf = (tool: ToolDefinition): NonNullable<Tool["annotations"]> =>
  tool.effect === "read"
    ? { readOnlyHint: true, openWorldHint: false }
    : { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

export const describeTool = (tool: ToolDefinition): Tool => ({
  name: tool.name,
  title: TITLES[tool.name] ?? tool.name,
  description: tool.description,
  inputSchema: inputSchemaOf(tool),
  annotations: annotationsOf(tool),
});

const textResult = (payload: unknown, isError: boolean): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(payload) }],
  ...(isError ? { isError: true } : {}),
});

const errorResult = (code: string, message: string): CallToolResult =>
  textResult({ code, message }, true);

export const createMcpServer = (principal: McpPrincipal): Server => {
  const server = new Server(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: { listChanged: false } }, instructions: MCP_INSTRUCTIONS },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: toolsForPrincipal(principal.role, principal.scope).map(describeTool),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request): Promise<CallToolResult> => {
    const started = Date.now();
    const name = request.params.name;
    const tool = findMcpTool(name);
    const log = (toolName: string, outcome: string) =>
      logMcpCall({
        tokenId: principal.tokenId,
        userId: principal.userId,
        role: principal.role,
        tool: toolName,
        outcome,
        ms: Date.now() - started,
      });

    // 1 – tên không có trong bộ MCP nào: lỗi giao thức -32602 (spec). Không ghi tên do client gửi vào log.
    if (!tool) {
      log("unknown", "TOOL_KHONG_TON_TAI");
      throw new McpError(ErrorCode.InvalidParams, MCP_MESSAGES.unknownTool);
    }
    // 2 – có trong bộ MCP nhưng không thuộc vai trò hiện tại (vai trò đọc từ DB mỗi request)
    if (!toolAllowedForRole(tool, principal.role)) {
      log(tool.name, "FORBIDDEN");
      return errorResult("FORBIDDEN", MCP_MESSAGES.forbiddenTool);
    }
    if (tool.effect === "write") {
      // 3 – tool ghi mà token chỉ đọc
      if (principal.scope !== McpTokenScope.READ_WRITE) {
        log(tool.name, "MCP_TOKEN_READONLY");
        return errorResult("MCP_TOKEN_READONLY", MCP_MESSAGES.readonly);
      }
      // 4 – bộ đếm ghi CHUNG với Kanban (120 / 15 phút / tài khoản)
      if (!(await consumeTasksWrite(principal.userId))) {
        log(tool.name, "TOO_MANY_REQUESTS");
        return errorResult("TOO_MANY_REQUESTS", MCP_MESSAGES.writeTooFast);
      }
    }

    // 5 – chạy tool: parse Zod trong tool, lỗi → { code, message }; không có tham số userId nào
    const run = await runTool(tool, request.params.arguments ?? {}, {
      actor: actorFor(principal.role, principal.userId),
      now: new Date(),
      proposals: new ProposalStore(),
      turn: { cardIssued: false },
    });
    if (run.isError) {
      const parsed: unknown = JSON.parse(run.content);
      const code = isRecord(parsed) && typeof parsed["code"] === "string" ? parsed["code"] : "LOI";
      log(tool.name, code);
      return { content: [{ type: "text", text: run.content }], isError: true };
    }
    // 6 – thành công: dữ liệu + liên kết web tuyệt đối
    const data: unknown = JSON.parse(run.content);
    log(tool.name, "ok");
    return textResult(
      {
        ...(isRecord(data) ? data : { ket_qua: data }),
        lien_ket: absoluteLinks(run.effects?.links),
      },
      false,
    );
  });

  return server;
};
