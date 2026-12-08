import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOUCH_TARGET } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { importPath } from "../constants";

export const IMPORT_LINK_LABEL = "Nhập từ Excel";

/** Nút "Nhập từ Excel" của /admin/pricing và /admin/venues/[id] → /admin/import?venueId= (Q2: không có mục menu). */
export function ImportLink({
  venueId,
  className,
}: {
  venueId: number | null | undefined;
  className?: string;
}) {
  return (
    <Button asChild variant="outline" className={cn(TOUCH_TARGET, className)}>
      <Link href={importPath(venueId)}>
        <FileSpreadsheet aria-hidden="true" />
        {IMPORT_LINK_LABEL}
      </Link>
    </Button>
  );
}
