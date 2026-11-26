// Mutation test của trang tổng quan admin (test-cases admin-dashboard TC-110): áp lần lượt từng đột
// biến trong scripts/mutations-dashboard.ts (trong bộ nhớ, qua vitest.mutate.config.mts với
// MUTATION_SET=dashboard), chạy các file test liên quan, ghi đột biến nào bị bắt. Cần MySQL test như
// test tích hợp. Chạy:
//   cd api && npx tsx scripts/mutate-dashboard.ts [số đột biến ...]
import { runMutations } from "./mutationRunner";
import { MUTATIONS } from "./mutations-dashboard";

runMutations(MUTATIONS, "dashboard", process.argv.slice(2).map(Number));
