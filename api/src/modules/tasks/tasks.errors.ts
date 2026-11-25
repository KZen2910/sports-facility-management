import {
  AppError,
  badRequest,
  conflict,
  demoAccountReadonly,
  unprocessable,
} from "../../lib/errors";

// Mã lỗi của tasks (design 2.14). Web dịch theo error.code (web/src/features/tasks/errors.ts).

export const TASK_MESSAGES = {
  notFound: "Công việc không còn tồn tại. Bảng đã được tải lại.",
  changed: "Công việc vừa được người khác cập nhật. Bảng đã được tải lại.",
  demo: "Tài khoản demo không được thực hiện thao tác này",
  assigneeInvalid: "Nhân viên không hợp lệ hoặc không làm ở cụm sân này",
  assigneeRequired: "Chọn người làm trước khi chuyển việc",
  courtNotFound: "Không tìm thấy sân",
  courtInactive: "Sân đang ngừng hoạt động",
  bookingNotFound: "Không tìm thấy đơn đặt sân",
  bookingCancelled: "Đơn đã bị huỷ, không gắn được",
  limitReached: "Đã đạt giới hạn 500 công việc chưa xong",
  demoLimitReached: "Bản demo đã đạt giới hạn 50 công việc chưa xong",
  transitionInvalid: "Không thể chuyển công việc sang trạng thái này",
  // 400 phụ thuộc dữ liệu / đầu service
  dueInPast: "Hạn phải sau thời điểm hiện tại",
  dueTooFar: "Hạn không được xa quá 90 ngày",
  afterSelf: "Không thể đặt công việc ngay sau chính nó",
  useAssigneeField: "Dùng ô Người làm để đổi người",
} as const;

// Việc không có / đã xoá / (nhân viên) không phải của mình → CÙNG một body (BR-09)
export const taskNotFound = () => new AppError(404, "TASK_NOT_FOUND", TASK_MESSAGES.notFound);
export const taskChanged = () => conflict("TASK_CHANGED", TASK_MESSAGES.changed);
export const taskDemoReadonly = () => demoAccountReadonly(TASK_MESSAGES.demo);
export const assigneeInvalid = () =>
  unprocessable("TASK_ASSIGNEE_INVALID", TASK_MESSAGES.assigneeInvalid);
export const assigneeRequired = () =>
  unprocessable("TASK_ASSIGNEE_REQUIRED", TASK_MESSAGES.assigneeRequired);
export const courtNotFound = () =>
  unprocessable("TASK_COURT_NOT_FOUND", TASK_MESSAGES.courtNotFound);
export const courtInactive = () =>
  unprocessable("TASK_COURT_INACTIVE", TASK_MESSAGES.courtInactive);
export const bookingNotFound = () =>
  unprocessable("TASK_BOOKING_NOT_FOUND", TASK_MESSAGES.bookingNotFound);
export const bookingCancelled = () =>
  unprocessable("TASK_BOOKING_CANCELLED", TASK_MESSAGES.bookingCancelled);
export const limitReached = () => unprocessable("TASK_LIMIT_REACHED", TASK_MESSAGES.limitReached);
// Cùng mã với giới hạn 500 (M-2): bản chất là "hết chỗ", không phải "không có quyền" – nhân viên
// Hoàn tác cũng có thể gặp và web nhân viên đã có câu chung cho mã này
export const demoLimitReached = () =>
  unprocessable("TASK_LIMIT_REACHED", TASK_MESSAGES.demoLimitReached);
export const transitionInvalid = () =>
  unprocessable("TASK_TRANSITION_INVALID", TASK_MESSAGES.transitionInvalid);

// 400 theo một trường, cùng dạng details với middleware validate
export const fieldError = (field: string, message: string) =>
  badRequest("Dữ liệu không hợp lệ", [{ field, message }]);
