import { readFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import helmet from "helmet";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../app";
import { ACCESS_TOKEN_COOKIE as COOKIE_IN_APP } from "../lib/authCookie";
import { notFoundHandler } from "../middlewares/errorHandler";
import { DOCS_PATH, mountDocs } from "./docs.routes";
import { ACCESS_TOKEN_COOKIE, buildOpenApiDocument, errorsOf } from "./openapi";
import { ROUTES } from "./openapi.routes";
import pkg from "../../package.json";

// Bước 14: tài liệu OpenAPI 3.1 sinh từ schema Zod; Swagger UI tại /api/docs (tắt khi production).

const HTTP_METHODS = ["get", "post", "put", "patch", "delete"] as const;
type Operation = {
  operationId: string;
  security: unknown[];
  parameters?: { name: string; in: string; required: boolean; schema: unknown }[];
  requestBody?: { content: Record<string, { schema: Record<string, unknown> }> };
  responses: Record<string, unknown>;
};

const doc = buildOpenApiDocument(undefined, pkg.version);
const operations = () =>
  Object.entries(doc.paths).flatMap(([p, item]) =>
    HTTP_METHODS.filter((m) => m in item).map((m) => ({
      path: p,
      method: m,
      op: item[m] as Operation,
    })),
  );

describe("OpenAPI – tài liệu hợp lệ", () => {
  it("là JSON OpenAPI 3.1, tuần tự hoá / đọc lại được, có thông tin bắt buộc", () => {
    const parsed = JSON.parse(JSON.stringify(doc)) as typeof doc;
    expect(parsed).toEqual(doc);
    expect(parsed.openapi).toBe("3.1.0");
    expect(parsed.info).toMatchObject({ title: expect.any(String), version: pkg.version });
    expect(Object.keys(parsed.paths).length).toBeGreaterThanOrEqual(50);
  });

  it("có đủ đường dẫn chính của mọi module", () => {
    const expected: [string, string][] = [
      ["/api/auth/login", "post"],
      ["/api/auth/register", "post"],
      ["/api/auth/me", "get"],
      ["/api/venues", "get"],
      ["/api/venues/{slug}/availability", "get"],
      ["/api/bookings", "post"],
      ["/api/bookings/quote", "get"],
      ["/api/recurring-bookings", "post"],
      ["/api/me/bookings", "get"],
      ["/api/me/password", "post"],
      ["/api/staff/venues/{slug}/schedule", "get"],
      ["/api/staff/bookings/{id}/check-in", "post"],
      ["/api/me/bookings/{id}/check-in-code", "get"],
      ["/api/staff/check-in-codes/verify", "post"],
      ["/api/staff/tasks", "get"],
      ["/api/admin/venues", "post"],
      ["/api/admin/courts/{id}/price-rules/days/{dayOfWeek}", "put"],
      ["/api/admin/bookings/{id}/cancel", "post"],
      ["/api/admin/calendar", "get"],
      ["/api/admin/exports/bookings", "get"],
      ["/api/admin/imports/venues/{venueId}/template", "get"],
      ["/api/admin/imports/venues/{venueId}/preview", "post"],
      ["/api/admin/imports/confirm", "post"],
      ["/api/admin/dashboard/revenue", "get"],
      ["/api/admin/staff", "post"],
      ["/api/admin/customers/{id}/status", "patch"],
      ["/api/admin/tasks/{id}/move", "post"],
      ["/api/ai/status", "get"],
      ["/api/ai/ask", "post"],
      ["/api/ai/proposals/{id}/confirm", "post"],
      ["/api/ai/proposals/{id}/dismiss", "post"],
      ["/api/chat/start", "get"],
      ["/api/chat/stream", "get"],
      ["/api/chat/conversations", "post"],
      ["/api/chat/conversations/{id}/messages", "post"],
      ["/api/chat/conversations/{id}/close", "post"],
      ["/api/staff/inbox/conversations", "get"],
      ["/api/staff/inbox/unread", "get"],
      ["/api/staff/inbox/conversations/{id}/messages", "post"],
    ];
    for (const [p, method] of expected) expect(doc.paths[p], p).toHaveProperty(method);
  });

  it("mọi tham số {x} trong đường dẫn đều được khai báo là path parameter bắt buộc", () => {
    for (const { path: p, op } of operations()) {
      const names = [...p.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      const declared = (op.parameters ?? []).filter((x) => x.in === "path").map((x) => x.name);
      expect(declared.sort(), p).toEqual(names.sort());
      for (const param of op.parameters ?? [])
        if (param.in === "path") expect(param.required).toBe(true);
    }
  });

  it("operationId không trùng; route có body có schema JSON từ Zod; mọi route có 500", () => {
    const ids = operations().map((o) => o.op.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { op } of operations()) expect(op.responses).toHaveProperty("500");

    const login = doc.paths["/api/auth/login"]?.["post"] as Operation;
    const schema = login.requestBody?.content["application/json"]?.schema;
    expect(schema).toMatchObject({ type: "object", required: ["email", "password"] });
    expect(schema).not.toHaveProperty("$schema");
  });

  it("mã lỗi: 401/403 theo quyền, 400 khi có dữ liệu vào, mã riêng của route", () => {
    const booking = ROUTES.find((r) => r.path === "/api/bookings" && r.method === "post");
    expect(booking).toBeDefined();
    const errors = errorsOf(booking!);
    expect(errors.get(400)).toEqual(["BAD_REQUEST"]);
    expect(errors.get(401)).toEqual(["UNAUTHORIZED", "SESSION_EXPIRED"]);
    expect(errors.get(403)).toEqual(["FORBIDDEN"]);
    expect(errors.get(409)).toContain("BOOKING_CONFLICT");

    const sports = errorsOf(ROUTES.find((r) => r.path === "/api/sports")!);
    expect([...sports.keys()]).toEqual([429, 500]);
    const op = doc.paths["/api/sports"]?.["get"] as Operation;
    expect(op.security).toEqual([]);
  });

  it("live-chat TC-185: route chat có mã lỗi mới; stream trả text/event-stream", () => {
    const codes = (p: string, m: string) =>
      Object.values((doc.paths[p]?.[m] as Operation).responses)
        .map((r) => JSON.stringify(r))
        .join("");
    expect(codes("/api/chat/conversations", "post")).toContain("CHAT_ALREADY_OPEN");
    expect(codes("/api/chat/conversations", "post")).toContain("CHAT_VENUE_UNAVAILABLE");
    expect(codes("/api/chat/conversations", "post")).toContain("CHAT_DAILY_LIMIT");
    expect(codes("/api/chat/conversations/{id}/messages", "post")).toContain("CHAT_CLOSED");
    expect(codes("/api/staff/inbox/conversations/{id}", "get")).toContain("CHAT_NOT_FOUND");
    const stream = doc.paths["/api/chat/stream"]?.["get"] as Operation;
    expect(JSON.stringify(stream.responses["200"])).toContain("text/event-stream");
    expect(JSON.stringify(stream.responses["503"])).toContain("SERVER_BUSY");
  });

  it("tên cookie trong tài liệu khớp cookie thật của API", () => {
    expect(ACCESS_TOKEN_COOKIE).toBe(COOKIE_IN_APP);
  });

  it("docs/api/openapi.json đã commit khớp code (chạy `npm run openapi` sau khi đổi schema / route)", () => {
    const file = path.resolve(__dirname, "../../../docs/api/openapi.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(doc)));
  });
});

describe("OpenAPI – route đã khai báo có thật trong app", () => {
  it("mọi route cần đăng nhập trả 401 khi không có cookie (không phải 404 thiếu route)", async () => {
    for (const route of ROUTES.filter((r) => r.access !== "public")) {
      const url = route.path.replace(/\{dayOfWeek\}/, "1").replace(/\{\w+\}/g, "1");
      const res = await request(app)[route.method](url);
      expect(res.status, `${route.method.toUpperCase()} ${url}`).toBe(401);
    }
  });
});

describe("Swagger UI – /api/docs", () => {
  it("bật (NODE_ENV=test): trang HTML, openapi.json, init.js, tài nguyên Swagger UI đều 200", async () => {
    const page = await request(app).get(DOCS_PATH);
    expect(page.status).toBe(200);
    expect(page.headers["content-type"]).toMatch(/text\/html/);
    expect(page.text).toContain(`${DOCS_PATH}/assets/swagger-ui-bundle.js`);
    // Không script inline → CSP mặc định của Helmet (script-src 'self') không chặn
    expect(page.text).not.toMatch(/<script>(?!<\/script>)/);
    const csp = page.headers["content-security-policy"] ?? "";
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*(unsafe-inline|https:)/);

    const spec = await request(app).get(`${DOCS_PATH}/openapi.json`);
    expect(spec.status).toBe(200);
    expect(spec.headers["cache-control"]).toBe("no-store");
    expect(spec.body.openapi).toBe("3.1.0");

    const init = await request(app).get(`${DOCS_PATH}/init.js`);
    expect(init.status).toBe(200);
    expect(init.text).toContain(`${DOCS_PATH}/openapi.json`);

    for (const asset of ["swagger-ui-bundle.js", "swagger-ui.css"]) {
      expect((await request(app).get(`${DOCS_PATH}/assets/${asset}`)).status).toBe(200);
    }
    expect((await request(app).get(`${DOCS_PATH}/assets/khong-co.js`)).status).toBe(404);
  });

  it("tắt (production mặc định) → /api/docs và openapi.json trả 404", async () => {
    const prod = express();
    prod.use(helmet());
    mountDocs(prod, false);
    prod.use(notFoundHandler);
    for (const url of [
      DOCS_PATH,
      `${DOCS_PATH}/openapi.json`,
      `${DOCS_PATH}/assets/swagger-ui.css`,
    ]) {
      const res = await request(prod).get(url);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("NOT_FOUND");
    }
  });
});

describe("excel-import TC-J17: tài liệu API của nhập Excel", () => {
  const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  const doc2 = buildOpenApiDocument(ROUTES, pkg.version);
  const op = (p: string, method: string) =>
    doc2.paths[p]?.[method] as Operation & {
      requestBody?: { content: Record<string, { schema: unknown }> };
      responses: Record<string, { content?: Record<string, { schema: unknown }> }>;
    };

  it("có 3 đường dẫn, body preview là nhị phân xlsx, template trả nhị phân", () => {
    const preview = op("/api/admin/imports/venues/{venueId}/preview", "post");
    expect(preview.requestBody?.content[XLSX]?.schema).toEqual({
      type: "string",
      format: "binary",
    });
    expect(preview.requestBody?.content["application/json"]).toBeUndefined();
    const template = op("/api/admin/imports/venues/{venueId}/template", "get");
    expect(template.responses["200"]?.content?.[XLSX]?.schema).toEqual({
      type: "string",
      format: "binary",
    });
    expect(
      op("/api/admin/imports/confirm", "post").requestBody?.content["application/json"],
    ).toBeDefined();
  });

  it("có đủ mã lỗi 400 / 401 / 403 / 404 / 409 / 410 / 413 / 415 / 422 / 429 / 503", () => {
    const statuses = new Set<number>();
    for (const r of ROUTES.filter((x) => x.path.startsWith("/api/admin/imports")))
      for (const s of errorsOf(r).keys()) statuses.add(s);
    for (const s of [400, 401, 403, 404, 409, 410, 413, 415, 422, 429, 503]) {
      expect(statuses.has(s), String(s)).toBe(true);
    }
  });
});
