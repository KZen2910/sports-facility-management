import { IMPORT_FILE_EXTENSION, MAX_FILE_BYTES } from "./constants";
import { IMPORT_MESSAGES } from "./errors";

// Kiểm sớm ở trình duyệt trước khi gửi (design 5.1): đuôi .xlsx và ≤ 1 MB. Cùng câu với API; API vẫn là
// nơi kiểm chính (đọc ruột file, giải nén…). File 0 byte không có gì để nhập.

export type FileCheck = { ok: true } | { ok: false; message: string };

export function checkFile(file: { name: string; size: number }): FileCheck {
  if (!file.name.toLowerCase().endsWith(IMPORT_FILE_EXTENSION)) {
    return { ok: false, message: IMPORT_MESSAGES.notXlsx };
  }
  if (file.size === 0) return { ok: false, message: IMPORT_MESSAGES.empty };
  if (file.size > MAX_FILE_BYTES) return { ok: false, message: IMPORT_MESSAGES.tooLarge };
  return { ok: true };
}
