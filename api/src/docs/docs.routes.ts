import path from "node:path";
import express, { type Express, Router } from "express";
import { noStore } from "../lib/http";
import { buildOpenApiDocument } from "./openapi";

// Tài liệu API (bước 14): GET /api/docs (Swagger UI) và GET /api/docs/openapi.json.
// Chỉ gắn khi env.apiDocsEnabled (mặc định: mọi môi trường trừ production; API_DOCS_ENABLED ghi đè).
// Swagger UI lấy từ gói swagger-ui-dist (ghim phiên bản) và phục vụ từ chính API: không CDN, không
// script inline, nên Helmet CSP mặc định (script-src 'self') không chặn và không cần nới CSP.

export const DOCS_PATH = "/api/docs";

const swaggerUiDir = (): string => path.dirname(require.resolve("swagger-ui-dist/package.json"));

const INDEX_HTML = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Tài liệu API – Sports Facility</title>
<link rel="stylesheet" href="${DOCS_PATH}/assets/swagger-ui.css">
</head>
<body>
<div id="swagger-ui"></div>
<script src="${DOCS_PATH}/assets/swagger-ui-bundle.js"></script>
<script src="${DOCS_PATH}/init.js"></script>
</body>
</html>
`;

// File JS riêng (không inline) để hợp CSP script-src 'self'
const INIT_JS = `window.ui = SwaggerUIBundle({
  url: "${DOCS_PATH}/openapi.json",
  dom_id: "#swagger-ui",
  deepLinking: true,
  validatorUrl: null,
  withCredentials: true
});
`;

export const createDocsRouter = (): Router => {
  const router = Router();
  // Dựng một lần lúc gắn router (tài liệu không đổi khi đang chạy)
  const document = buildOpenApiDocument();

  router.use(noStore);
  router.get("/openapi.json", (_req, res) => {
    res.json(document);
  });
  router.get("/init.js", (_req, res) => {
    res.type("application/javascript").send(INIT_JS);
  });
  router.use("/assets", express.static(swaggerUiDir(), { index: false, maxAge: 0 }));
  router.get("/", (_req, res) => {
    res.type("html").send(INDEX_HTML);
  });
  return router;
};

// Gắn router tài liệu khi được bật; tắt thì không gắn gì (request rơi xuống notFoundHandler → 404)
export const mountDocs = (app: Express, enabled: boolean): void => {
  if (enabled) app.use(DOCS_PATH, createDocsRouter());
};
