import { useState } from "react";
import type { Decorator, Meta, StoryObj } from "@storybook/nextjs-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fn } from "storybook/test";
import { booking, emptyData, person, response, venue } from "./fixtures";
import QuickSearchDialog from "./quick-search-dialog";
import { quickSearchKey } from "./api";
import type { QuickSearchData } from "./types";

// Khung Tìm nhanh (ux-power TC-175): dùng addon a11y của Storybook để kiểm tương phản ≥ 4.5:1 của dòng,
// nhãn nhóm, placeholder ở cả giao diện Sáng / Tối (đổi ở thanh công cụ) và ở 375px (toàn màn hình).
// Kết quả được nạp sẵn vào cache của TanStack Query nên không gọi API.

const adminData: QuickSearchData = emptyData({
  bookings: { items: [booking()], hasMore: false },
  customers: {
    items: [person(), person({ id: 46, name: "Trần Thị Bích", phone: "09******67", masked: true })],
    hasMore: true,
  },
  staff: { items: [person({ id: 90, name: "Lê Nhân Viên", matchedBy: "name" })], hasMore: false },
  venues: {
    items: [venue(), venue({ id: 3, slug: "dem-xanh", name: "Sân Đêm Xanh", isActive: false })],
    hasMore: false,
  },
});

const staffData: QuickSearchData = emptyData({
  bookings: {
    items: [booking({ matchedBy: "name", customerPhone: "09******67" })],
    hasMore: false,
  },
  customers: null,
  staff: null,
});

const withResults = (query: string, data: QuickSearchData): Decorator =>
  function Seeded(Story) {
    const [client] = useState(() => {
      const created = new QueryClient({
        defaultOptions: { queries: { staleTime: Infinity, retry: false } },
      });
      created.setQueryData(quickSearchKey(query), response(data));
      return created;
    });
    return (
      <QueryClientProvider client={client}>
        <Story />
      </QueryClientProvider>
    );
  };

const meta = {
  title: "Tìm nhanh/Khung Ctrl+K",
  component: QuickSearchDialog,
  parameters: { layout: "fullscreen" },
  args: { open: true, onOpenChange: fn(), role: "ADMIN", userId: 1 },
} satisfies Meta<typeof QuickSearchDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Quan_ly_o_trong: Story = {
  decorators: [withResults("", emptyData())],
};

export const Quan_ly_co_ket_qua: Story = {
  args: { initialQuery: "an" },
  decorators: [withResults("an", adminData)],
};

export const Nhan_vien_co_ket_qua: Story = {
  args: { role: "STAFF", initialQuery: "an" },
  decorators: [withResults("an", staffData)],
};

export const Khong_tim_thay: Story = {
  args: { initialQuery: "xyz" },
  decorators: [withResults("xyz", emptyData())],
};

export const DienThoai375: Story = {
  args: { initialQuery: "an" },
  decorators: [withResults("an", adminData)],
  globals: { viewport: { value: "mobile", isRotated: false } },
};
