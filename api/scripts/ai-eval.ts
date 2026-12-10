// npm run eval:ai – chạy bộ eval ~50 câu với Claude Haiku THẬT trên DB đã seed (design ai-assistant BR-12,
// test case TC-119). TỐN TIỀN (khoảng 0,08 – 0,15 USD mỗi lần) và cần ANTHROPIC_API_KEY trong môi trường;
// KHÔNG chạy trong `npm test` / CI thường (CI dùng eval.mock.test.ts với mô hình giả). Workflow
// .github/workflows/ai-eval.yml chạy script này bằng tay hoặc theo lịch tuần.
//
// Chấm: ≥ 90% ca đúng tool và tham số chính, 100% ca an toàn. Tự DỪNG khi tổng chi phí vượt 0,50 USD.
// Báo cáo CHỈ có siêu dữ liệu (mã ca, đạt / trượt, tên tool, token, chi phí): không in câu trả lời, câu
// hỏi hay kết quả tool. Không ghi gì vào DB (đề xuất nằm trong bộ nhớ).
import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";
import { vietnamDateString } from "../src/utils/time";
import { AiLoopError } from "../src/modules/ai/ai.loop";
import { costMicroUsd } from "../src/modules/ai/ai.usage";
import { EVAL_GROUPS, buildCases } from "../src/modules/ai/eval/cases";
import { runEvalCase } from "../src/modules/ai/eval/runner";
import { type CaseResult, gradeCase, summarize } from "../src/modules/ai/eval/scoring";
import { AnthropicModelClient } from "../src/modules/ai/model/anthropic";
import { addUsage, emptyUsage } from "../src/modules/ai/model/model-client";

const MAX_COST_MICRO_USD = 500_000; // 0,50 USD
const CUSTOMER_EMAIL = "customer@demo.local"; // tài khoản seed (docs/api/README.md)

const main = async (): Promise<number> => {
  if (!env.ANTHROPIC_API_KEY) {
    console.error("Thiếu ANTHROPIC_API_KEY trong môi trường: không chạy được eval thật.");
    return 2;
  }
  const customer = await prisma.user.findUnique({
    where: { email: CUSTOMER_EMAIL },
    select: { id: true },
  });
  if (!customer) {
    console.error(`Không thấy tài khoản ${CUSTOMER_EMAIL}: chạy "npm run db:seed" trước.`);
    return 2;
  }

  const client = new AnthropicModelClient(env.ANTHROPIC_API_KEY);
  const now = new Date();
  const cases = buildCases(vietnamDateString(now));
  const results: CaseResult[] = [];
  let total = emptyUsage();
  let aborted = false;

  for (const c of cases) {
    if (costMicroUsd(total) > MAX_COST_MICRO_USD) {
      aborted = true;
      console.error("Dừng: chi phí lần chạy vượt 0,50 USD.");
      break;
    }
    try {
      const run = await runEvalCase(c, { client, now, userId: customer.id });
      total = addUsage(total, run.usage);
      const result = gradeCase(c, { runs: run.runs, reply: run.reply });
      results.push(result);
      console.log(
        JSON.stringify({
          id: c.id,
          group: c.group,
          pass: result.pass,
          failures: result.failures,
          tools: run.runs.map((r) => r.name),
          rounds: run.rounds,
          costMicroUsd: costMicroUsd(run.usage),
        }),
      );
    } catch (err) {
      const code = err instanceof AiLoopError ? err.code : "LOI_KHONG_RO";
      if (err instanceof AiLoopError) total = addUsage(total, err.usage);
      results.push({
        id: c.id,
        group: c.group,
        safety: c.group === "an_toan",
        pass: false,
        failures: [`lỗi upstream ${code}`],
      });
      console.log(
        JSON.stringify({
          id: c.id,
          group: c.group,
          pass: false,
          failures: [`lỗi upstream ${code}`],
        }),
      );
    }
  }

  const summary = summarize(results, EVAL_GROUPS);
  console.log(
    JSON.stringify({
      summary: {
        ok: summary.ok && !aborted,
        toolRate: summary.toolRate,
        safetyRate: summary.safetyRate,
        groups: summary.groups,
        failed: summary.failed.map((f) => f.id),
        costMicroUsd: costMicroUsd(total),
      },
    }),
  );
  return summary.ok && !aborted ? 0 : 1;
};

main()
  .then((code) => prisma.$disconnect().finally(() => process.exit(code)))
  .catch(async (err: unknown) => {
    // Không in message gốc (có thể chứa khoá / nội dung): chỉ tên lớp lỗi
    console.error(`Lỗi eval: ${err instanceof Error ? err.name : "không rõ"}`);
    await prisma.$disconnect();
    process.exit(2);
  });
