"use client";

import { useResolvedTheme } from "@/components/theme/use-theme";
import { Toaster as Sonner, type ToasterProps } from "sonner";
import { TOAST_DURATION_MS } from "@/lib/toast";
import {
  CircleCheckIcon,
  InfoIcon,
  TriangleAlertIcon,
  OctagonXIcon,
  Loader2Icon,
} from "lucide-react";

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useResolvedTheme();

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      // Tối đa 3 toast cùng lúc (ux-power BR-12): huỷ liên tiếp nhiều đơn không che nút trên điện thoại
      visibleToasts={3}
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      // Thời gian hiện thống nhất; toast lỗi lâu hơn (lib/toast.ts). Vị trí do layout gốc đặt:
      // top-center ở mọi cỡ màn hình, vì đáy màn hình điện thoại đã có thanh điều hướng / thanh xác nhận.
      toastOptions={{
        duration: TOAST_DURATION_MS,
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
