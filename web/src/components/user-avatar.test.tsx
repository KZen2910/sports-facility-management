// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserAvatar } from "./user-avatar";

// account-tabs FE-2: chữ cái đầu khi chưa có ảnh / ảnh lỗi / URL lạ; kích thước cố định.

vi.mock("next/image", () => ({
  default: ({ src, alt, onError }: { src: string; alt: string; onError?: () => void }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} onError={onError} />
  ),
}));

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME", "democloud"));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const URL_OK = "https://res.cloudinary.com/democloud/image/upload/v1/a.webp";
const user = (avatarUrl: string | null) => ({ id: 3, name: "Nguyễn Văn An", avatarUrl });

describe("UserAvatar", () => {
  it("chưa có ảnh: chữ cái đầu của từ cuối, màu cố định theo id", () => {
    const { container } = render(<UserAvatar user={user(null)} size={32} />);
    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    const el = container.querySelector<HTMLElement>('[data-slot="user-avatar"]');
    expect(el?.style.backgroundColor).not.toBe("");
  });

  it("có ảnh hợp lệ: hiện ảnh với alt theo tên", () => {
    render(<UserAvatar user={user(URL_OK)} size={96} />);
    expect(screen.getByRole("img", { name: "Ảnh đại diện của Nguyễn Văn An" })).toBeTruthy();
  });

  it("ảnh lỗi tải → rơi về chữ cái đầu", () => {
    render(<UserAvatar user={user(URL_OK)} size={32} />);
    fireEvent.error(screen.getByRole("img"));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("A")).toBeTruthy();
  });

  it("URL ngoài cloud của dự án không được tải (chữ cái đầu)", () => {
    render(<UserAvatar user={user("https://evil.example/a.png")} size={32} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("A")).toBeTruthy();
  });

  it.each([
    [32, "size-8"],
    [96, "size-24"],
    [128, "size-32"],
  ] as const)("size %i có lớp kích thước cố định %s (không CLS)", (size, cls) => {
    const { container } = render(<UserAvatar user={user(null)} size={size} />);
    expect(container.firstElementChild?.className).toContain(cls);
  });
});
