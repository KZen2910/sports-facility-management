import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useResolvedTheme } from "@/components/theme/use-theme";
import type { MascotLive, MascotState } from "../types";
import { MASCOT_STATES } from "../types";
import { OtterBadge } from "./otter-badge";
import { OtterFlat } from "./otter-flat";

// Rái Cá 2.5D (SVG) với 7 biểu cảm: idle, thinking, talking, happy, sorry, wave, point. Bản 3D (three.js)
// là tầng nạp thêm khi máy đủ điều kiện, không đưa vào Storybook. Đổi Sáng / Tối ở thanh công cụ.
const LABELS: Record<MascotState, string> = {
  idle: "Nghỉ",
  thinking: "Đang nghĩ",
  talking: "Đang trả lời",
  happy: "Vui",
  sorry: "Xin lỗi",
  wave: "Chào",
  point: "Chỉ tay",
};

// Mỗi story có một liveRef riêng, đọc trong vòng vẽ (không gây render lại)
const live = (): { current: MascotLive } => ({ current: { talk: 0.4, gaze: null } });

function Stage({
  state,
  reducedMotion = false,
  size = "size-48",
}: {
  state: MascotState;
  reducedMotion?: boolean;
  size?: string;
}) {
  const theme = useResolvedTheme();
  return (
    <div className={`${size} rounded-2xl border bg-secondary`}>
      <OtterFlat state={state} liveRef={live()} reducedMotion={reducedMotion} theme={theme} />
    </div>
  );
}

const meta = {
  title: "Chat/Rái Cá",
  component: Stage,
  args: { state: "idle", reducedMotion: false },
  argTypes: { state: { control: "select", options: MASCOT_STATES } },
} satisfies Meta<typeof Stage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Nghi: Story = { args: { state: "idle" } };
export const DangNghi: Story = { args: { state: "thinking" } };
export const DangTraLoi: Story = { args: { state: "talking" } };
export const Vui: Story = { args: { state: "happy" } };
export const XinLoi: Story = { args: { state: "sorry" } };
export const Chao: Story = { args: { state: "wave" } };
export const ChiTay: Story = { args: { state: "point" } };

/** Cả 7 biểu cảm cạnh nhau. */
export const BayBieuCam: Story = {
  render: () => (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {MASCOT_STATES.map((state) => (
        <li key={state} className="flex flex-col items-center gap-2">
          <Stage state={state} size="size-36" />
          <span className="text-sm font-medium">{LABELS[state]}</span>
          <code className="text-xs text-muted-foreground">{state}</code>
        </li>
      ))}
    </ul>
  ),
};

/** Khi người dùng bật "giảm chuyển động": không chạy vòng vẽ, chỉ đặt một tư thế tĩnh. */
export const GiamChuyenDong: Story = { args: { state: "happy", reducedMotion: true } };

/** Huy hiệu tĩnh trên nút nổi (chỉ có đầu, rất nhẹ). */
export const HuyHieu: Story = {
  render: () => (
    <div className="flex items-center gap-4">
      <OtterBadge className="size-14" />
      <OtterBadge className="size-24" />
    </div>
  ),
};
