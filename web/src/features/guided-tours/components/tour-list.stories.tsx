import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fn } from "storybook/test";
import { ME_QUERY_KEY } from "@/features/auth/hooks";
import TourList from "./tour-list";

// Danh sách bài trong khung chat. Storybook không có phiên đăng nhập nên hiện bản khách chưa đăng nhập
// (1 bài + dòng "Đăng nhập để xem thêm hướng dẫn").
const meta = {
  title: "Hướng dẫn/Danh sách bài (khách chưa đăng nhập)",
  component: TourList,
  decorators: [
    (Story) => {
      // Khách chưa đăng nhập: ["me"] = null, không gọi API
      const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
      client.setQueryData(ME_QUERY_KEY, null);
      return (
        <QueryClientProvider client={client}>
          <div style={{ maxWidth: 360, padding: 12 }}>
            <Story />
          </div>
        </QueryClientProvider>
      );
    },
  ],
  args: { onStart: fn(), loginHref: "/login" },
} satisfies Meta<typeof TourList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mac_dinh: Story = {};
export const DienThoai375: Story = {
  globals: { viewport: { value: "mobile", isRotated: false } },
};
