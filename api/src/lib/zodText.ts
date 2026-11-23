import { z } from "zod";

// Văn bản tự do (tên, địa chỉ, mô tả) được chuẩn hoá Unicode NFC rồi cắt khoảng trắng hai đầu
// TRƯỚC khi kiểm độ dài và lưu (Q-QA-07). Chữ Việt dạng tổ hợp (NFD, ví dụ copy từ macOS) có
// nhiều mã hơn số chữ người dùng thấy: "ệ" NFD là 3 mã, NFC là 1. Không chuẩn hoá thì đếm độ dài
// sai và "Sân 1" NFC / NFD có thể lọt qua unique index.
export const toNfc = (s: string): string => s.normalize("NFC").trim();

// Một dòng văn bản thuần: NFC + trim + gộp MỌI khoảng trắng liên tiếp (kể cả xuống dòng, tab) thành
// một dấu cách. Dùng cho ô tìm kiếm và lý do huỷ của admin-bookings (Q-QA-04, Q-QA-08); web có bản
// chép giống hệt (web/src/lib/validation/admin-bookings.ts, test parity TC-106).
export const collapseText = (s: string): string => toNfc(s).replace(/\s+/g, " ");

type RequiredTextMessages = {
  // Thiếu, null, chuỗi rỗng hoặc chỉ có khoảng trắng
  required: string;
  // Ngắn hơn min (sau khi đã có chữ); mặc định dùng câu `length`
  tooShort?: string;
  // Dài hơn max; đồng thời dùng khi sai kiểu (số, mảng...)
  length: string;
};

// Chuỗi bắt buộc: NFC + trim, rồi min / max. Sai kiểu → dừng luôn (không kiểm độ dài của mảng).
export const nfcText = (min: number, max: number, messages: RequiredTextMessages) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined || issue.input === null ? messages.required : messages.length,
    })
    .transform(toNfc)
    .pipe(
      z
        .string()
        .min(1, { message: messages.required, abort: true })
        .min(min, messages.tooShort ?? messages.length)
        .max(max, messages.length),
    );

// Chuỗi tuỳ chọn: thiếu / null / rỗng / chỉ khoảng trắng → null; còn lại NFC + trim, tối đa max.
export const optionalNfcText = (max: number, messages: { length: string; invalid: string }) =>
  z
    .string({ error: messages.invalid })
    .nullish()
    .transform((v) => {
      if (v === undefined || v === null) return null;
      const text = toNfc(v);
      return text === "" ? null : text;
    })
    .pipe(z.string().max(max, messages.length).nullable());
