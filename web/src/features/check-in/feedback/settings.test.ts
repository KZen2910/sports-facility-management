import { describe, expect, it } from "vitest";
import { DEFAULT_FEEDBACK, FEEDBACK_STORAGE_KEY, parseFeedback } from "./settings";

// ui-polish-2 TC-1353 (AC-04.3, BR-07)
describe("parseFeedback", () => {
  it("mặc định: rung bật, tiếng tắt; khoá lưu cố định", () => {
    expect(DEFAULT_FEEDBACK).toEqual({ sound: false, vibrate: true });
    expect(FEEDBACK_STORAGE_KEY).toBe("sfc-scan-feedback");
  });

  it.each([null, undefined, "", "{hỏng", "123", "null", "[]", '{"sound":"yes"}', '{"vibrate":1}'])(
    "hỏng / lạ %j → mặc định",
    (raw) => {
      expect(parseFeedback(raw)).toEqual(DEFAULT_FEEDBACK);
    },
  );

  it("hợp lệ thì giữ; thiếu trường lấy mặc định của trường đó", () => {
    expect(parseFeedback('{"sound":true,"vibrate":false}')).toEqual({
      sound: true,
      vibrate: false,
    });
    expect(parseFeedback('{"sound":true}')).toEqual({ sound: true, vibrate: true });
    expect(parseFeedback('{"vibrate":false}')).toEqual({ sound: false, vibrate: false });
  });
});
