import { z } from "zod";
import { POLICY_TOPICS, policyOf } from "../ai.policy";
import { defineTool } from "./tool";

// chinh_sach (design 2.4, BR-02): chữ dựng từ hằng số API (ai.policy.ts) + một liên kết trang chính sách.

const input = z.strictObject({
  chu_de: z
    .enum(POLICY_TOPICS)
    .describe("Chủ đề: huy_don, dat_san, dinh_ky, check_in_qr, thanh_toan, lien_he hoặc bao_mat"),
});

export const chinhSach = defineTool({
  name: "chinh_sach",
  description:
    "Lấy nội dung chính sách đang áp dụng (huỷ đơn, quy tắc đặt sân, đặt định kỳ, check-in QR, thanh toán, " +
    "liên hệ, bảo mật). Mọi câu trả lời về luật phải lấy từ đây.",
  audience: "public",
  effect: "read",
  input,
  run: (args) => {
    const policy = policyOf(args.chu_de);
    return Promise.resolve({
      data: { chu_de: args.chu_de, noi_dung: policy.text },
      effects: { links: [{ type: "path", href: policy.href, label: policy.label }] },
    });
  },
});
