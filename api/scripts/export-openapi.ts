// npm run openapi: xuất tài liệu OpenAPI ra docs/api/openapi.json (commit file này).
// Không cần .env hay database: chỉ nạp schema Zod và danh sách route (src/docs).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { buildOpenApiDocument } from "../src/docs/openapi";
import pkg from "../package.json";

const out = path.resolve(__dirname, "../../docs/api/openapi.json");
const document = buildOpenApiDocument(undefined, pkg.version);
writeFileSync(out, `${JSON.stringify(document, null, 2)}\n`, "utf8");
console.log(
  `Đã ghi ${path.relative(process.cwd(), out)} (${Object.keys(document.paths).length} đường dẫn)`,
);
