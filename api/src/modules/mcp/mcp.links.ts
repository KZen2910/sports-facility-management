import { env } from "../../config/env";
import type { AiLink } from "../ai/ai.types";

// Liên kết web cho kết quả tool MCP: URL TUYỆT ĐỐI dựng từ env.WEB_URL (design mcp-server 3.7). Chat dùng
// bản tương đối (AiLink) nên không đổi.
export type McpLink = { label: string; url: string };

const hrefOf = (link: AiLink): string => {
  switch (link.type) {
    case "venue":
      return `/venues/${encodeURIComponent(link.slug)}`;
    case "path":
      return link.href;
    case "booking": {
      const q = new URLSearchParams({
        courtId: String(link.courtId),
        date: link.date,
        start: link.start,
        duration: String(link.duration),
        mode: link.mode,
        weeks: String(link.weeks),
      });
      return `/booking/new?${q.toString()}`;
    }
  }
};

export const absoluteLinks = (links: readonly AiLink[] | undefined): McpLink[] =>
  (links ?? []).map((l) => ({ label: l.label, url: `${env.WEB_URL}${hrefOf(l)}` }));
