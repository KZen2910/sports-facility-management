import axe from "axe-core";

/** Chạy axe-core trên một phần tử (jsdom không tính được tương phản màu nên tắt luật đó; Storybook / E2E kiểm). */
export async function axeViolations(container: Element): Promise<string[]> {
  const results = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
  );
}
