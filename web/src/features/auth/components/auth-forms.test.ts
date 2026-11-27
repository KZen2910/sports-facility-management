import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Đọc mã nguồn (Vitest chạy môi trường node, chưa có jsdom). Form mới có ô mật khẩu thêm sau này
// cũng phải có method="post", để khi JS chưa chạy trình duyệt không gắn mật khẩu lên URL.

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

const tsxFiles = readdirSync(srcDir, { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => path.join(srcDir, file));

const read = (file: string) => readFileSync(file, "utf8");
const relative = (file: string) => path.relative(srcDir, file).replaceAll("\\", "/");

/** Thẻ mở `<form ...>` (có thể nhiều dòng). */
const formTags = (source: string) => source.match(/<form\b[^>]*>/g) ?? [];

const passwordForms = tsxFiles.filter(
  // PasswordField (components/form) là ô mật khẩu dùng type="password" bên trong
  (file) => formTags(read(file)).length > 0 && /type="password"|<PasswordField\b/.test(read(file)),
);

describe("Form có ô mật khẩu gửi bằng POST", () => {
  it("tìm thấy form đăng nhập và đăng ký", () => {
    const names = passwordForms.map(relative);
    expect(names).toContain("features/auth/components/login-form.tsx");
    expect(names).toContain("features/auth/components/register-form.tsx");
  });

  it.each(passwordForms.map((file) => [relative(file), file]))('%s có method="post"', (_, file) => {
    for (const tag of formTags(read(file))) {
      expect(tag).toMatch(/\bmethod="post"/);
    }
  });
});

describe("Vùng bấm 44px trên form đăng nhập, đăng ký", () => {
  const forms = ["login-form.tsx", "register-form.tsx"].map((name) =>
    read(path.join(srcDir, "features/auth/components", name)),
  );

  it.each([0, 1])("nút gửi dùng TOUCH_TARGET, link chuyển trang dùng TOUCH_MIN (form %i)", (i) => {
    const source = forms[i];
    expect(source).toMatch(/<Button type="submit"[^>]*className=\{TOUCH_TARGET\}/);
    expect(source).toMatch(/<Link[\s\S]*?TOUCH_MIN[\s\S]*?<\/Link>/);
  });
});
