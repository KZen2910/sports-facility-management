import Link from "next/link";
import { LegalArticle, type LegalSection } from "@/features/legal/components/legal-article";
import { LEGAL_PAGES, legalMetadata } from "@/features/legal/pages";

// Điều khoản sử dụng (bước 14, docs/plan.md 6.6). Trang công khai tĩnh, Server Component.

const PAGE = LEGAL_PAGES.terms;

export const metadata = legalMetadata(PAGE);

const linkClass = "font-medium text-primary underline underline-offset-4";

const SECTIONS: LegalSection[] = [
  {
    id: "pham-vi",
    title: "Phạm vi và tính chất bản demo",
    content: (
      <>
        <p>
          Trang web là dự án portfolio minh hoạ hệ thống đặt sân bóng đá mini, pickleball, cầu lông
          và quản lý công việc cho nhân viên sân. Cụm sân, sân, giá và đơn đặt là dữ liệu mẫu; đặt
          sân trên trang <strong>không</strong> giữ chỗ ở bất kỳ sân thật nào.
        </p>
        <p>Khi dùng trang, bạn đồng ý với các điều khoản dưới đây.</p>
      </>
    ),
  },
  {
    id: "tai-khoan",
    title: "Tài khoản",
    content: (
      <ul>
        <li>Mỗi người tự chịu trách nhiệm giữ bí mật mật khẩu của mình.</li>
        <li>
          Tài khoản thử (khách, nhân viên, quản lý) dùng chung cho mọi người xem demo: không lưu
          thông tin cá nhân thật vào các tài khoản này, một số thao tác bị giới hạn và dữ liệu có
          thể được đặt lại bất kỳ lúc nào.
        </li>
        <li>Tài khoản vi phạm điều khoản có thể bị ngừng hoạt động.</li>
      </ul>
    ),
  },
  {
    id: "dat-san",
    title: "Đặt sân",
    content: (
      <ul>
        <li>
          Đơn được xác nhận ngay khi đặt thành công; hệ thống chặn hai đơn trùng giờ trên cùng một
          sân.
        </li>
        <li>
          Giá hiển thị theo bảng giá tại thời điểm đặt và được giữ nguyên cho đơn đó. Bản demo không
          thanh toán online: thanh toán (nếu là sân thật) sẽ diễn ra tại sân.
        </li>
        <li>
          Huỷ đơn theo{" "}
          <Link href={LEGAL_PAGES.cancellation.href} className={linkClass}>
            Chính sách huỷ đơn
          </Link>
          .
        </li>
      </ul>
    ),
  },
  {
    id: "hanh-vi-bi-cam",
    title: "Hành vi bị cấm",
    content: (
      <ul>
        <li>Dò mật khẩu, tấn công, quét lỗ hổng hoặc làm quá tải hệ thống.</li>
        <li>Đặt sân hàng loạt để giữ chỗ không dùng, hoặc dùng công cụ tự động gửi yêu cầu.</li>
        <li>
          Nhập nội dung vi phạm pháp luật, xúc phạm người khác, hoặc thông tin cá nhân của người
          khác.
        </li>
      </ul>
    ),
  },
  {
    id: "trach-nhiem",
    title: "Giới hạn trách nhiệm",
    content: (
      <p>
        Trang được cung cấp &quot;như hiện có&quot; cho mục đích trình diễn, không cam kết chạy liên
        tục hay không có lỗi. Dự án không chịu trách nhiệm về thiệt hại phát sinh khi dùng trang như
        một dịch vụ đặt sân thật.
      </p>
    ),
  },
  {
    id: "du-lieu-ca-nhan",
    title: "Dữ liệu cá nhân",
    content: (
      <p>
        Cách thu thập và dùng dữ liệu được mô tả trong{" "}
        <Link href={LEGAL_PAGES.privacy.href} className={linkClass}>
          Chính sách bảo mật
        </Link>
        .
      </p>
    ),
  },
  {
    id: "thay-doi",
    title: "Thay đổi điều khoản",
    content: (
      <p>
        Điều khoản có thể được cập nhật khi dự án thay đổi; ngày cập nhật ghi ở đầu trang. Tiếp tục
        dùng trang sau khi cập nhật nghĩa là bạn đồng ý với nội dung mới.
      </p>
    ),
  },
];

export default function TermsPage() {
  return <LegalArticle page={PAGE} sections={SECTIONS} />;
}
