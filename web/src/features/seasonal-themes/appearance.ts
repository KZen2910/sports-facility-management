import type { ChipTone } from "./calendar";

// Màu nhận diện từng chủ đề ở /admin/settings (dải lịch và đầu thẻ). Chủ đề chưa khai báo dùng màu chủ đạo.
// Giá trị là màu thật, không phải class, vì dùng trong style nội tuyến của thanh lịch.

export type SeasonAccent = { from: string; to: string };

const ACCENTS: Record<string, SeasonAccent> = {
  noel: { from: "#b3262d", to: "#1f6b4a" },
  tet: { from: "#c1121f", to: "#d9a21b" },
};
const FALLBACK: SeasonAccent = { from: "var(--primary)", to: "var(--primary)" };

export const accentOf = (id: string): SeasonAccent => ACCENTS[id] ?? FALLBACK;
export const accentGradient = (id: string): string => {
  const { from, to } = accentOf(id);
  return `linear-gradient(90deg, ${from}, ${to})`;
};

export const CHIP_CLASS: Record<ChipTone, string> = {
  live: "border-primary/40 bg-primary/10 text-primary",
  soon: "border-border bg-muted text-foreground",
  off: "border-dashed border-foreground/40 bg-transparent text-foreground/75",
  yield:
    "border-amber-600/40 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
  warn: "border-destructive/40 bg-destructive/10 text-destructive",
};
