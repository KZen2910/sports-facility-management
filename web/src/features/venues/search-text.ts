// Ô "Tìm cụm sân" giữ chữ đang gõ riêng, còn từ khoá đã áp dụng nằm trên URL (`q`, BR-12). Hai bên
// lệch nhau trong lúc debounce, nên cần biết lần đổi `q` trên URL là do chính ô tìm ghi (giữ chữ
// đang gõ) hay do bên ngoài (bấm menu "Cụm sân", nút Back...: đặt lại ô theo URL).

export type SearchTextState = {
  /** Chữ trong ô tìm. */
  text: string;
  /** `q` trên URL lần cuối đã thấy. */
  seenQ: string;
  /** `q` ô tìm vừa yêu cầu ghi lên URL và chưa thấy về; null nếu không chờ. */
  requestedQ: string | null;
};

/** Chữ trong ô tìm → `q` ghi lên URL; chuẩn hoá giống listVenuesQuery (NFC + trim) để so được với URL. */
export const toSearchQ = (text: string): string => text.normalize("NFC").trim();

export const initialSearchText = (urlQ: string): SearchTextState => ({
  text: urlQ,
  seenQ: urlQ,
  requestedQ: null,
});

/** Ô tìm sắp ghi `q` lên URL (debounce xong, đổi trạng thái, xoá bộ lọc). */
export function requestSearch(state: SearchTextState, q: string): SearchTextState {
  return q === state.seenQ ? state : { ...state, requestedQ: q };
}

/**
 * `q` trên URL vừa đổi thành `urlQ`. Đúng giá trị ô tìm đã yêu cầu → giữ chữ đang gõ (người dùng có
 * thể đã gõ thêm). Khác → đổi từ bên ngoài, đặt lại ô theo URL để không tự ghi lại từ khoá cũ.
 */
export function syncSearchWithUrl(state: SearchTextState, urlQ: string): SearchTextState {
  if (urlQ === state.seenQ) return state;
  if (urlQ === state.requestedQ) return { ...state, seenQ: urlQ, requestedQ: null };
  return initialSearchText(urlQ);
}
