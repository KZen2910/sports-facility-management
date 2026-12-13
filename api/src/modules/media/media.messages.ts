import { MEDIA_LIMITS } from "../../lib/media/mediaLimits";

// Câu thông báo tiếng Việt của tải ảnh (design 2.6). Mã lỗi nằm cạnh câu để web ánh xạ theo error.code.
export const MEDIA_MESSAGES = {
  fileRequired: "Vui lòng chọn một ảnh",
  unsupportedType: "Chỉ nhận ảnh JPG, PNG hoặc WebP",
  dimensionsTooLarge: "Ảnh có kích thước quá lớn (tối đa 6000 px mỗi cạnh)",
  dimensionsTooSmall: "Ảnh quá nhỏ (tối thiểu 800×500 px)",
  fileTooLarge: "Ảnh quá lớn (tối đa 5 MB)",
  uploadTimeout: "Không tải được ảnh, vui lòng thử lại",
  storageFailed: "Không tải được ảnh, vui lòng thử lại",
  disabled: "Chức năng tải ảnh chưa được bật",
  tooManyRequests: "Bạn tải ảnh quá nhanh, vui lòng thử lại sau ít phút",
  inProgress: "Đang tải một ảnh khác, vui lòng chờ",
  demoReadonly: "Tài khoản demo không được thực hiện thao tác này",
} as const;

export type MediaStatusReason = "DISABLED" | "DEMO_READONLY";

export type MediaStatusBody = {
  uploadEnabled: boolean;
  reason: MediaStatusReason | null;
  limits: {
    maxBytes: number;
    minWidth: number;
    minHeight: number;
    maxSide: number;
    accept: readonly string[];
  };
};

export const MEDIA_STATUS_LIMITS: MediaStatusBody["limits"] = {
  maxBytes: MEDIA_LIMITS.maxBytes,
  minWidth: MEDIA_LIMITS.minWidth,
  minHeight: MEDIA_LIMITS.minHeight,
  maxSide: MEDIA_LIMITS.maxSide,
  accept: MEDIA_LIMITS.accept,
};
