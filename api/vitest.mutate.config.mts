import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mts";
import { MUTATIONS, toLf } from "./scripts/mutations-tasks";

// Cấu hình chỉ dùng cho mutation test tasks (scripts/mutate-tasks.ts, TC-133): áp đột biến số
// MUTATION vào mã nguồn TRONG BỘ NHỚ khi Vite transform – không sửa file trên đĩa. Mã nguồn có thể
// là CRLF (Windows) còn đột biến viết bằng LF → chuẩn hoá cả hai (toLf) trước khi thay.
const mutation = MUTATIONS[Number(process.env["MUTATION"]) - 1];

const normalize = (p: string) => p.replaceAll("\\", "/").split("?")[0] ?? "";

export default mergeConfig(
  base,
  defineConfig({
    // Vitest 5 mặc định lưu module đã transform xuống đĩa (node_modules/.vitest-cache) và khoá cache
    // KHÔNG gồm biến MUTATION → phải tắt, nếu không đột biến trước lọt sang lần chạy sau.
    test: { fsModuleCache: false },
    plugins: [
      {
        name: "tasks-mutation",
        enforce: "pre",
        transform(code: string, id: string) {
          if (!mutation) return null;
          if (!mutation.replace.some((r) => normalize(id).endsWith(r.file))) return null;
          const source = toLf(code);
          let out = source;
          for (const r of mutation.replace) {
            if (normalize(id).endsWith(r.file)) out = out.replace(toLf(r.from), toLf(r.to));
          }
          return out === source ? null : { code: out, map: null };
        },
      },
    ],
  }),
);
