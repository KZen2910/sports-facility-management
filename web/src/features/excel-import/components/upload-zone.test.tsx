// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { UploadZone } from "./upload-zone";
import { xlsxFile } from "../test-support";

// excel-import TC-K04, K05, K07.
afterEach(cleanup);

describe("TC-K04 idle", () => {
  it("label 'Chọn file' gắn input .xlsx, gợi ý, vùng bấm ≥ 44px", () => {
    render(<UploadZone reading={false} onFile={vi.fn()} />);
    const input = screen.getByLabelText("Chọn file") as HTMLInputElement;
    expect(input.type).toBe("file");
    expect(input.accept).toBe(".xlsx");
    expect(input.className).toContain("sr-only");
    expect(screen.getByText("Chỉ nhận file .xlsx theo mẫu · tối đa 1 MB")).toBeTruthy();
    expect(screen.getByText("Chọn file").className).toContain("h-11");
    expect(input.getAttribute("aria-describedby")).toBeTruthy();
  });

  it("chọn file → onFile, và cho chọn lại đúng file đó", () => {
    const onFile = vi.fn();
    render(<UploadZone reading={false} onFile={onFile} />);
    const input = screen.getByLabelText("Chọn file") as HTMLInputElement;
    const file = xlsxFile();
    fireEvent.change(input, { target: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
    expect(input.value).toBe("");
  });

  it("onBeforePick trả false → chặn mở hộp chọn file", () => {
    render(<UploadZone reading={false} onFile={vi.fn()} onBeforePick={() => false} />);
    const click = createEvent.click(screen.getByLabelText("Chọn file"));
    fireEvent(screen.getByLabelText("Chọn file"), click);
    expect(click.defaultPrevented).toBe(true);
  });
});

describe("TC-K05 kéo thả", () => {
  const zone = () => screen.getByText("Kéo thả file .xlsx vào đây").parentElement as HTMLElement;
  it("kéo vào → viền primary; ra → bỏ; thả 1 file → onFile", () => {
    const onFile = vi.fn();
    render(<UploadZone reading={false} onFile={onFile} />);
    fireEvent.dragOver(zone());
    expect(zone().dataset["dragging"]).toBe("true");
    expect(zone().className).toContain("border-primary");
    fireEvent.dragLeave(zone());
    expect(zone().dataset["dragging"]).toBeUndefined();
    const file = xlsxFile();
    fireEvent.drop(zone(), { dataTransfer: { files: [file] } });
    expect(onFile).toHaveBeenCalledWith(file);
  });
  it("thả nhiều file → chỉ nhận file đầu; thả 0 file → bỏ qua", () => {
    const onFile = vi.fn();
    render(<UploadZone reading={false} onFile={onFile} />);
    const [a, b] = [xlsxFile("a.xlsx"), xlsxFile("b.xlsx")];
    fireEvent.drop(zone(), { dataTransfer: { files: [a, b] } });
    expect(onFile).toHaveBeenCalledTimes(1);
    expect(onFile).toHaveBeenCalledWith(a);
    fireEvent.drop(zone(), { dataTransfer: { files: [] } });
    expect(onFile).toHaveBeenCalledTimes(1);
  });
});

describe("TC-K07 đang đọc", () => {
  it("aria-busy, input khoá, hiện tên file, thả file bị bỏ qua", () => {
    const onFile = vi.fn();
    render(<UploadZone reading fileName="gia.xlsx" onFile={onFile} />);
    expect(screen.getByText("Đang đọc file…")).toBeTruthy();
    expect(screen.getByText("gia.xlsx")).toBeTruthy();
    const input = screen.getByLabelText("Chọn file") as HTMLInputElement;
    expect(input.disabled).toBe(true);
    const zone = screen.getByText("Đang đọc file…").parentElement as HTMLElement;
    expect(zone.getAttribute("aria-busy")).toBe("true");
    fireEvent.drop(zone, { dataTransfer: { files: [xlsxFile()] } });
    expect(onFile).not.toHaveBeenCalled();
  });
});
