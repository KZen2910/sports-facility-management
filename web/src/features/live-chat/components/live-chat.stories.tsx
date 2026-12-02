import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { fn } from "storybook/test";
import { InboxRow } from "./inbox-list";
import { Composer } from "./composer";
import { MessageBubble, PendingBubble } from "./message-bubble";
import { conversation, inboxItem, message, staffMessage } from "../fixtures";

// Chat với nhân viên (live-chat): bong bóng tin, ô nhập, dòng của Hộp thư. Chỉ component thuần (không gọi
// API); khung chat / Hộp thư đầy đủ cần dữ liệu từ máy chủ nên xem trên trang thật.

const meta = {
  title: "Chat với nhân viên/Tin nhắn",
  component: MessageBubble,
  parameters: { layout: "padded" },
  decorators: [
    (Story) => (
      <ol className="mx-auto flex max-w-sm flex-col gap-3 rounded-2xl border bg-popover p-3">
        <Story />
      </ol>
    ),
  ],
  args: {
    side: "customer",
    venueName: "Sân thể thao Ánh Dương",
    message: message(1, { text: "Sân tối nay còn trống không?" }),
    now: new Date("2026-12-01T05:00:00.000Z"),
  },
} satisfies Meta<typeof MessageBubble>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CuaKhach: Story = {};
export const CuaNhanVienXemBoiKhach: Story = {
  args: { message: staffMessage(2, { text: "Còn nhé bạn, 19h được không?" }) },
};
export const CuaQuanLy: Story = {
  args: {
    message: staffMessage(2, {
      text: "Mình là quản lý, mình hỗ trợ bạn nhé",
      sender: { name: "Hà", role: "ADMIN" },
    }),
  },
};
export const DaXem: Story = { args: { seen: true } };
export const TinKhacNgay: Story = {
  args: { message: message(1, { createdAt: "2026-11-28T11:30:00.000Z", text: "Tin hôm trước" }) },
};
export const TomTatDaHoiRaiCa: Story = {
  args: {
    message: message(1, { kind: "SUMMARY", text: "Cách đặt sân\nChính sách huỷ đơn\nLiên hệ" }),
  },
};
export const DongHeThong: Story = {
  args: {
    message: message(3, {
      kind: "SYSTEM",
      text: "",
      systemCode: "CLOSED_BY_STAFF",
      sender: null,
    }),
  },
};
/** Chữ nguyên văn: mã HTML không thành phần tử (BR-10). */
export const ChenMa: Story = {
  args: { message: message(1, { text: "<img src=x onerror=alert(1)> https://lua-dao.example" }) },
};
/** Phía nhân viên: tên đầy đủ người gửi, nhãn "Quản lý". */
export const PhiaNhanVien: Story = {
  args: {
    side: "staff",
    message: staffMessage(2, { sender: { id: 9, name: "Hà Quản Lý", role: "ADMIN" } }),
  },
};

export const DangGui: StoryObj = {
  render: () => (
    <PendingBubble
      pending={{ clientMsgId: "c1", text: "Tin đang gửi", createdAt: "x", failed: false }}
      onRetry={fn()}
    />
  ),
};
export const GuiLoiThuLai: StoryObj = {
  render: () => (
    <PendingBubble
      pending={{ clientMsgId: "c1", text: "Tin chưa gửi được", createdAt: "x", failed: true }}
      onRetry={fn()}
    />
  ),
};

export const OVaNhap: StoryObj = {
  name: "Ô nhập (ngoài giờ trực: Để lại lời nhắn)",
  decorators: [
    (Story) => (
      <div className="mx-auto max-w-sm rounded-2xl border">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <Composer label="Để lại lời nhắn" onSend={async () => ({ ok: true })} onTyping={fn()} />
  ),
};

export const DongHopThu: StoryObj = {
  name: "Hộp thư: dòng danh sách",
  decorators: [
    (Story) => (
      <ul className="mx-auto max-w-sm rounded-xl border">
        <Story />
      </ul>
    ),
  ],
  render: () => (
    <>
      <InboxRow item={inboxItem({ unread: 3, openedOffDuty: true })} selected={false} />
      <InboxRow
        item={inboxItem({
          id: 11,
          customer: { id: 6, name: "Lê Thị Bích" },
          lastMessage: {
            kind: "SYSTEM",
            text: "",
            systemCode: "CLOSED_BY_CUSTOMER",
            senderRole: "SYSTEM",
            createdAt: "2026-12-01T03:00:00.000Z",
          },
        })}
        selected
      />
    </>
  ),
};

void conversation;
