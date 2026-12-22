// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/features/auth/types";
import { ProfileHeader } from "./profile-header";

// tet-theme PR3 TC-1600, TC-1610..1612: chỉ thêm thuộc tính móc + chỗ chèn câu đối rỗng aria-hidden.

vi.mock("@/components/theme/season-inline", () => ({
  SeasonInline: ({ kind }: { kind: string }) => (
    <div aria-hidden="true" data-season-inline={kind} />
  ),
}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/lib/media-config", () => ({
  isAllowedMediaUrl: (url: string) => url.startsWith("https://res.cloudinary.com/"),
}));

afterEach(cleanup);

const user = (role: CurrentUser["role"]): CurrentUser => ({
  id: 1,
  name: "Trần Thị Bình",
  email: "binh@example.com",
  phone: null,
  role,
  birthDate: null,
  gender: null,
  avatarUrl: null,
  coverUrl: null,
});

describe("ProfileHeader móc chủ đề", () => {
  it.each([
    ["CUSTOMER", "customer", 0],
    ["STAFF", "staff", 1],
    ["ADMIN", "staff", 1],
  ] as const)("%s: profile-cover kind=%s, %i chỗ chèn câu đối", (role, kind, inline) => {
    const { container } = render(<ProfileHeader user={user(role)} />);
    const cover = container.querySelector('[data-season-frame="profile-cover"]');
    expect(cover?.getAttribute("data-profile-kind")).toBe(kind);
    expect(cover?.querySelectorAll('[data-season-inline="couplet"]')).toHaveLength(inline);
  });

  it("avatar lớn có khung profile-avatar bao ngoài, không đổi tên / email", () => {
    const { container, getByText } = render(<ProfileHeader user={user("STAFF")} />);
    const frame = container.querySelector('[data-season-frame="profile-avatar"]');
    expect(frame?.querySelector('[data-slot="user-avatar"]')).not.toBeNull();
    expect(getByText("Trần Thị Bình")).toBeTruthy();
    expect(getByText("binh@example.com")).toBeTruthy();
  });

  it("data-has-cover chỉ có khi coverUrl hợp lệ (nhãn khách chỉ hiện khi chưa có ảnh bìa)", () => {
    const withCover = { ...user("STAFF"), coverUrl: "https://res.cloudinary.com/x/cover.jpg" };
    const a = render(<ProfileHeader user={withCover} />);
    expect(a.container.querySelector("[data-has-cover]")).not.toBeNull();
    a.unmount();
    const b = render(
      <ProfileHeader user={{ ...withCover, coverUrl: "https://evil.example/c.jpg" }} />,
    );
    expect(b.container.querySelector("[data-has-cover]")).toBeNull();
    b.unmount();
    const c = render(<ProfileHeader user={user("CUSTOMER")} />);
    expect(c.container.querySelector("[data-has-cover]")).toBeNull();
  });
});
