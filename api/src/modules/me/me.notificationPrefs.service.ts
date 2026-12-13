import { prisma } from "../../lib/prisma";
import { sessionExpired } from "../../lib/errors";
import { isEmailDeliveryEnabled } from "../notifications/dispatcher";
import {
  EMAIL_GROUPS,
  type EmailGroup,
  OPTIONAL_GROUP_COLUMN,
  type OptionalEmailGroup,
  isOptionalGroup,
} from "../notifications/emailGroups";

// Tuỳ chọn nhận email của khách (account-tabs design 9.2.1, 9.2.2). Hai cột boolean trên users.

export type NotificationPrefsView = {
  emailDeliveryEnabled: boolean;
  groups: Array<{ key: EmailGroup; enabled: boolean; required: boolean }>;
};

export const getNotificationPrefs = async (userId: number): Promise<NotificationPrefsView> => {
  const row = await prisma.user.findUnique({
    where: { id: userId },
    select: { notifyBookingConfirmed: true, notifySelfCancelled: true },
  });
  if (!row) throw sessionExpired();
  return {
    emailDeliveryEnabled: isEmailDeliveryEnabled(),
    groups: EMAIL_GROUPS.map((key) => ({
      key,
      // nhóm bắt buộc luôn bật
      enabled: isOptionalGroup(key) ? row[OPTIONAL_GROUP_COLUMN[key]] : true,
      required: !isOptionalGroup(key),
    })),
  };
};

// Một câu UPDATE một cột theo khoá chính, không khoá: hai công tắc đổi song song ghi hai cột khác nhau
export const setNotificationPref = async (
  userId: number,
  group: OptionalEmailGroup,
  enabled: boolean,
): Promise<NotificationPrefsView> => {
  const { count } = await prisma.user.updateMany({
    where: { id: userId },
    data: { [OPTIONAL_GROUP_COLUMN[group]]: enabled },
  });
  if (count === 0) throw sessionExpired();
  return getNotificationPrefs(userId);
};
