"use client";

import { createContext, use, useState, type ReactNode } from "react";

// Sân con đang chọn, dùng chung cho lưới giờ (tab mobile / hàng bảng desktop) và bảng giá
// (design venue-browse 4.4, Q9). Tách khỏi phần đọc ?date= (nằm trong Suspense) để bảng giá render
// sẵn trên server.

type CourtSelection = { selectedId: number | null; select: (id: number) => void };

const CourtSelectionContext = createContext<CourtSelection | null>(null);

export function CourtSelectionProvider({
  initialId,
  children,
}: {
  initialId: number | null;
  children: ReactNode;
}) {
  const [selectedId, select] = useState(initialId);
  return <CourtSelectionContext value={{ selectedId, select }}>{children}</CourtSelectionContext>;
}

export function useCourtSelection(): CourtSelection {
  const value = use(CourtSelectionContext);
  if (!value) throw new Error("useCourtSelection phải nằm trong CourtSelectionProvider");
  return value;
}
