// Kiểu và tiện ích dùng chung cho mutation test (tasks TC-133, email TC-110): mutationRunner.ts,
// vitest.mutate.config.mts và từng bộ đột biến (mutations-*.ts) đều import từ đây – bộ đột biến của
// chức năng này không phụ thuộc file của chức năng khác.

export type Mutation = {
  name: string;
  // Thay lần xuất hiện ĐẦU TIÊN của `from` bằng `to` trong `file` (đường dẫn tương đối thư mục api)
  replace: Array<{ file: string; from: string; to: string }>;
  // File test chạy cho đột biến này (đường dẫn tương đối thư mục api)
  tests: string[];
};

// Chuẩn hoá xuống dòng CRLF → LF trước khi so / thay (file trên đĩa Windows có thể là CRLF)
export const toLf = (text: string) => text.replace(/\r\n/g, "\n");
