import type { ReactNode } from "react";
import type { Role } from "@/lib/roles";
import { CopyButton } from "./copy-button";
import {
  README_MCP_URL,
  SAMPLE_QUESTIONS,
  claudeCodeCommand,
  mcpEndpoint,
  mcpRemoteConfig,
  vscodeConfig,
} from "./connect-templates";

// Hướng dẫn kết nối (mcp-server design 6, 7, BR-12). Web tự dựng từ SITE_URL (API không trả hướng
// dẫn). Có `token` (hộp thoại vừa tạo) → điền vào mẫu; không có → chỗ giữ chỗ <TOKEN>.

function Block({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h4 className="text-sm font-medium">{title}</h4>
      {note && <div className="text-sm text-muted-foreground">{note}</div>}
      {children}
    </section>
  );
}

function Code({ text, label }: { text: string; label: string }) {
  return (
    <div className="flex flex-col gap-2">
      <pre
        tabIndex={0}
        aria-label={label}
        className="max-w-full overflow-x-auto rounded-md border bg-muted px-3 py-2 text-xs leading-relaxed"
      >
        <code>{text}</code>
      </pre>
      <CopyButton text={text} label={`Sao chép ${label.toLowerCase()}`} />
    </div>
  );
}

export function ConnectGuide({
  siteUrl,
  role,
  token,
}: {
  /** SITE_URL của web (server truyền xuống qua getSiteUrl()). */
  siteUrl: string;
  role: Role;
  token?: string;
}) {
  const url = mcpEndpoint(siteUrl);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Địa chỉ máy chủ MCP:{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 text-xs break-all">{url}</code>
      </p>

      <Block
        title="Claude Code"
        note="Giữ phạm vi mặc định (chỉ máy bạn). Đừng thêm --scope project: phạm vi đó ghi token vào .mcp.json và có thể bị commit."
      >
        <Code text={claudeCodeCommand(url, token)} label="Lệnh Claude Code" />
      </Block>

      <Block
        title="VS Code (GitHub Copilot)"
        note={
          <>
            Lưu vào <code>.mcp.json</code> ở gốc workspace và đặt biến môi trường{" "}
            <code>SFM_MCP_TOKEN</code> ={" "}
            {token ? <code className="break-all">{token}</code> : "token của bạn"}. Không ghi token
            trực tiếp vào file.
          </>
        }
      >
        <Code text={vscodeConfig(url)} label="Cấu hình VS Code" />
      </Block>

      <Block
        title="Claude Desktop: connector tuỳ chỉnh"
        note={
          <>
            Customize → Connectors → Add custom connector. Dán địa chỉ máy chủ ở trên, chọn đăng
            nhập kiểu API key rồi dán token. Kết nối đi từ cloud Anthropic nên chỉ dùng được với bản
            deploy HTTPS, không dùng được với localhost.
          </>
        }
      >
        {token && <Code text={token} label="Token cho connector" />}
      </Block>

      <Block
        title="Claude Desktop: cầu nối mcp-remote (dự kiến, chưa xác minh)"
        note="Dành cho localhost. Mẫu chưa được thử trên máy thật; nếu không chạy, hãy dùng connector tuỳ chỉnh."
      >
        <Code text={mcpRemoteConfig(url, token)} label="Cấu hình mcp-remote" />
      </Block>

      <Block title="Câu hỏi thử">
        <ul className="list-disc pl-5 text-sm">
          {SAMPLE_QUESTIONS[role].map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
      </Block>

      <p className="text-sm text-muted-foreground">
        Chi tiết và giới hạn:{" "}
        <a
          href={README_MCP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary underline underline-offset-4"
        >
          mục MCP trong README
        </a>
        . Không hỗ trợ OAuth.
      </p>
    </div>
  );
}
