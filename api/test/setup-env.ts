// Chạy trước mỗi file test (vitest setupFiles), trước khi file test import app / config.
import { assertTestDatabaseUrl, loadTestEnv } from "./load-test-env";

loadTestEnv();
// Dừng ngay nếu cấu hình trỏ nhầm database dev / thật (tên phải kết thúc bằng "_test").
assertTestDatabaseUrl();
