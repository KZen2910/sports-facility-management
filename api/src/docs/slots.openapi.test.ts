import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../../package.json";
import { buildOpenApiDocument } from "./openapi";

// realtime-slots BE-8: luồng SSE công khai có trong OpenAPI và file docs/api/openapi.json đã xuất lại.
const doc = buildOpenApiDocument(undefined, pkg.version);
const stream = doc.paths["/api/venues/{slug}/availability/stream"]?.["get"] as {
  security: unknown[];
  responses: Record<string, unknown>;
  parameters?: { name: string; in: string }[];
};

describe("OpenAPI – luồng lưới giờ real-time", () => {
  it("realtime-slots: GET .../availability/stream công khai, text/event-stream, đủ mã lỗi", () => {
    expect(stream).toBeDefined();
    expect(stream.security).toEqual([]);
    expect(JSON.stringify(stream.responses["200"])).toContain("text/event-stream");
    expect(JSON.stringify(stream.responses["400"])).toContain("BAD_REQUEST");
    expect(JSON.stringify(stream.responses["404"])).toContain("VENUE_NOT_FOUND");
    expect(JSON.stringify(stream.responses["429"])).toContain("TOO_MANY_REQUESTS");
    expect(JSON.stringify(stream.responses["503"])).toContain("SERVER_BUSY");
    // `tab` tuỳ chọn thêm 2026-12-04 (dedupe theo tab); query cũ khác vẫn không có
    expect(stream.parameters?.map((p) => p.name)).toEqual(["slug", "tab"]);
  });

  it("realtime-slots: docs/api/openapi.json khớp với tài liệu sinh từ mã (đã chạy npm run openapi)", () => {
    const file = path.resolve(__dirname, "../../../docs/api/openapi.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(doc)));
  });
});
