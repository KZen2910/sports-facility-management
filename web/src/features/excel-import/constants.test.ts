import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_COURT_ROWS,
  MAX_ERRORS,
  MAX_FILE_BYTES,
  MAX_PRICE_ROWS,
  PREVIEW_TTL_MINUTES,
} from "./constants";
import { IMPORT_MESSAGES } from "./errors";

// excel-import TC-K02: hằng số và câu của web khớp API (imports.messages.ts).

const apiSource = readFileSync(
  path.resolve(__dirname, "../../../../api/src/modules/admin-imports/imports.messages.ts"),
  "utf8",
);
const num = (name: string): number => {
  const match = new RegExp(`${name}:\\s*([^,\\n]+),`).exec(apiSource);
  if (!match) throw new Error(`Không thấy ${name} trong API`);
  return Function(`const MIB=1024*1024;return (${match[1].replace(/_/g, "")})`)() as number;
};

describe("excel-import TC-K02 parity với API", () => {
  it("giới hạn file, dòng, lỗi, hạn xem trước", () => {
    expect(MAX_FILE_BYTES).toBe(num("maxFileBytes"));
    expect(MAX_COURT_ROWS).toBe(num("maxCourtRows"));
    expect(MAX_PRICE_ROWS).toBe(num("maxPriceRows"));
    expect(MAX_ERRORS).toBe(num("maxErrors"));
    expect(PREVIEW_TTL_MINUTES * 60_000).toBe(num("previewTtlMs"));
  });

  it.each(
    Object.entries({
      notXlsx: IMPORT_MESSAGES.notXlsx,
      tooLarge: IMPORT_MESSAGES.tooLarge,
      unreadable: IMPORT_MESSAGES.unreadable,
      templateMismatch: IMPORT_MESSAGES.templateMismatch,
      empty: IMPORT_MESSAGES.empty,
      stale: IMPORT_MESSAGES.stale,
      expired: IMPORT_MESSAGES.expired,
      confirmInProgress: IMPORT_MESSAGES.confirmInProgress,
      readInProgress: IMPORT_MESSAGES.readInProgress,
      tooManyRequests: IMPORT_MESSAGES.tooManyRequests,
      demoReadonly: IMPORT_MESSAGES.demoReadonly,
    }),
  )("câu %s giống API", (_name, text) => {
    expect(apiSource).toContain(`"${text}"`);
  });

  it("câu quá nhiều dòng giống API (50 sân con, 2.000 khung giá)", () => {
    expect(IMPORT_MESSAGES.tooManyRows).toBe(
      "File có quá nhiều dòng (tối đa 50 sân con, 2.000 khung giá)",
    );
  });
});
