import { z } from "zod";
import { defineTool } from "./tool";

// goi_y_nut (TQ-6): bật nút "Gặp nhân viên" hoặc "Đăng nhập" trong câu trả lời. Không gọi dịch vụ nào.
const input = z.strictObject({
  loai: z
    .enum(["gap_nhan_vien", "dang_nhap"])
    .describe("gap_nhan_vien: nút Gặp nhân viên; dang_nhap: nút Đăng nhập"),
});

export const goiYNut = defineTool({
  name: "goi_y_nut",
  description:
    "Hiện nút cho người dùng: gap_nhan_vien khi họ muốn gặp người thật hoặc việc bot không làm được; " +
    "dang_nhap khi họ cần đăng nhập để xem đơn, đặt hoặc huỷ.",
  audience: "public",
  effect: "read",
  input,
  run: (args) =>
    Promise.resolve({
      data: { ok: true },
      effects: { action: args.loai === "gap_nhan_vien" ? "handoff" : "login" },
    }),
});
