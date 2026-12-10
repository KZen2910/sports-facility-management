import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MCP_TOOLS } from "../ai/tools/mcp-registry";

// TC-154..TC-159, TC-162: kiểm tĩnh bằng cách đọc mã và cấu hình (không cần DB).
const API = process.cwd();
const ROOT = resolve(API, "..");
const MCP_DIR = join(API, "src", "modules", "mcp");
const read = (p: string) => readFileSync(p, "utf8");
const sources = readdirSync(MCP_DIR)
  .filter((f) => f.endsWith(".ts") && !f.includes(".test."))
  .map((f) => ({ file: f, text: read(join(MCP_DIR, f)) }));

describe("log (TC-154)", () => {
  it("không console.*; lời gọi logger không truyền token, tham số, header", () => {
    for (const { file, text } of sources) {
      expect(text, file).not.toMatch(/\bconsole\./);
      for (const m of text.matchAll(/logger\.\w+\(([\s\S]*?)\);/g)) {
        expect(m[1], `${file}: ${m[0]}`).not.toMatch(
          /\b(secret|token|arguments|headers|authorization|rawHeaders)\b/i,
        );
      }
    }
  });
});

describe("gitleaks (TC-155, TC-156)", () => {
  const toml = read(join(ROOT, ".gitleaks.toml"));
  const regexSource =
    /regex\s*=\s*'''([^']+)'''|regex\s*=\s*'([^']+)'|regex\s*=\s*"((?:[^"\\]|\\.)+)"/.exec(toml);
  const pattern = new RegExp(
    regexSource?.[1] ?? regexSource?.[2] ?? (regexSource?.[3] ?? "").replace(/\\\\/g, "\\"),
  );

  it("TC-155 luật sfm-pat báo token 43 ký tự, không báo 42 ký tự hay tiền tố ngắn; luật mặc định bật", () => {
    expect(toml).toMatch(/useDefault\s*=\s*true/);
    const token = `sfm_pat_${randomBytes(32).toString("base64url")}`;
    expect(token.length).toBe(51);
    expect(pattern.test(token)).toBe(true);
    expect(pattern.test(token.slice(0, -1))).toBe(false);
    expect(pattern.test("sfm_pat_")).toBe(false);
    expect(pattern.test("sfm_pat_abc")).toBe(false);
  });

  it("TC-156 không có token literal trong repo (kể cả test, docs, Postman)", () => {
    const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    })
      .split("\n")
      .filter(Boolean)
      .filter(
        (f) =>
          !/\.(png|jpe?g|gif|ico|webp|woff2?|pdf|zip|lock)$/i.test(f) &&
          !f.endsWith("package-lock.json"),
      );
    const hits: string[] = [];
    const literal = /sfm_pat_[A-Za-z0-9_-]{43}/;
    for (const f of files) {
      const full = join(ROOT, f);
      try {
        if (statSync(full).size > 2_000_000) continue;
        if (literal.test(read(full))) hits.push(f);
      } catch {
        /* file đã xoá nhưng còn trong chỉ mục */
      }
    }
    expect(hits).toEqual([]);
  });
});

