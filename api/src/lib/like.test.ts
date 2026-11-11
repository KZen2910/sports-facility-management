import { describe, expect, it } from "vitest";
import { escapeLike } from "./like";

// TC-013 (phần unit): ký tự đại diện của LIKE được thoát, chữ thường giữ nguyên.
describe("escapeLike", () => {
  it.each([
    ["50%", "50\\%"],
    ["a_b", "a\\_b"],
    ["a\\b", "a\\\\b"],
    ["%_\\", "\\%\\_\\\\"],
    ["Bình Minh", "Bình Minh"],
  ])("%j → %j", (input, expected) => {
    expect(escapeLike(input)).toBe(expected);
  });
});
