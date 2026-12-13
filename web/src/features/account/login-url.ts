/** Địa chỉ đăng nhập lại sau khi phiên hết, quay về đúng tab đang mở (AC-01.7, AC-05.3). */
export const accountLoginUrl = (pathname: string | null): string => {
  const next = pathname && pathname.startsWith("/account") ? pathname : "/account/profile";
  return `/login?next=${encodeURIComponent(next)}`;
};
