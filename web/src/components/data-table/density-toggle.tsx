"use client";

import { Rows3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTableDensity } from "./density";

/** Nút "Gọn" bật / tắt (aria-pressed = đang Gọn, tắt = Thoáng). Chỉ đặt ở nơi có bảng. */
export function DensityToggle() {
  const { density, setDensity } = useTableDensity();
  const compact = density === "compact";
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      aria-pressed={compact}
      data-testid="density-toggle"
      className="h-9 aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground"
      onClick={() => setDensity(compact ? "comfortable" : "compact")}
    >
      <Rows3 aria-hidden="true" />
      Gọn
    </Button>
  );
}
