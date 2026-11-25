import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mts";
import { MUTATIONS } from "./scripts/mutations-tasks";

// Cấu hình chỉ dùng cho mutation test tasks (scripts/mutate-tasks.ts, TC-133): áp đột biến số
// MUTATION vào mã nguồn TRONG BỘ NHỚ khi Vite transform – không sửa file trên đĩa.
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
          let out = code;
          for (const r of mutation.replace) {
            if (normalize(id).endsWith(r.file)) out = out.replace(r.from, r.to);
          }
          return out === code ? null : { code: out, map: null };
        },
      },
    ],
  }),
);
