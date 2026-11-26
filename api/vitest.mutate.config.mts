import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config.mts";
import { type Mutation, toLf } from "./scripts/mutation.types";
import { MUTATIONS as DASHBOARD_MUTATIONS } from "./scripts/mutations-dashboard";
import { MUTATIONS as EMAIL_MUTATIONS } from "./scripts/mutations-email";
import { MUTATIONS as TASK_MUTATIONS } from "./scripts/mutations-tasks";

// Cấu hình chỉ dùng cho mutation test:
//   - scripts/mutate-tasks.ts (tasks TC-133) chạy với MUTATION_SET=tasks
//   - scripts/mutate-email.ts (email TC-110) chạy với MUTATION_SET=email
//   - scripts/mutate-dashboard.ts (admin-dashboard TC-110) chạy với MUTATION_SET=dashboard
// Áp đột biến số MUTATION vào mã nguồn TRONG BỘ NHỚ khi Vite transform – không sửa file trên đĩa.
// Mã nguồn có thể là CRLF (Windows) còn đột biến viết bằng LF → chuẩn hoá cả hai (toLf) trước khi
// thay.
const SETS: Record<string, Mutation[]> = {
  tasks: TASK_MUTATIONS,
  email: EMAIL_MUTATIONS,
  dashboard: DASHBOARD_MUTATIONS,
};

const setName = process.env["MUTATION_SET"] ?? "";
const mutations = SETS[setName];
// Sai tên bộ thì dừng ngay: chạy nhầm bộ đột biến khác mà vẫn báo "bị bắt" là kết quả sai
if (!mutations) {
  throw new Error(
    `MUTATION_SET phải là một trong: ${Object.keys(SETS).join(", ")} (đang là "${setName}")`,
  );
}
const mutation = mutations[Number(process.env["MUTATION"]) - 1];

const normalize = (p: string) => p.replaceAll("\\", "/").split("?")[0] ?? "";

export default mergeConfig(
  base,
  defineConfig({
    // Vitest 5 mặc định lưu module đã transform xuống đĩa (node_modules/.vitest-cache) và khoá cache
    // KHÔNG gồm biến MUTATION → phải tắt, nếu không đột biến trước lọt sang lần chạy sau.
    test: { fsModuleCache: false },
    plugins: [
      {
        name: "apply-mutation",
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
