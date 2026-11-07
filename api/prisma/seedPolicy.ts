// Seed tạo 3 tài khoản demo với mật khẩu công khai trong README (Demo@12345).
// Chạy nhầm trên database production là tạo cửa sau cho cả quyền ADMIN, nên:
//   - production: từ chối, trừ khi chủ dự án đặt rõ ALLOW_DEMO_SEED=true (bản demo công khai)
//   - chỉ in mật khẩu demo ra console khi NODE_ENV=development (log CI / server không chứa mật khẩu)

export type SeedPolicy =
  { allowed: true; printPassword: boolean } | { allowed: false; reason: string };

export const seedPolicy = (env: Record<string, string | undefined>): SeedPolicy => {
  if (env["NODE_ENV"] === "production" && env["ALLOW_DEMO_SEED"] !== "true") {
    return {
      allowed: false,
      reason:
        "Không chạy seed dữ liệu demo khi NODE_ENV=production (tạo tài khoản ADMIN với mật khẩu công khai). " +
        "Chỉ khi đây là bản demo công khai, đặt ALLOW_DEMO_SEED=true rồi chạy lại.",
    };
  }
  return { allowed: true, printPassword: env["NODE_ENV"] === "development" };
};
