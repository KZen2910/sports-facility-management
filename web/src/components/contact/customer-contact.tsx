import { Mail, Phone } from "lucide-react";
import { displayPhone, phoneHref } from "@/lib/format";
import { cn } from "@/lib/utils";

// Số điện thoại / email khách trong bảng chi tiết đơn (staff-schedule, admin-bookings). API báo
// `contactMasked: true` khi người xem là tài khoản demo và khách là khách thật (admin-bookings 2.11,
// C-1): chuỗi đã che ("09******12", "n***@gmail.com") hiện nguyên văn, KHÔNG tạo link tel: / mailto:
// (gọi / gửi tới chuỗi có dấu * vô nghĩa), kèm chú thích nhỏ.

export const MASKED_CONTACT_NOTE = "Đã ẩn trên bản demo";

type Props = {
  value: string;
  masked: boolean;
  /** Class của link khi không che (màu, gạch chân, vùng chạm). */
  linkClassName: string;
};

function MaskedValue({ value }: { value: string }) {
  return (
    <span className="inline-flex flex-col">
      <span className="break-all">{value}</span>
      <span className="text-xs text-muted-foreground">{MASKED_CONTACT_NOTE}</span>
    </span>
  );
}

export function PhoneContact({ value, masked, linkClassName }: Props) {
  if (masked) return <MaskedValue value={value} />;
  return (
    <a href={phoneHref(value)} className={linkClassName}>
      <Phone className="size-4 shrink-0" aria-hidden="true" />
      {displayPhone(value, false)}
    </a>
  );
}

export function EmailContact({ value, masked, linkClassName }: Props) {
  if (masked) return <MaskedValue value={value} />;
  return (
    <a href={`mailto:${value}`} className={cn(linkClassName, "break-all")}>
      <Mail className="size-4 shrink-0" aria-hidden="true" />
      {value}
    </a>
  );
}
