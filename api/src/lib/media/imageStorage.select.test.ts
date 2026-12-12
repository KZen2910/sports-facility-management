import { describe, expect, it } from "vitest";
import { createImageStorage, testFakeStorage } from "./index";

// TC-717 (phần chọn lớp lưu): test luôn dùng bản giả; thiếu khoá → null; đủ khoá → Cloudinary
const keys = {
  CLOUDINARY_CLOUD_NAME: "demo",
  CLOUDINARY_API_KEY: "key",
  CLOUDINARY_API_SECRET: "secret",
};
const none = {
  CLOUDINARY_CLOUD_NAME: undefined,
  CLOUDINARY_API_KEY: undefined,
  CLOUDINARY_API_SECRET: undefined,
};

describe("createImageStorage", () => {
  it("NODE_ENV=test luôn dùng bản giả, kể cả khi có đủ khoá", () => {
    expect(createImageStorage({ NODE_ENV: "test", ...keys })).toBe(testFakeStorage);
    expect(createImageStorage({ NODE_ENV: "test", ...none })).toBe(testFakeStorage);
  });

  it("development / production: không có khoá → null, đủ khoá → Cloudinary, không bao giờ bản giả", () => {
    for (const NODE_ENV of ["development", "production"] as const) {
      expect(createImageStorage({ NODE_ENV, ...none })).toBeNull();
      const storage = createImageStorage({ NODE_ENV, ...keys });
      expect(storage?.provider).toBe("cloudinary");
    }
  });
});
