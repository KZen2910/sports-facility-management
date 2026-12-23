import Link from "next/link";
import { LegalArticle, type LegalSection } from "@/features/legal/components/legal-article";
import { LEGAL_PAGES, legalMetadata } from "@/features/legal/pages";

// Chính sách bảo mật (bước 14, docs/plan.md 6.6). Trang công khai tĩnh: Server Component, không gọi
// API nên Next dựng sẵn lúc build. Nội dung mô tả đúng cách hệ thống đang làm (cookie httpOnly 7 ngày,
// email giao dịch, Sentry không gửi PII, log không ghi mật khẩu / token).

const PAGE = LEGAL_PAGES.privacy;

/** Khớp `NOTIFICATION_RETENTION_DAYS` ở API (notification-center Q3). */
const NOTIFICATION_RETENTION_DAYS = 30;

export const metadata = legalMetadata(PAGE);

const SECTIONS: LegalSection[] = [
  {
    id: "du-lieu-thu-thap",
    title: "Dữ liệu chúng tôi thu thập",
    content: (
      <ul>
        <li>
          <strong>Thông tin tài khoản:</strong> họ tên, email, số điện thoại (không bắt buộc) và mật
          khẩu. Mật khẩu chỉ được lưu dưới dạng băm (bcrypt), không ai xem được mật khẩu gốc.
        </li>
        <li>
          <strong>Lịch đặt sân:</strong> cụm sân, sân, ngày giờ chơi, giá, trạng thái đơn, chuỗi
          định kỳ, thời điểm huỷ và lý do huỷ (nếu sân huỷ hộ).
        </li>
        <li>
          <strong>Nội dung trò chuyện với nhân viên:</strong> tin bạn gửi và tin nhân viên trả lời
          khi dùng mục &ldquo;Gặp nhân viên&rdquo; (mục 5).
        </li>
        <li>
          <strong>Câu hỏi cho trợ lý AI:</strong> chỉ khi bạn gõ câu hỏi trong khung trò chuyện,
          được chuyển tới nhà cung cấp AI và không lưu trên máy chủ của chúng tôi (mục 6).
        </li>
        <li>
          <strong>Dữ liệu kỹ thuật:</strong> địa chỉ IP và thời điểm gửi yêu cầu, dùng tạm thời để
          giới hạn số lần đăng nhập, đăng ký, đặt sân (chống dò mật khẩu và spam).
        </li>
      </ul>
    ),
  },
  {
    id: "muc-dich",
    title: "Mục đích sử dụng",
    content: (
      <ul>
        <li>Tạo và quản lý tài khoản, đăng nhập.</li>
        <li>Nhận, xác nhận, huỷ đơn đặt sân và đặt định kỳ.</li>
        <li>
          Nhân viên sân xem họ tên, số điện thoại của khách có đơn trong ngày để check-in và liên hệ
          khi cần; quản lý xem lịch sử đặt để xử lý đơn.
        </li>
        <li>Gửi email giao dịch về đơn của bạn (mục 4).</li>
        <li>Phát hiện và sửa lỗi, bảo vệ hệ thống khỏi truy cập trái phép.</li>
      </ul>
    ),
  },
  {
    id: "cookie",
    title: "Cookie",
    content: (
      <>
        <p>
          Trang chỉ dùng <strong>một cookie phiên đăng nhập</strong>: đặt khi bạn đăng nhập, có cờ{" "}
          <code>httpOnly</code> (mã JavaScript trên trang không đọc được) và{" "}
          <code>SameSite=Lax</code>, hết hạn sau 7 ngày hoặc khi bạn đăng xuất.
        </p>
        <p>Không dùng cookie quảng cáo, không dùng công cụ theo dõi của bên thứ ba.</p>
      </>
    ),
  },
  {
    id: "email",
    title: "Email giao dịch",
    content: (
      <>
        <p>
          Hệ thống gửi email tới địa chỉ tài khoản của bạn khi đặt sân, đặt chuỗi định kỳ thành công
          và khi đơn bị huỷ (do bạn hoặc do sân huỷ hộ). Đây là email giao dịch, không phải email
          quảng cáo; chúng tôi không gửi bản tin hay chia sẻ email cho bên khác.
        </p>
        <p>
          Khi bạn dùng chức năng quên mật khẩu, chúng tôi dùng email của bạn để gửi mã đặt lại mật
          khẩu gồm 6 chữ số (có hiệu lực 10 phút) và một email báo khi mật khẩu đã được thay đổi. Mã
          chỉ được lưu dưới dạng đã mã hoá một chiều và bị xoá sau tối đa 24 giờ.
        </p>
      </>
    ),
  },
  {
    id: "tro-chuyen",
    title: "Trò chuyện với nhân viên",
    content: (
      <ul>
        <li>
          Nội dung trò chuyện được <strong>lưu 90 ngày</strong> kể từ khi cuộc trò chuyện kết thúc,
          sau đó bị xoá hẳn. Bạn xem lại được các cuộc đã kết thúc trong 30 ngày gần nhất.
        </li>
        <li>
          Chỉ <strong>nhân viên của cụm sân bạn nhắn tới và Quản lý</strong> xem được nội dung. Họ
          cũng thấy họ tên và số điện thoại của bạn trong cuộc trò chuyện.
        </li>
        <li>
          Vui lòng <strong>không gửi mật khẩu hoặc thông tin thanh toán</strong> (số thẻ, mã OTP)
          trong cuộc trò chuyện; nhân viên sẽ không bao giờ hỏi những thông tin này.
        </li>
      </ul>
    ),
  },
  {
    id: "tro-ly-ai",
    title: "Trợ lý AI Rái Cá",
    content: (
      <ul>
        <li>
          Khi bạn <strong>gõ câu hỏi</strong> cho trợ lý AI trong khung trò chuyện, câu hỏi (cùng
          tối đa 10 tin gần nhất của cuộc trò chuyện đó) được <strong>chuyển tới Anthropic</strong>,
          nhà cung cấp mô hình AI, để xử lý và trả lời. Chọn câu hỏi có sẵn trong menu thì không gửi
          đi đâu.
        </li>
        <li>
          Khi bạn đã đăng nhập và hỏi về đơn của mình, trợ lý chỉ lấy đơn của chính bạn để trả lời
          (sân, giờ, giá, trạng thái); không gửi email, số điện thoại hay mật khẩu.
        </li>
        <li>
          <strong>Máy chủ của chúng tôi không lưu nội dung</strong> câu hỏi và câu trả lời: hội
          thoại chỉ nằm trong tab trình duyệt của bạn (mất khi đóng tab hoặc đăng xuất). Nhật ký chỉ
          ghi số liệu kỹ thuật như tên công cụ, số token và chi phí, không ghi nội dung.
        </li>
        <li>
          Vui lòng <strong>không nhập mật khẩu hoặc thông tin thanh toán</strong> vào câu hỏi. Trợ
          lý AI có thể trả lời sai; đơn chỉ được đặt hoặc huỷ khi bạn bấm nút xác nhận trên thẻ.
        </li>
      </ul>
    ),
  },
  {
    id: "ket-noi-mcp",
    title: "Kết nối ứng dụng AI qua token (MCP)",
    content: (
      <ul>
        <li>
          Bạn có thể tạo <strong>token cá nhân</strong> trong trang Hồ sơ để cho ứng dụng AI bạn tự
          chọn (Claude, VS Code...) xem dữ liệu theo đúng quyền tài khoản của bạn. Dữ liệu lấy qua
          token <strong>được gửi tới ứng dụng AI đó</strong>, do bên cung cấp ứng dụng xử lý theo
          chính sách của họ.
        </li>
        <li>
          Máy chủ chỉ lưu bản băm của token, không lưu token gốc, và không ghi nội dung câu hỏi hay
          kết quả vào nhật ký. Bạn <strong>tự giữ bí mật token</strong>; nếu nghi bị lộ, hãy thu hồi
          ngay trong trang Hồ sơ. Đổi mật khẩu cũng thu hồi mọi token.
        </li>
      </ul>
    ),
  },
  {
    id: "theo-doi-loi",
    title: "Theo dõi lỗi và nhật ký hệ thống",
    content: (
      <>
        <p>
          Khi trang hoặc máy chủ gặp lỗi, thông tin kỹ thuật về lỗi (loại lỗi, trang đang mở, trình
          duyệt) có thể được gửi tới dịch vụ theo dõi lỗi <strong>Sentry</strong>. Chúng tôi tắt
          tính năng gửi thông tin cá nhân mặc định, không quay lại màn hình, đồng thời xoá cookie và
          tham số tìm kiếm trên đường dẫn trước khi gửi.
        </p>
        <p>
          Nhật ký máy chủ ghi các yêu cầu và lỗi để vận hành; không ghi mật khẩu, mã phiên đăng nhập
          hay nội dung cấu hình bí mật.
        </p>
      </>
    ),
  },
  {
    id: "thoi-gian-luu",
    title: "Thời gian lưu",
    content: (
      <ul>
        <li>
          Tài khoản và lịch sử đơn được lưu đến khi bạn yêu cầu xoá. Đơn đã huỷ không bị xoá ngay để
          giữ lịch sử.
        </li>
        <li>
          <strong>Thông báo trong web được giữ {NOTIFICATION_RETENTION_DAYS} ngày</strong> kể từ lúc
          tạo (chuông ở thanh trên cùng: đơn mới, đơn bị huỷ hoặc đổi lịch, công việc được giao),
          sau đó bị xoá tự động.
        </li>
        <li>Dữ liệu giới hạn số lần yêu cầu theo IP chỉ giữ trong bộ nhớ máy chủ, tối đa 1 giờ.</li>
        <li>
          Vì là bản demo, dữ liệu mẫu và tài khoản thử có thể được đặt lại định kỳ; dữ liệu khác có
          thể bị xoá khi dự án dừng chạy.
        </li>
      </ul>
    ),
  },
  {
    id: "quyen-cua-ban",
    title: "Quyền của bạn",
    content: (
      <ul>
        <li>
          Xem và sửa họ tên, số điện thoại, đổi mật khẩu trong trang{" "}
          <Link href="/account" className="font-medium text-primary underline underline-offset-4">
            Hồ sơ
          </Link>
          .
        </li>
        <li>Xem toàn bộ đơn của mình trong mục Đơn của tôi.</li>
        <li>Yêu cầu xoá tài khoản và dữ liệu liên quan qua kênh liên hệ ở mục 11.</li>
      </ul>
    ),
  },
  {
    id: "lien-he",
    title: "Liên hệ",
    content: (
      <p>
        Câu hỏi hoặc yêu cầu về dữ liệu cá nhân: vui lòng mở một issue trong kho mã nguồn GitHub của
        dự án (đường dẫn ghi trong README). Không gửi mật khẩu hay thông tin nhạy cảm trong issue.
      </p>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return <LegalArticle page={PAGE} sections={SECTIONS} />;
}