describe("cấu hình (TC-157, TC-158)", () => {
  it("TC-157 schema, migration, .env.example", () => {
    const schema = read(join(API, "prisma", "schema.prisma"));
    const model = /model McpToken \{[\s\S]*?\n\}/.exec(schema)?.[0] ?? "";
    expect(model).toMatch(/tokenHash\s+String\s+@unique[^\n]*@db\.Char\(64\)/);
    expect(model).toMatch(/@@index\(\[userId, revokedAt, expiresAt\]/);
    expect(model).not.toMatch(/\bFloat\b/);
    expect(model).not.toMatch(/\b(secret|rawToken|plainToken)\b/i);
    const migrations = join(API, "prisma", "migrations");
    const dir = readdirSync(migrations).find((d) => d.endsWith("_mcp_tokens"));
    expect(dir).toBeDefined();
    const sql = read(join(migrations, dir ?? "", "migration.sql"));
    expect(sql).toMatch(/UNIQUE INDEX[^\n]*token_hash/i);
    expect(sql).toMatch(/token_hash` CHAR\(64\)/i);
    expect(read(join(API, ".env.example"))).toMatch(/^MCP_ENABLED=false$/m);
  });

  it("TC-158 không dùng SDK Anthropic trong modules/mcp; SDK MCP ghim 1.32.2; express ^5.2.1", () => {
    for (const { file, text } of sources) {
      expect(text, file).not.toMatch(/@anthropic-ai\/sdk|ANTHROPIC_API_KEY/);
    }
    const pkg = JSON.parse(read(join(API, "package.json"))) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies["@modelcontextprotocol/sdk"]).toBe("1.32.2");
    expect(pkg.dependencies["express"]).toBe("^5.2.1");
  });
});

describe("thứ tự middleware (TC-159) và không dùng any (TC-162)", () => {
  it("TC-159 /api/me/mcp-tokens trước /api/me; /api/mcp đúng thứ tự", () => {
    const app = read(join(API, "src", "app.ts"));
    expect(app.indexOf('"/api/me/mcp-tokens"')).toBeGreaterThan(-1);
    expect(app.indexOf('"/api/me/mcp-tokens"')).toBeLessThan(
      app.indexOf('app.use("/api/me", meRouter)'),
    );
    const routes = read(join(MCP_DIR, "mcp.routes.ts"));
    const order = [
      "noStore",
      "mcpGate",
      "mcpPostOnly",
      "badTokenGuard",
      "mcpAuth",
      "tokenLimiter",
      "dailyQuota",
      "rejectBatch",
      "handle",
    ];
    const body = routes.slice(routes.indexOf("export const createMcpRouter"));
    let last = -1;
    for (const name of order) {
      const at = body.indexOf(name, last + 1);
      expect(at, name).toBeGreaterThan(last);
      last = at;
    }
    const tokens = read(join(MCP_DIR, "mcpTokens.routes.ts"));
    const code = tokens
      .split("\n")
      .filter((l) => !l.trim().startsWith("//"))
      .join("\n");
    expect(code.match(/requireAuth/g)?.length).toBe(2); // import + một lần router.use
    expect(tokens).toMatch(/validate\(createMcpTokenSchema\)/);
    expect(tokens).toMatch(/validate\(mcpTokenIdParamSchema, "params"\)/);
  });

  it("TC-162 không có any trong modules/mcp và tool MCP", () => {
    const toolDir = join(API, "src", "modules", "ai", "tools");
    const files = [
      ...sources.map((s) => s.text),
      ...readdirSync(toolDir)
        .filter((f) => f.startsWith("mcp-") && f.endsWith(".ts") && !f.includes(".test."))
        .map((f) => read(join(toolDir, f))),
    ];
    for (const text of files) expect(text).not.toMatch(/:\s*any\b|\bas any\b|<any>|any\[\]/);
  });
});

describe("effect của tool MCP (TC-205)", () => {
  it("bảng effect mong đợi khớp từng tool; chỉ tao_viec và cap_nhat_viec là write", () => {
    const expected: Record<string, "read" | "write"> = {
      tim_san: "read",
      gio_trong: "read",
      bao_gia: "read",
      chinh_sach: "read",
      don_cua_toi: "read",
      lich_san_hom_nay: "read",
      viec_cua_toi: "read",
      cap_nhat_viec: "write",
      lich_tong: "read",
      bao_cao_ngay: "read",
      danh_sach_viec: "read",
      danh_sach_nhan_vien: "read",
      tao_viec: "write",
    };
    expect(Object.fromEntries(MCP_TOOLS.map((t) => [t.name, t.effect]))).toEqual(expected);
  });
});
