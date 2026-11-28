// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useForm, useWatch } from "react-hook-form";
import { afterEach, describe, expect, it } from "vitest";
import { PasswordField } from "./password-field";

// Đợt 4, mục 4.4: ô mật khẩu có nút hiện / ẩn và độ mạnh.

afterEach(cleanup);

function Harness({ withStrength = false }: { withStrength?: boolean }) {
  const form = useForm({ defaultValues: { password: "" } });
  const password = useWatch({ control: form.control, name: "password" });
  return (
    <PasswordField
      id="pw"
      label="Mật khẩu"
      autoComplete={withStrength ? "new-password" : "current-password"}
      registration={form.register("password")}
      strengthOf={withStrength ? password : undefined}
    />
  );
}

describe("PasswordField", () => {
  it("mặc định ẩn mật khẩu, nút mắt có aria-label và aria-pressed", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Mật khẩu") as HTMLInputElement;
    expect(input.type).toBe("password");
    expect(input.autocomplete).toBe("current-password");
    const toggle = screen.getByRole("button", { name: "Hiện mật khẩu" });
    expect(toggle.getAttribute("type")).toBe("button");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
  });

  it("bấm nút: hiện mật khẩu, đổi nhãn thành Ẩn mật khẩu; bấm lại thì ẩn", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Mật khẩu") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "Hiện mật khẩu" }));
    expect(input.type).toBe("text");
    const hide = screen.getByRole("button", { name: "Ẩn mật khẩu" });
    expect(hide.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(hide);
    expect(input.type).toBe("password");
  });

  it("không mất focus ô nhập khi bấm nút (mousedown bị chặn)", () => {
    render(<Harness />);
    const toggle = screen.getByRole("button", { name: "Hiện mật khẩu" });
    // fireEvent trả false khi preventDefault được gọi: trình duyệt sẽ không chuyển focus sang nút
    expect(fireEvent.mouseDown(toggle)).toBe(false);
  });

  it("không có độ mạnh khi không truyền strengthOf", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Mật khẩu"), { target: { value: "abc" } });
    expect(screen.queryByText(/Độ mạnh/)).toBeNull();
  });

  it("ô mật khẩu mới: vùng aria-live có sẵn, đổi Yếu → Vừa → Mạnh theo giá trị", () => {
    const { container } = render(<Harness withStrength />);
    const live = container.querySelector("#pw-strength");
    expect(live?.getAttribute("aria-live")).toBe("polite");
    expect(live?.textContent).toBe("");

    const input = screen.getByLabelText("Mật khẩu");
    expect(input.getAttribute("aria-describedby")).toContain("pw-strength");

    fireEvent.change(input, { target: { value: "abc" } });
    expect(live?.textContent).toBe("Độ mạnh: Yếu");
    fireEvent.change(input, { target: { value: "abcd1234" } });
    expect(live?.textContent).toBe("Độ mạnh: Vừa");
    fireEvent.change(input, { target: { value: "abcdefg1234!" } });
    expect(live?.textContent).toBe("Độ mạnh: Mạnh");
    fireEvent.change(input, { target: { value: "" } });
    expect(live?.textContent).toBe("");
  });
});
