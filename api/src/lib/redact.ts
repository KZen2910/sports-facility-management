// `public_id` phiên (DELETE /api/me/sessions/:id) là định danh để thu hồi, không để lại trong log hay
// Sentry (L-5, T-1). Không neo đầu chuỗi để dùng được cho cả đường dẫn lẫn URL đầy đủ.
const SESSION_PUBLIC_ID_PATH = /(\/api\/me\/sessions\/)[^/?#\s]+/gi;

export const redactSessionIds = (text: string): string =>
  text.replace(SESSION_PUBLIC_ID_PATH, "$1:id");
