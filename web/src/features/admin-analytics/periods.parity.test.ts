import { fileURLToPath, pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { apiParityReady } from "@/test/api-parity";
import { autoGroup } from "./periods";

// admin-analytics TC-1221 (design 4.3): nạp analytics.periods.ts của API và so với periods.ts web trên
// cùng lưới ví dụ. Máy dev thiếu api/ thì bỏ qua; CI thì báo lỗi (apiParityReady).
// LƯU Ý: giả định API export đúng tên autoGroup như design 2.3 (buckets / previousPeriod / weekdayCounts
// chỉ có ở API: web nhận kết quả đã chia sẵn).

const periodsPath = fileURLToPath(
  new URL("../../../../api/src/modules/admin-analytics/analytics.periods.ts", import.meta.url),
);
const ready = apiParityReady([
  periodsPath,
  fileURLToPath(new URL("../../../../api/node_modules/zod", import.meta.url)),
]);

type ApiPeriods = { autoGroup: (days: number) => string };

let api: ApiPeriods;

describe.skipIf(!ready)("TC-1221 parity kỳ web ↔ API", () => {
  beforeAll(async () => {
    api = (await import(/* @vite-ignore */ pathToFileURL(periodsPath).href)) as ApiPeriods;
  });

  it("autoGroup", () => {
    for (const days of [1, 7, 31, 32, 92, 93, 200, 366]) {
      expect(autoGroup(days)).toBe(api.autoGroup(days));
    }
  });
});
