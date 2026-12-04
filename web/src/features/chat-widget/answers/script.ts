import { MAX_DAYS_AHEAD } from "@/features/browse/dates";
import {
  ACTIVE_RECURRING_LIMIT,
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  RECURRING_MAX_WEEKS,
  RECURRING_MIN_WEEKS,
  SLOT_MINUTES,
} from "@/features/booking/constants";
import type { TourId } from "@/features/guided-tours/config";
import { CANCEL_MIN_HOURS, MASCOT_NAME } from "../config";
import type { Audience, Intent } from "./types";

// FILE DỮ LIỆU DUY NHẤT của kịch bản bot (BR-06): sửa nội dung chỉ ở đây. Số trong câu trả lời ghép
// từ hằng số đang chạy của đặt sân / đặt định kỳ, nên đổi quy tắc ở hằng số thì câu trả lời đổi theo.
// Chính sách đổi thì sửa file này cùng trang /chinh-sach-huy-don (script.test.ts so số 24 giờ).

const hours = (minutes: number) => String(minutes / 60).replace(".", ",");
/** Đặt định kỳ: ngày bắt đầu trong 14 ngày = hôm nay + MAX_DAYS_AHEAD. */
const RECURRING_START_DAYS = MAX_DAYS_AHEAD + 1;

const ALL: readonly Audience[] = ["guest", "CUSTOMER", "STAFF", "ADMIN"];
const STAFF_ONLY: readonly Audience[] = ["STAFF"];
const ADMIN_ONLY: readonly Audience[] = ["ADMIN"];

export const MORE_PROMPT = "Bạn muốn hỏi thêm gì không?";
export const FALLBACK_TEXT = "Rái Cá chưa hiểu câu này. Bạn chọn một câu bên dưới nhé";
export const GREETING_SUFFIX = `mình là ${MASCOT_NAME}! Bạn cần mình giúp gì nào?`;

const HOW_TO_BOOK = {
  answer: [
    "Để đặt sân bạn làm như sau:",
    "1. Vào trang Tìm sân và chọn cụm sân bạn thích.",
    `2. Chọn ngày (từ hôm nay đến ${MAX_DAYS_AHEAD} ngày tới) và một khung giờ trống trên lưới giờ.`,
    `3. Chọn thời lượng từ ${hours(MIN_DURATION_MINUTES)} đến ${hours(MAX_DURATION_MINUTES)} giờ, theo mốc ${SLOT_MINUTES} phút.`,
    "4. Đăng nhập (nếu chưa) rồi bấm Xác nhận đặt sân.",
    "Bạn thanh toán tại sân, không cần trả tiền online.",
  ].join("\n"),
  links: [{ label: "Tìm cụm sân", href: "/venues" }],
} as const;

const QR_STAFF_CONTENT = {
  answer:
    "Khách đưa mã QR từ mục Đơn của tôi hoặc từ email xác nhận. Bạn mở trang Quét mã check-in và hướng camera vào mã.\n\nNếu camera hỏng hoặc thiếu sáng, dùng ô nhập mã tay: nhập mã chữ nằm dưới ảnh QR của khách.",
  links: [{ label: "Mở trang quét mã", href: "/staff/scan" }],
} as const;

const STAFF_INBOX_CONTENT = {
  answer: "Bạn đang dùng tài khoản nhân viên. Tin nhắn của khách nằm ở Hộp thư",
  links: [{ label: "Mở Hộp thư", href: "/staff/inbox" }],
} as const;
/**
 * Khách đã đăng nhập (CUSTOMER) có thêm nút "Xem hướng dẫn từng bước" trỏ bài `tour`; vai trò khác
 * giữ nội dung gốc (không có nút, vì bài không thuộc vai trò đó, guided-tours BR-03).
 */
export function withCustomerTour(intent: Intent, tour: TourId): Intent {
  return {
    ...intent,
    variants: {
      ...intent.variants,
      // Giữ variant Khách có sẵn (nếu có), chỉ thêm bài
      CUSTOMER: {
        ...(intent.variants?.CUSTOMER ?? { answer: intent.answer, links: intent.links }),
        tour,
      },
    },
  };
}

