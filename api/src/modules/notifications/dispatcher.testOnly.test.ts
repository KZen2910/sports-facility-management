import { describe, expect, it, vi } from "vitest";
import * as dispatcher from "./dispatcher";
import { createRecipientGuard } from "./recipientGuard";

// email TC-064 (unit): các hàm chỉ dành cho test ném lỗi khi NODE_ENV khác "test" (review code, Nên
// sửa 1) – gọi nhầm trong code chạy thật không được âm thầm đổi transport / guard / hàng đợi.

vi.mock("../../config/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../config/env")>();
  // vi.mock được đưa lên trước các import (hoisted). Không SMTP_HOST → email tắt (createMailer trả null, không mở mạng)
  return { env: { ...actual.env, NODE_ENV: "production", SMTP_HOST: undefined } };
});

describe("email TC-064 – hàm test có rào NODE_ENV=test", () => {
  it.each<[string, () => unknown]>([
    ["drain", () => dispatcher.drain()],
    ["getMemoryTransport", () => dispatcher.getMemoryTransport()],
    ["setTransportForTest", () => dispatcher.setTransportForTest(null)],
    [
      "setRecipientGuardForTest",
      () => dispatcher.setRecipientGuardForTest(createRecipientGuard({ nodeEnv: "test" })),
    ],
    ["resetNotificationsForTest", () => dispatcher.resetNotificationsForTest()],
  ])("%s ném lỗi khi NODE_ENV=production", async (name, call) => {
    // drain là async: lỗi có thể là promise bị reject
    await expect(Promise.resolve().then(call)).rejects.toThrow(
      `${name} chỉ dùng khi NODE_ENV=test`,
    );
  });
});
