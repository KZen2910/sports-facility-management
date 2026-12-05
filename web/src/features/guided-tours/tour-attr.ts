import type { TourTarget } from "./targets";

/** Thuộc tính đánh dấu phần tử đích: `<div {...tourAttr("date-strip")}>`. Tên là union literal. */
export const tourAttr = (name: TourTarget) => ({ "data-tour": name }) as const;
