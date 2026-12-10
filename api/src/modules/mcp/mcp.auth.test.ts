import { describe, expect, it } from "vitest";
import { bearerTokenOf, hashesMatch } from "./mcp.auth";

// TC-060: so sánh hash an toàn, không ném lỗi.
describe("hashesMatch (TC-060)", () => {
  const computed = Buffer.alloc(32, 7);
  const hex = computed.toString("hex");
  it("khớp → true; khác nội dung → false", () => {
    expect(hashesMatch(hex, computed)).toBe(true);
    expect(hashesMatch("0".repeat(64), computed)).toBe(false);
  });
  it("khác độ dài / không phải hex → false, không ném", () => {
    for (const bad of ["", "abc", `${hex}00`, "z".repeat(64), hex.slice(0, 62)]) {
      expect(() => hashesMatch(bad, computed)).not.toThrow();
      expect(hashesMatch(bad, computed)).toBe(false);
    }
  });
});

describe("bearerTokenOf", () => {
  const tok = `sfm_pat_${"a".repeat(43)}`;
  const mk = (value: string) => ({
    headers: { authorization: value },
    rawHeaders: ["Authorization", value],
  });
  it("scheme không phân biệt hoa thường, token thì có", () => {
    expect(bearerTokenOf(mk(`bearer ${tok}`))).toBe(tok);
    expect(bearerTokenOf(mk(`BEARER ${tok}`))).toBe(tok);
    expect(bearerTokenOf(mk(`Bearer ${tok.toUpperCase()}`))).toBeNull();
    expect(bearerTokenOf(mk(`Basic ${tok}`))).toBeNull();
    expect(bearerTokenOf(mk(`Bearer  ${tok}`))).toBeNull();
  });
  it("hai header Authorization → null", () => {
    expect(
      bearerTokenOf({
        headers: { authorization: `Bearer ${tok}` },
        rawHeaders: ["Authorization", `Bearer ${tok}`, "authorization", `Bearer ${tok}`],
      }),
    ).toBeNull();
  });
});
