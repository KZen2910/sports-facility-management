import "dotenv/config";
import { parseEnv } from "./envSchema";

// Đọc và kiểm tra biến môi trường một lần khi khởi động.
// Thiếu hoặc sai biến nào thì dừng app ngay, thay vì lỗi lúc đang chạy.
// Không in giá trị biến (có thể là bí mật), chỉ in tên biến và lý do.
const result = parseEnv(process.env);

if (!result.ok) {
  console.error("Biến môi trường không hợp lệ:");
  for (const error of result.errors) console.error(`  - ${error}`);
  process.exit(1);
}

export const env = result.env;
