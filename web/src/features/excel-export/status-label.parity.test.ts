import { fileURLToPath, pathToFileURL } from "node:url";
import { apiParityReady } from "@/test/api-parity";
import { beforeAll, describe, expect, it } from "vitest";
import { BOOKING_STATUS } from "@/features/my-bookings/status";

// excel-export TC-L36: nhãn trạng thái trong file Excel (API) giống từng chữ nhãn trên web.

const path = fileURLToPath(new URL("../../../../api/src/lib/bookingStatus.ts", import.meta.url));
const enums = fileURLToPath(
  new URL("../../../../api/src/generated/prisma/enums.ts", import.meta.url),
);
const apiAvailable = apiParityReady([path, enums]);

describe.skipIf(!apiAvailable)("TC-L36 nhãn trạng thái web ↔ API", () => {
  let labels: Record<string, string>;
  beforeAll(async () => {
    const mod = (await import(/* @vite-ignore */ pathToFileURL(path).href)) as {
      BOOKING_STATUS_LABEL: Record<string, string>;
    };
    labels = mod.BOOKING_STATUS_LABEL;
  });

  it("giống từng chữ", () => {
    const web = Object.fromEntries(Object.entries(BOOKING_STATUS).map(([k, v]) => [k, v.label]));
    expect(labels).toEqual(web);
  });
});
