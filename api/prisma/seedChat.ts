import type { PrismaClient } from "../src/generated/prisma/client";
import type { ChatSenderRole } from "../src/generated/prisma/enums";

// Dữ liệu mẫu chat với nhân viên (design live-chat 2.7, BR-19). Mỗi lần seed: xoá MỌI cuộc chat của
// tài khoản seed rồi tạo lại đúng 2 cuộc để Hộp thư demo không rỗng:
//   - 1 cuộc ĐANG MỞ: khach2@ ↔ cụm Ánh Dương (tóm tắt, 2 tin của khách, 1 trả lời của staff@;
//     tin khách cuối chưa đọc → huy hiệu "Hộp thư" = 1);
//   - 1 cuộc ĐÃ KẾT THÚC hôm qua của customer@ (khách này KHÔNG có cuộc mở, để người thử bấm
//     "Gặp nhân viên" là thấy bước chọn cụm).
// Cuộc của người dùng thật (không phải tài khoản seed) giữ nguyên.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type SeedMessage = {
  from: "SUMMARY" | "CUSTOMER" | "STAFF";
  body: string;
  at: Date;
};

export type SeedConversationPlan = {
  who: "khach2" | "customer";
  status: "OPEN" | "CLOSED";
  openedOffDuty: boolean;
  createdAt: Date;
  closedAt: Date | null;
  messages: SeedMessage[];
  // Mã tin SYSTEM đóng cuộc (cuộc CLOSED)
  closeCode: string | null;
};

export const planChatSeed = (now: Date): SeedConversationPlan[] => {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  return [
    {
      who: "khach2",
      status: "OPEN",
      openedOffDuty: false,
      createdAt: ago(25 * MINUTE),
      closedAt: null,
      closeCode: null,
      messages: [
        {
          from: "SUMMARY",
          body: "Giá thuê sân bóng 2 buổi tối?\nCó cho đặt định kỳ không?",
          at: ago(25 * MINUTE),
        },
        {
          from: "CUSTOMER",
          body: "Chào bạn, mình muốn đặt sân bóng 2 tối thứ Ba hằng tuần.",
          at: ago(25 * MINUTE),
        },
        {
          from: "STAFF",
          body: "Chào bạn, bên mình có đặt định kỳ từ 2 đến 12 tuần ạ. Bạn đặt ở mục Đặt sân nhé.",
          at: ago(18 * MINUTE),
        },
        {
          from: "CUSTOMER",
          body: "Cảm ơn bạn, mình đặt thử rồi báo lại nhé.",
          at: ago(5 * MINUTE),
        },
      ],
    },
    {
      who: "customer",
      status: "CLOSED",
      openedOffDuty: false,
      createdAt: ago(26 * HOUR),
      closedAt: ago(20 * HOUR),
      closeCode: "CLOSED_BY_STAFF",
      messages: [
        { from: "CUSTOMER", body: "Sân có cho mang đồ ăn vào không ạ?", at: ago(26 * HOUR) },
        {
          from: "STAFF",
          body: "Bạn có thể mang nước uống, đồ ăn vui lòng dùng khu vực căng tin ạ.",
          at: ago(25 * HOUR),
        },
        { from: "CUSTOMER", body: "Mình hiểu rồi, cảm ơn bạn.", at: ago(21 * HOUR) },
      ],
    },
  ];
};

export type ChatSeedRefs = {
  seedUserIds: readonly number[];
  khach2Id: number;
  customerId: number;
  staffId: number;
  venueId: number;
};

const roleOf = (from: SeedMessage["from"]): ChatSenderRole =>
  from === "STAFF" ? "STAFF" : "CUSTOMER";

// Idempotent: chạy lại nhiều lần không lỗi (xoá rồi tạo, unique open_customer_id không vướng vì xoá trước)
export async function seedChat(
  prisma: PrismaClient,
  refs: ChatSeedRefs,
  now: Date = new Date(),
): Promise<void> {
  await prisma.chatConversation.deleteMany({
    where: { customerId: { in: [...refs.seedUserIds] } },
  });

  for (const plan of planChatSeed(now)) {
    const customerId = plan.who === "khach2" ? refs.khach2Id : refs.customerId;
    const conv = await prisma.chatConversation.create({
      data: {
        customerId,
        venueId: refs.venueId,
        status: plan.status,
        openCustomerId: plan.status === "OPEN" ? customerId : null,
        openedOffDuty: plan.openedOffDuty,
        createdAt: plan.createdAt,
        lastMessageAt: plan.messages.at(-1)?.at ?? now,
        closedAt: plan.closedAt,
        closeReason: plan.status === "CLOSED" ? "STAFF" : null,
        closedById: plan.status === "CLOSED" ? refs.staffId : null,
      },
    });
    let lastId = 0;
    let lastCustomer: number | null = null;
    let lastStaff: number | null = null;
    let customerRead = 0;
    let staffRead = 0;
    for (const m of plan.messages) {
      const row = await prisma.chatMessage.create({
        data: {
          conversationId: conv.id,
          senderId: m.from === "STAFF" ? refs.staffId : customerId,
          senderRole: roleOf(m.from),
          kind: m.from === "SUMMARY" ? "SUMMARY" : "TEXT",
          body: m.body,
          createdAt: m.at,
        },
      });
      lastId = row.id;
      if (m.from === "CUSTOMER") {
        lastCustomer = row.id;
        customerRead = row.id;
      } else if (m.from === "STAFF") {
        lastStaff = row.id;
        staffRead = row.id;
      }
    }
    // Cuộc đã kết thúc: mọi tin đã đọc; cuộc mở: tin khách cuối cùng chưa đọc, trả lời của khách đã thấy
    const closed = plan.status === "CLOSED";
    if (closed && plan.closeCode) {
      const sys = await prisma.chatMessage.create({
        data: {
          conversationId: conv.id,
          senderId: null,
          senderRole: "SYSTEM",
          kind: "SYSTEM",
          body: plan.closeCode,
          createdAt: plan.closedAt ?? now,
        },
      });
      lastId = sys.id;
    }
    await prisma.chatConversation.update({
      where: { id: conv.id },
      data: {
        lastMessageId: lastId,
        lastCustomerMessageId: lastCustomer,
        lastStaffMessageId: lastStaff,
        customerLastReadId: closed ? lastId : Math.max(customerRead, lastStaff ?? 0),
        staffLastReadId: closed ? lastId : staffRead,
      },
    });
  }
}
