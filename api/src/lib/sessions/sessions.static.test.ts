import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// account-tabs TC-959 (ADR-0030, design 9.4.4): mọi nơi tăng `token_version` phải thu hồi cả dòng
// `sessions`. Thêm đường tăng tokenVersion mà quên → test đỏ.
const API = process.cwd();
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (name === "generated" || name === "node_modules") return [];
    return statSync(full).isDirectory() ? walk(full) : [full];
  });

const sources = [...walk(join(API, "src")), ...walk(join(API, "prisma"))].filter(
  (f) => f.endsWith(".ts") && !f.includes(".test.") && !f.includes("migrations"),
);

describe("tokenVersion ↔ revokeUserSessions", () => {
  const incrementing = sources.filter((f) =>
    /tokenVersion:\s*\{\s*increment/.test(readFileSync(f, "utf8")),
  );

  it("tìm thấy các đường tăng token_version đã biết", () => {
    const names = incrementing.map((f) => f.slice(resolve(API).length + 1).replaceAll("\\", "/"));
    expect(names).toEqual(
      expect.arrayContaining([
        "src/modules/auth/passwordReset.service.ts",
        "src/modules/me/me.service.ts",
        "src/modules/people/people.staff.service.ts",
        "src/modules/people/people.status.ts",
        "prisma/seed.ts",
      ]),
    );
  });

  it.each(incrementing.map((f) => [f.slice(resolve(API).length + 1).replaceAll("\\", "/"), f]))(
    "%s thu hồi phiên cùng lúc",
    (_name, file) => {
      const text = readFileSync(file ?? "", "utf8");
      // seed dùng prisma.session.updateMany (không import lib/hub vào bản build seed)
      expect(text).toMatch(/revokeUserSessions\(|session\.updateMany\(/);
    },
  );
});

describe("sid / IP / UA không vào log", () => {
  it("lib/sessions và middleware auth không truyền sid, UA, IP vào logger", () => {
    for (const file of sources.filter((f) => /lib[\\/]sessions|middlewares[\\/]auth\.ts/.test(f))) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/logger\.\w+\(([\s\S]*?)\);/g)) {
        expect(m[1], `${file}: ${m[0]}`).not.toMatch(
          /\b(sid|userAgent|ipPrefix|publicId|ip)\b\s*[,:}]/,
        );
      }
    }
  });
});