/** Thứ tự mảng = thứ tự menu và thứ tự ưu tiên khi hoà điểm: mục riêng của vai trò đứng trước. */
export const INTENTS: readonly Intent[] = [
  {
    id: "staff-scan",
    label: "Quét mã QR check-in",
    audiences: STAFF_ONLY,
    keywords: [
      "quét mã",
      "quét qr",
      "quét",
      "qr",
      "mã qr",
      "check-in",
      "check in",
      "camera",
      "nhập mã tay",
    ],
    mood: "happy",
    answer:
      "Mở trang Quét mã check-in, cho camera hướng vào mã QR của khách.\n\nNếu camera hỏng hoặc thiếu sáng, dùng ô nhập mã tay: nhập mã chữ nằm dưới ảnh QR của khách.",
    links: [{ label: "Mở trang quét mã", href: "/staff/scan" }],
    tour: "staff-scan",
  },
  {
    id: "staff-tasks",
    label: "Việc của tôi",
    audiences: STAFF_ONLY,
    keywords: ["việc của tôi", "công việc", "việc", "nhiệm vụ", "task", "được giao"],
    mood: "happy",
    answer:
      "Trang Việc của tôi liệt kê các công việc được giao cho bạn (dọn sân, sửa lưới, chuẩn bị bóng…). Mở một việc để xem chi tiết và cập nhật trạng thái khi bắt đầu hoặc làm xong.",
    links: [{ label: "Mở Việc của tôi", href: "/staff/tasks" }],
    tour: "staff-tasks",
  },
  {
    id: "admin-pricing",
    label: "Sửa bảng giá",
    audiences: ADMIN_ONLY,
    keywords: ["sửa bảng giá", "bảng giá", "sửa giá", "đổi giá", "giá sân"],
    mood: "happy",
    answer:
      "Trang Bảng giá cho bạn xem và sửa giá theo sân, ngày trong tuần và khung giờ (giờ thường, giờ cao điểm, cuối tuần).",
    links: [{ label: "Mở Bảng giá", href: "/admin/pricing" }],
    tour: "admin-pricing",
  },
  {
    id: "admin-kanban",
    label: "Giao việc trên Kanban",
    audiences: ADMIN_ONLY,
    keywords: ["giao việc", "kanban", "công việc", "bảng việc", "giao task"],
    mood: "happy",
    answer:
      "Trang Công việc là bảng Kanban có 4 cột: Mới, Đã giao, Đang làm, Xong. Tạo việc, giao cho nhân viên, rồi kéo thẻ giữa các cột để đổi trạng thái.",
    links: [{ label: "Mở bảng Kanban", href: "/admin/tasks" }],
    tour: "admin-tasks",
  },
  {
    id: "how-to-book",
    label: "Cách đặt sân",
    audiences: ALL,
    keywords: [
      "cách đặt sân",
      "đặt sân",
      "cách đặt",
      "đặt lịch",
      "đặt chỗ",
      "thuê sân",
      "book sân",
    ],
    mood: "happy",
    ...HOW_TO_BOOK,
    // Nút "Xem hướng dẫn từng bước" chỉ cho người có bài tương ứng (guided-tours BR-03)
    variants: {
      guest: { ...HOW_TO_BOOK, tour: "browse-guest" },
      CUSTOMER: { ...HOW_TO_BOOK, tour: "book-once" },
    },
  },
  withCustomerTour(
    {
      id: "recurring",
      label: "Đặt định kỳ",
      audiences: ALL,
      keywords: [
        "định kỳ",
        "hằng tuần",
        "hàng tuần",
        "mỗi tuần",
        "đặt sân hằng tuần",
        "đặt cố định",
        "lặp lại",
        "nhiều tuần",
      ],
      mood: "happy",
      answer: [
        "Đặt định kỳ giúp bạn giữ cùng một khung giờ mỗi tuần.",
        '- Ở trang đặt sân, chọn "Định kỳ hằng tuần".',
        `- Chọn từ ${RECURRING_MIN_WEEKS} đến ${RECURRING_MAX_WEEKS} tuần; ngày bắt đầu trong ${RECURRING_START_DAYS} ngày tới.`,
        "- Nếu có buổi trùng giờ với người khác, hệ thống không tạo buổi nào; bạn đổi giờ hoặc số tuần rồi thử lại.",
        `- Mỗi người có tối đa ${ACTIVE_RECURRING_LIMIT} chuỗi đang hoạt động.`,
      ].join("\n"),
      links: [{ label: "Tìm cụm sân", href: "/venues" }],
    },
    "book-recurring",
  ),
  withCustomerTour(
    {
      id: "cancel-policy",
      label: "Chính sách huỷ đơn",
      audiences: ALL,
      keywords: [
        "huỷ đơn",
        "huỷ sân",
        "huỷ chuỗi",
        "huỷ buổi",
        "chính sách huỷ",
        "phí huỷ",
        "hoàn tiền",
      ],
      mood: "happy",
      answer: [
        `Bạn huỷ được khi còn ít nhất ${CANCEL_MIN_HOURS} giờ trước giờ chơi (theo giờ Việt Nam), ngay trong mục Đơn của tôi.`,
        'Đơn định kỳ: huỷ từng buổi hoặc bấm "Huỷ cả chuỗi".',
        "Nếu cần, sân có thể huỷ hộ bạn và ghi rõ lý do.",
        "Không thu phí huỷ, và hiện chưa có thanh toán online.",
      ].join("\n\n"),
      links: [
        { label: "Xem chính sách huỷ đơn", href: "/chinh-sach-huy-don" },
        { label: "Mở Đơn của tôi", href: "/account/bookings" },
      ],
    },
    "cancel-booking",
  ),
  withCustomerTour(
    {
      id: "check-in-qr",
      label: "Mã QR check-in",
      audiences: ALL,
      keywords: [
        "mã qr",
        "qr",
        "check-in",
        "check in",
        "checkin",
        "quét",
        "mã check-in",
        "vào sân",
      ],
      mood: "happy",
      answer:
        'Khi đơn đã được xác nhận, bạn vào Đơn của tôi và bấm nút "Mã check-in" để hiện mã QR (ảnh QR cũng có trong email xác nhận đặt sân).\n\nĐưa mã cho nhân viên quét khi đến sân. Mã hết hạn sau giờ kết thúc của đơn. Nếu máy quét lỗi, bạn đọc mã chữ dưới ảnh QR cho nhân viên.',
      links: [{ label: "Mở Đơn của tôi", href: "/account/bookings" }],
      variants: { STAFF: QR_STAFF_CONTENT, ADMIN: QR_STAFF_CONTENT },
    },
    "checkin-qr",
  ),
  {
    id: "hours-price",
    label: "Giờ mở cửa và giá",
    audiences: ALL,
    keywords: ["giờ mở cửa", "mở cửa", "giá", "bảng giá", "bao nhiêu", "giá tiền", "giờ cao điểm"],
    mood: "happy",
    answer:
      "Giờ mở cửa và giá khác nhau theo từng cụm sân và từng khung giờ (giờ thường, giờ cao điểm, cuối tuần). Bạn xem trên trang của cụm sân bạn quan tâm; giá được tính theo thời lượng bạn chọn.",
    links: [{ label: "Tìm cụm sân", href: "/venues" }],
  },
  {
    id: "contact",
    label: "Liên hệ",
    audiences: ALL,
    keywords: ["liên hệ", "hotline", "số điện thoại", "điện thoại", "email", "địa chỉ", "góp ý"],
    mood: "happy",
    answer:
      "Địa chỉ và giờ mở cửa bạn xem trên trang từng cụm sân. Góp ý hoặc hỏi về dữ liệu cá nhân, bạn xem mục Liên hệ trong Chính sách bảo mật.",
    links: [
      { label: "Tìm cụm sân", href: "/venues" },
      { label: "Mục Liên hệ", href: "/chinh-sach-bao-mat#lien-he" },
    ],
  },
  {
    id: "tours",
    label: "Hướng dẫn sử dụng",
    audiences: ALL,
    keywords: [
      "hướng dẫn",
      "hướng dẫn sử dụng",
      "chỉ tôi",
      "chỉ cách",
      "xem hướng dẫn",
      "bài hướng dẫn",
    ],
    mood: "happy",
    answer:
      "Rái Cá sẽ chỉ bạn từng bước trên chính màn hình của web. Bấm nút bên dưới để chọn bài hướng dẫn phù hợp.",
    action: "tours",
  },
  {
    id: "talk-to-staff",
    label: "Gặp nhân viên",
    audiences: ALL,
    keywords: [
      "gặp nhân viên",
      "nhân viên",
      "chat với nhân viên",
      "hỗ trợ",
      "tư vấn",
      "người thật",
    ],
    mood: "happy",
    // Khách đã đăng nhập: nút chuyển sang chế độ nhân viên (live-chat BR-01). Người chưa đăng nhập và nhân
    // viên / Quản lý nhận câu riêng (variants), không gửi gì lên máy chủ (AC-01.1, AC-01.3).
    answer:
      "Mình sẽ chuyển bạn sang nhân viên sân nhé. Bấm nút bên dưới để chọn cụm sân và gửi tin nhắn.",
    action: "handoff",
    variants: {
      guest: {
        answer: "Bạn cần đăng nhập để chat với nhân viên sân",
        action: "login",
      },
      STAFF: STAFF_INBOX_CONTENT,
      ADMIN: STAFF_INBOX_CONTENT,
    },
  },
];
