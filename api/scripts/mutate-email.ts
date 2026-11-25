// Mutation test của email (test-cases email TC-110): áp lần lượt từng đột biến trong
// scripts/mutations-email.ts (trong bộ nhớ, qua vitest.mutate.config.mts với MUTATION_SET=email),
// chạy các file test liên quan, ghi đột biến nào bị bắt. Cần MySQL test như test tích hợp. Chạy:
//   cd api && npx tsx scripts/mutate-email.ts [số đột biến ...]
import { runMutations } from "./mutationRunner";
import { MUTATIONS } from "./mutations-email";

runMutations(MUTATIONS, "email", process.argv.slice(2).map(Number));
