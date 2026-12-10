"use client";

import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { apiFetch, isApiError } from "@/lib/api";
import { getErrorMessage, type ErrorMessages } from "@/lib/error-messages";

// Token MCP cá nhân (mcp-server design 3.2 – 3.5, 6). Kiểu khớp api/src/modules/mcp/mcpTokens.*.

export const MCP_TOKENS_KEY = ["me", "mcp-tokens"] as const;
export const MCP_MAX_ACTIVE = 5;

export type McpScope = "READ" | "READ_WRITE";
export type McpTokenStatus = "ACTIVE" | "EXPIRED";

export type McpTokenView = {
  id: number;
  name: string;
  scope: McpScope;
  /** "sfm_pat_…9QzK": chỉ 4 ký tự cuối, không bao giờ có token đầy đủ. */
  display: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  status: McpTokenStatus;
};

export type McpTokensResult = {
  tokens: McpTokenView[];
  enabled: boolean;
  maxActive: number;
};

export const SCOPE_LABEL: Record<McpScope, string> = {
  READ: "Chỉ đọc",
  READ_WRITE: "Đọc và ghi",
};

// --- Form tạo token (cùng ràng buộc với createMcpTokenSchema của API) ---------------------------

export const createTokenFormSchema = z.object({
  name: z.string().trim().min(1, "Hãy nhập tên token").max(50, "Tên token từ 1 đến 50 ký tự"),
  scope: z.enum(["READ", "READ_WRITE"]),
  expiresInDays: z.enum(["30", "90"]),
});

export type CreateTokenFormValues = z.input<typeof createTokenFormSchema>;
export type CreateTokenFormOutput = z.output<typeof createTokenFormSchema>;
export type CreateTokenInput = {
  name: string;
  scope: McpScope;
  expiresInDays: 30 | 90;
};

export const toCreateInput = (values: CreateTokenFormOutput): CreateTokenInput => ({
  name: values.name,
  scope: values.scope,
  expiresInDays: values.expiresInDays === "90" ? 90 : 30,
});

// --- Câu lỗi theo error.code (không hiện mã HTTP hay chữ kỹ thuật) -----------------------------

export const MCP_ERROR_MESSAGES: ErrorMessages = {
  MCP_TOKEN_LIMIT: "Bạn đã có tối đa 5 token. Hãy thu hồi token không dùng trước khi tạo mới",
  MCP_TOKEN_NOT_FOUND: "Không tìm thấy token",
  MCP_DISABLED: "Kết nối ứng dụng AI đang tạm tắt",
  DEMO_ACCOUNT_READONLY:
    "Tài khoản demo không tạo được token. Hãy chạy dự án trên máy theo README để thử MCP",
  TOO_MANY_REQUESTS: "Bạn thao tác quá nhiều lần, vui lòng thử lại sau",
};

/** 400 BAD_REQUEST dùng câu tiếng Việt của API (theo từng trường); các mã khác theo bảng. */
export function mcpErrorMessage(error: unknown): string {
  if (isApiError(error) && error.code === "BAD_REQUEST" && error.message.trim() !== "") {
    return error.message;
  }
  return getErrorMessage(error, MCP_ERROR_MESSAGES);
}

export const isAuthError = (error: unknown): boolean =>
  isApiError(error) && (error.code === "UNAUTHORIZED" || error.code === "SESSION_EXPIRED");

// --- Hook ---------------------------------------------------------------------------------------

type ListResponse = {
  data: { tokens: McpTokenView[] };
  meta: { enabled: boolean; maxActive: number };
};

/** GET /api/me/mcp-tokens (chạy cả khi MCP tắt: meta.enabled = false). */
export function useMcpTokens() {
  return useQuery({
    queryKey: MCP_TOKENS_KEY,
    queryFn: async (): Promise<McpTokensResult> => {
      const body = await apiFetch<ListResponse>("/api/me/mcp-tokens");
      return {
        tokens: body.data.tokens,
        enabled: body.meta.enabled,
        maxActive: body.meta.maxActive,
      };
    },
  });
}

/**
 * POST /api/me/mcp-tokens. `secret` chỉ có ở response này: giao cho `onSecret` (state của hộp thoại)
 * rồi KHÔNG trả ra khỏi mutationFn, để nó không nằm trong mutation cache / query cache của TanStack
 * Query (design 6). Không ghi vào storage, không log.
 */
export function useCreateMcpToken(onSecret: (secret: string, token: McpTokenView) => void) {
  const queryClient = useQueryClient();
  const handler = useRef(onSecret);
  useEffect(() => {
    handler.current = onSecret;
  });
  return useMutation({
    mutationFn: async (input: CreateTokenInput): Promise<McpTokenView> => {
      const { data } = await apiFetch<{ data: { token: McpTokenView; secret: string } }>(
        "/api/me/mcp-tokens",
        { method: "POST", json: input },
      );
      handler.current(data.secret, data.token);
      return data.token;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: MCP_TOKENS_KEY }),
  });
}

/** DELETE /api/me/mcp-tokens/:id → 204. Thành công hay 404 đều tải lại danh sách. */
export function useRevokeMcpToken() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      apiFetch<undefined>(`/api/me/mcp-tokens/${id}`, { method: "DELETE" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: MCP_TOKENS_KEY }),
  });
}
