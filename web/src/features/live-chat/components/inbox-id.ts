/** Đoạn đường dẫn `/staff/inbox/<id>` → mã cuộc (số nguyên dương, tối đa 10 chữ số), sai dạng → null. */
export function parseInboxId(segment: string | null): number | null {
  if (segment === null) return null;
  return /^[1-9]\d{0,9}$/.test(segment) ? Number(segment) : null;
}
