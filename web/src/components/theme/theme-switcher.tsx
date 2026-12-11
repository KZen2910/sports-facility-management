"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { THEME_OPTIONS, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { useThemePreference } from "./use-theme";

const ICONS: Record<ThemePreference, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

/**
 * Bộ chọn giao diện Sáng / Tối / Theo hệ thống (nhóm radio gốc: mũi tên đổi lựa chọn, Tab ra khỏi
 * nhóm). Đặt cuối footer (cả khi chưa đăng nhập); thanh điều hướng dùng nút gạt ThemeToggle.
 */
export function ThemeSwitcher({ className }: { className?: string }) {
  const [preference, setPreference] = useThemePreference();
  return (
    <fieldset className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}>
      <legend className="sr-only">Giao diện</legend>
      <span aria-hidden="true" className="text-sm">
        Giao diện
      </span>
      <div className="inline-flex rounded-lg border bg-background p-0.5">
        {THEME_OPTIONS.map(({ value, label }) => {
          const Icon = ICONS[value];
          return (
            <label
              key={value}
              className="relative inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 lg:min-h-8"
            >
              <input
                type="radio"
                name="theme"
                value={value}
                checked={preference === value}
                onChange={() => setPreference(value)}
                className="peer absolute inset-0 cursor-pointer opacity-0"
              />
              <Icon aria-hidden="true" className="size-4" />
              <span>{label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
