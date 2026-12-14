import { PAGE_SPACING } from "@/components/layout/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireArea } from "@/features/auth/server";
import { ExpensesPage } from "@/features/admin-expenses/components/expenses-page";

// Trang Chi phí (design admin-analytics 4.4). noindex + AreaGate có sẵn ở layout /admin.

export const metadata: Metadata = { title: "Chi phí" };

export default async function Page() {
  await requireArea("/admin");
  return (
    <Suspense fallback={<ExpensesFallback />}>
      <ExpensesPage />
    </Suspense>
  );
}

function ExpensesFallback() {
  return (
    <div className={`flex w-full flex-1 flex-col px-4 lg:px-8 ${PAGE_SPACING}`}>
      <h1 className="type-h1">Chi phí</h1>
      <Skeleton className="h-40 w-full rounded-xl" />
    </div>
  );
}
