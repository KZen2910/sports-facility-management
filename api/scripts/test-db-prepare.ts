// Chuẩn bị database cho test tích hợp: áp toàn bộ migration lên database test.
// Chạy: cd api && npm run test:db:prepare
import { execSync } from "node:child_process";
import { assertTestDatabaseUrl, loadTestEnv } from "../test/load-test-env";

loadTestEnv();
const name = assertTestDatabaseUrl();
console.log(`Áp migration lên database test "${name}"...`);
execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
