import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// TC-074, TC-114, TC-118 (Static): đọc mã nguồn, cấu hình và workflow. Không cần DB.
const API = path.resolve(__dirname, "../../..");
const ROOT = path.resolve(API, "..");
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const moduleFiles = walk(path.join(API, "src/modules/ai"));
const sourceFiles = moduleFiles.filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));

describe("TC-074 cấu hình AI an toàn", () => {
  it(".env.example: AI_ENABLED=false, khoá để trống, có ngân sách", () => {
    const text = read("api/.env.example");
    expect(text).toMatch(/^AI_ENABLED=false\s*$/m);
    expect(text).toMatch(/^ANTHROPIC_API_KEY=\s*$/m);
    expect(text).toMatch(/^AI_DAILY_BUDGET_USD=1\s*$/m);
    expect(text).not.toMatch(/sk-ant-/);
  });

  it("CI thường và cấu hình Vitest không đặt ANTHROPIC_API_KEY, không bật AI", () => {
    expect(read(".github/workflows/ci.yml")).not.toMatch(/ANTHROPIC_API_KEY|AI_ENABLED/);
    const vitest = read("api/vitest.config.mts");
    expect(vitest).not.toMatch(/ANTHROPIC_API_KEY|AI_ENABLED|AI_FAKE_MODEL/);
  });

  it("không file nào của repo (mã, tài liệu mẫu) chứa khoá Anthropic thật", () => {
    for (const file of [...sourceFiles, ...moduleFiles.filter((f) => f.endsWith(".test.ts"))]) {
      const text = readFileSync(file, "utf8");
      // Khoá thật có dạng sk-ant-api03-<chuỗi dài>; chuỗi giả trong test ngắn hơn / có dấu gạch
      expect(text, path.relative(API, file)).not.toMatch(/sk-ant-api03-[A-Za-z0-9_-]{20,}/);
    }
  });
});

describe("TC-114 không lưu nội dung hội thoại, không log thô", () => {
  it("không có console.* trong mã chạy thật của module AI", () => {
    for (const file of sourceFiles) {
      expect(readFileSync(file, "utf8"), path.relative(API, file)).not.toMatch(/console\.\w+\(/);
    }
  });

  it("module AI chỉ ghi DB qua ai_usage_days (SQL cộng nguyên tử); không prisma.*.create / update / upsert", () => {
    for (const file of sourceFiles) {
      const text = readFileSync(file, "utf8");
      const rel = path.relative(API, file);
      expect(text, rel).not.toMatch(
        /prisma\.\w+\.(create|createMany|update|updateMany|upsert|delete|deleteMany)\(/,
      );
      expect(text, rel).not.toMatch(/\$transaction/);
    }
    const usage = readFileSync(path.join(API, "src/modules/ai/ai.usage.ts"), "utf8");
    expect(usage).toContain("INSERT INTO ai_usage_days");
    expect(usage).toContain("ON DUPLICATE KEY UPDATE");
  });

  it("không đọc req.body thẳng vào Prisma; controller chỉ lấy body đã qua validate(schema)", () => {
    const routes = readFileSync(path.join(API, "src/modules/ai/ai.routes.ts"), "utf8");
    expect(routes).toMatch(/validate\(askSchema\)/);
    expect(routes).toMatch(/validate\(proposalIdParam, "params"\)/);
    expect(routes).toMatch(/validate\(emptyBody\)/);
    for (const file of sourceFiles) {
      const text = readFileSync(file, "utf8");
      expect(text, path.relative(API, file)).not.toMatch(/prisma[\s\S]{0,80}req\.body/);
    }
  });

  it("route ghi dùng đúng middleware: confirm / dismiss có requireAuth + requireRole(CUSTOMER); /ask có optionalAuth + aiRoleGate", () => {
    const routes = readFileSync(path.join(API, "src/modules/ai/ai.routes.ts"), "utf8");
    expect(routes.match(/requireAuth,\s*requireRole\(Role\.CUSTOMER\)/g)).toHaveLength(2);
    expect(routes).toMatch(/optionalAuth,\s*markSharedAccount,\s*aiRoleGate/);
  });

  it("tools/ không import Express (bước 25 MCP dùng lại)", () => {
    for (const file of sourceFiles.filter((f) => f.includes(`${path.sep}tools${path.sep}`))) {
      expect(readFileSync(file, "utf8"), path.relative(API, file)).not.toMatch(/from "express"/);
    }
  });

  it("không tool nào là tool GHI: không import createBooking / cancelBooking ở tools/", () => {
    for (const file of sourceFiles.filter((f) => f.includes(`${path.sep}tools${path.sep}`))) {
      expect(readFileSync(file, "utf8"), path.relative(API, file)).not.toMatch(
        /import[^;]*\b(createBooking|cancelBooking|createRecurring)\b[^;]*;/,
      );
    }
  });

  it("chỉ ai.confirm.service.ts gọi createBooking / cancelBooking", () => {
    const callers = sourceFiles.filter((f) =>
      /\b(createBooking|cancelBooking)\(/.test(readFileSync(f, "utf8")),
    );
    expect(callers.map((f) => path.basename(f))).toEqual(["ai.confirm.service.ts"]);
  });
});

describe("TC-118 workflow", () => {
  it("ci.yml chạy lint, typecheck, test (gồm eval mock), không dùng secret AI, chạy cả PR từ fork", () => {
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toMatch(/pull_request:/);
    expect(ci).toContain("npm test");
    expect(ci).not.toMatch(/secrets\.ANTHROPIC_API_KEY/);
    expect(ci).not.toMatch(/eval:ai/);
    expect(ci).not.toMatch(/pull_request_target/);
  });

  it("ai-eval.yml chỉ workflow_dispatch + lịch hằng tuần, dùng secret ANTHROPIC_API_KEY, không chạy trên PR", () => {
    const evalYml = read(".github/workflows/ai-eval.yml");
    expect(evalYml).toMatch(/workflow_dispatch:/);
    expect(evalYml).toMatch(/schedule:\s*\n\s*- cron:/);
    expect(evalYml).toContain("secrets.ANTHROPIC_API_KEY");
    expect(evalYml).toContain("npm run eval:ai");
    expect(evalYml).not.toMatch(/pull_request/);
    expect(evalYml).not.toMatch(/push:/);
  });

  it("package.json có script eval:ai và test KHÔNG gọi nó", () => {
    const pkg = JSON.parse(readFileSync(path.join(API, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["eval:ai"]).toContain("scripts/ai-eval.ts");
    expect(pkg.scripts["test"]).not.toContain("eval");
  });

  it("mọi test của module AI chỉ dùng mô hình giả, không import client thật để gọi mạng", () => {
    const tests = moduleFiles.filter(
      (f) => f.endsWith(".test.ts") && !f.endsWith("ai.static.test.ts"),
    );
    for (const file of tests) {
      const text = readFileSync(file, "utf8");
      expect(text, path.relative(API, file)).not.toMatch(/new AnthropicModelClient\(/);
      expect(text, path.relative(API, file)).not.toMatch(/new Anthropic\(/);
    }
  });
});
