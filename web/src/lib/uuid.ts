/**
 * UUID v4 chữ thường dùng chung (chat: `clientMsgId`; luồng lưới: mã tab): UUID v4 chữ thường, API kiểm bằng z.uuid() và dùng để gửi lại
 * không tạo tin trùng (BR-11). `crypto.randomUUID` chỉ có trong bối cảnh an toàn (https / localhost);
 * ngoài đó dựng từ getRandomValues.
 */
export function newUuid(): string {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID().toLowerCase();
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
