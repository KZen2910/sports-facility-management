import { LegalArticle, type LegalSection } from "@/features/legal/components/legal-article";
import { LEGAL_PAGES, legalMetadata } from "@/features/legal/pages";

// Chính sách huỷ đơn (bước 14, docs/plan.md 6.6). Nội dung khớp quy tắc đã cài đặt: khách huỷ trước
// 24 giờ (my-account BR-06), huỷ cả chuỗi (recurring-booking BR-12), Quản lý huỷ hộ có lý do
// (admin-bookings BR-06), email báo huỷ (email BR-01). Trang công khai tĩnh, Server Component.

const PAGE = LEGAL_PAGES.cancellation;

export const metadata = legalMetadata(PAGE);

const SECTIONS: LegalSection[] = [
  {
    id: "khach-huy",
    title: "Khách tự huỷ đơn",
    content: (
      <ul>
        <li>
          Bạn huỷ được đơn của mình trong mục Đơn của tôi khi còn{" "}
          <strong>ít nhất 24 giờ trước giờ bắt đầu chơi</strong> (tính theo giờ Việt Nam). Ví dụ:
          đơn 18:00 ngày 28/11 huỷ được đến 18:00 ngày 27/11.
        </li>
        <li>
          Trong vòng 24 giờ trước giờ chơi, đơn đã check-in hoặc đã qua thì không tự huỷ được; vui
          lòng liên hệ sân.
        </li>
        <li>Huỷ xong, khung giờ được mở lại ngay cho người khác đặt.</li>
      </ul>
    ),
  },
  {
    id: "dinh-ky",
    title: "Đơn định kỳ hằng tuần",
    content: (
      <ul>
        <li>
          Mỗi buổi trong chuỗi là một đơn riêng: huỷ từng buổi theo đúng quy tắc 24 giờ ở mục 1.
        </li>
        <li>
          Chọn &quot;Huỷ cả chuỗi&quot; sẽ huỷ cùng lúc mọi buổi còn cách giờ chơi ít nhất 24 giờ.
          Buổi trong 24 giờ tới, buổi đã check-in và buổi đã qua được giữ nguyên.
        </li>
      </ul>
    ),
  },
  {
    id: "san-huy-ho",
    title: "Sân huỷ hộ",
    content: (
      <ul>
        <li>
          Quản lý sân có thể huỷ đơn thay bạn (kể cả trong 24 giờ trước giờ chơi), ví dụ khi sân
          hỏng hoặc mất điện, và <strong>bắt buộc ghi lý do</strong>.
        </li>
        <li>Lý do huỷ hiện trong mục Đơn của tôi.</li>
      </ul>
    ),
  },
  {
    id: "thong-bao",
    title: "Thông báo khi huỷ",
    content: (
      <p>
        Mỗi lần huỷ thành công (bạn tự huỷ hoặc sân huỷ hộ), hệ thống gửi một email báo huỷ tới địa
        chỉ email tài khoản của bạn. Huỷ cả chuỗi chỉ gửi một email tổng hợp.
      </p>
    ),
  },
  {
    id: "thanh-toan",
    title: "Thanh toán và hoàn tiền",
    content: (
      <p>
        Bản demo <strong>không có thanh toán online</strong> và không thu phí huỷ. Vì không thu tiền
        trước nên không phát sinh hoàn tiền; với sân thật, việc thanh toán diễn ra tại sân.
      </p>
    ),
  },
];

export default function CancellationPolicyPage() {
  return <LegalArticle page={PAGE} sections={SECTIONS} />;
}
