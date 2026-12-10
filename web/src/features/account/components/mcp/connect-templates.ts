import type { Role } from "@/lib/roles";

// Mẫu kết nối ứng dụng AI (mcp-server design 7). Hàm thuần để test được; `token` rỗng → chỗ giữ chỗ.

export const TOKEN_PLACEHOLDER = "<TOKEN>";
export const SERVER_NAME = "san-the-thao";
export const README_MCP_URL =
  "https://github.com/KZen2910/sports-facility-management#kết-nối-ứng-dụng-ai-qua-mcp-tuỳ-chọn";

/** Địa chỉ máy chủ MCP: `<SITE_URL>/api/mcp` (đi qua rewrites của web, giống mọi /api/*). */
export const mcpEndpoint = (siteUrl: string): string => `${siteUrl.replace(/\/+$/, "")}/api/mcp`;

const tokenOrPlaceholder = (token?: string): string => token ?? TOKEN_PLACEHOLDER;

/** Claude Code (đã xác minh). KHÔNG dùng `--scope project`: phạm vi đó ghi token vào `.mcp.json`. */
export const claudeCodeCommand = (url: string, token?: string): string =>
  `claude mcp add --transport http ${SERVER_NAME} ${url} --header "Authorization: Bearer ${tokenOrPlaceholder(token)}"`;

/** VS Code (Copilot), định dạng `mcpServers`: token lấy từ biến môi trường, không ghi vào file. */
export const vscodeConfig = (url: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        [SERVER_NAME]: {
          type: "http",
          url,
          headers: { Authorization: "Bearer ${SFM_MCP_TOKEN}" },
        },
      },
    },
    null,
    2,
  );

/** Cầu nối `mcp-remote` cho Claude Desktop với localhost (dự kiến, chưa xác minh: TQ-1). */
export const mcpRemoteConfig = (url: string, token?: string): string =>
  JSON.stringify(
    {
      mcpServers: {
        [SERVER_NAME]: {
          command: "npx",
          args: ["-y", "mcp-remote", url, "--header", "Authorization:${SFM_AUTH_HEADER}"],
          env: { SFM_AUTH_HEADER: `Bearer ${tokenOrPlaceholder(token)}` },
        },
      },
    },
    null,
    2,
  );

/** Câu hỏi thử theo vai trò (BR-12). */
export const SAMPLE_QUESTIONS: Record<Role, readonly string[]> = {
  CUSTOMER: [
    "Tối mai còn sân pickleball nào trống không?",
    "Báo giá thuê sân bóng đá mini từ 19:00 đến 20:30 thứ Bảy này.",
    "Đơn sắp tới của tôi là những đơn nào?",
  ],
  STAFF: [
    "Hôm nay cụm của tôi có bao nhiêu đơn?",
    "Việc nào được giao cho tôi đang quá hạn?",
    "Chuyển việc dọn sân số 1 sang đang làm.",
  ],
  ADMIN: [
    "Báo cáo hôm nay: doanh thu và tỷ lệ lấp đầy thế nào?",
    "Tuần này lịch tổng của các cụm sân ra sao?",
    "Có việc nào quá hạn chưa xong không?",
  ],
};
