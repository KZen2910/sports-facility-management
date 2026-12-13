import { PageHeader } from "@/components/layout/page-header";
import type { Role } from "@/lib/roles";
import { McpSection } from "./mcp/mcp-section";

// Tab "Kết nối ứng dụng AI" (account-tabs 4.1): McpSection giữ nguyên 4 trạng thái.
export function AiPage({ role, siteUrl }: { role: Role; siteUrl: string }) {
  return (
    <>
      <PageHeader season title="Kết nối ứng dụng AI" />
      <McpSection role={role} siteUrl={siteUrl} />
    </>
  );
}
