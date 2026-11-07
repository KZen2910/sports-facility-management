import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

/** Khung chung của trang đăng nhập / đăng ký: mobile chiếm hết bề ngang, máy tính là thẻ giữa trang. */
export function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-8 sm:py-12">
      <Card className="border-0 shadow-none sm:border sm:shadow-sm">
        <CardHeader className="px-0 sm:px-6">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="px-0 sm:px-6">{children}</CardContent>
      </Card>
    </div>
  );
}
