// Mutation test của tasks (test-cases TC-133): áp lần lượt từng đột biến trong
// scripts/mutations-tasks.ts (trong bộ nhớ, qua vitest.mutate.config.mts), chạy các file test liên
// quan, ghi đột biến nào bị bắt. Cần MySQL test như test tích hợp. Chạy:
//   cd api && npx tsx scripts/mutate-tasks.ts [số đột biến ...]
import { runMutations } from "./mutationRunner";
import { MUTATIONS } from "./mutations-tasks";

runMutations(MUTATIONS, "tasks", process.argv.slice(2).map(Number));
