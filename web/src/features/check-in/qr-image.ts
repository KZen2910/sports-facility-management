// Ảnh QR tạo ngay trong trình duyệt từ chuỗi mã (thư viện qrcode, chỉ tải khi mở hộp thoại). Luôn nền
// trắng, nét đen, kể cả giao diện tối: máy quét cần tương phản đen trên trắng. Mức sửa lỗi M, lề 2 ô.

export const QR_COLORS = { dark: "#000000", light: "#ffffff" } as const;

export async function qrDataUrl(code: string, width = 512): Promise<string> {
  const QRCode = await import("qrcode");
  return QRCode.toDataURL(code, {
    errorCorrectionLevel: "M",
    margin: 2,
    width,
    color: QR_COLORS,
  });
}
