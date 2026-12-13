import type { Gender } from "@/features/auth/types";

/** Nhãn tiếng Việt của giới tính; API dùng mã (BR-04), web luôn hiện nhãn. */
export const GENDER_LABEL: Record<Gender, string> = {
  MALE: "Nam",
  FEMALE: "Nữ",
  OTHER: "Khác",
  UNDISCLOSED: "Không muốn nói",
};

export const GENDER_OPTIONS: ReadonlyArray<{ value: "" | Gender; label: string }> = [
  { value: "", label: "Chưa chọn" },
  { value: "MALE", label: GENDER_LABEL.MALE },
  { value: "FEMALE", label: GENDER_LABEL.FEMALE },
  { value: "OTHER", label: GENDER_LABEL.OTHER },
  { value: "UNDISCLOSED", label: GENDER_LABEL.UNDISCLOSED },
];
