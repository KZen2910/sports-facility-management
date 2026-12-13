// Câu thông báo của bước kiểm nội dung ảnh (lib/media). Đặt ở lib để lib không import ngược modules/;
// media.messages.ts (module media) import lại các câu này.
export const IMAGE_INSPECT_MESSAGES = {
  unsupportedType: "Chỉ nhận ảnh JPG, PNG hoặc WebP",
  dimensionsTooLarge: "Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh)",
  dimensionsTooSmall: "Ảnh quá nhỏ (tối thiểu 800×500 px)",
} as const;
