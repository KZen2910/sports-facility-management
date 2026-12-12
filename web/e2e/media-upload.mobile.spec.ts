import { expect, test, type APIRequestContext } from "@playwright/test";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import {
  createMediaVenue,
  deactivateVenue,
  dropzoneInput,
  mockMediaStatus,
  openVenueForm,
  photoTiles,
  png,
  uploadOk,
  UPLOAD_URL,
  type MediaVenue,
} from "./media-support";
import { apiAs } from "./tour-support";

// TC-811 (media-upload, 375px, project "mobile"): form ảnh cụm sân không tràn ngang, hộp chọn file mở
// bằng chạm, nút thao tác cao ≥ 44px, sắp xếp bằng Đưa lên / Đưa xuống (không phụ thuộc kéo thả).

test.setTimeout(90_000);
test.use({ storageState: ACCOUNTS.admin.file });

let admin: APIRequestContext;
let venue: MediaVenue;

test.beforeEach(async () => {
  admin = await apiAs(E2E_WEB_URL, ACCOUNTS.admin.file);
  venue = await createMediaVenue(admin, {
    coverImage: "football-1",
    gallery: ["football-2", "football-3"],
  });
});
test.afterEach(async () => {
  await deactivateVenue(admin, venue.id);
  await admin.dispose();
});

test("TC-811: 375px — không tràn ngang, mở hộp chọn file, nút ≥ 44px, đổi thứ tự bằng nút", async ({
  page,
}) => {
  await mockMediaStatus(page);
  await page.route(UPLOAD_URL, (route) => uploadOk(route, 500));
  await openVenueForm(page, venue);
  await expect(photoTiles(page)).toHaveCount(3);

  const noOverflow = () => document.documentElement.scrollWidth <= window.innerWidth;
  expect(await page.evaluate(noOverflow)).toBe(true);

  // Chạm vào vùng tải → hộp chọn file mở
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByText("Chọn ảnh từ máy hoặc kéo thả vào đây").tap(),
  ]);
  await chooser.setFiles(png("a.png"));
  await expect(photoTiles(page)).toHaveCount(4);
  expect(await page.evaluate(noOverflow)).toBe(true);

  // Nút thao tác cao ≥ 44px
  for (const name of ["Đưa lên", "Đưa xuống", "Gỡ ảnh"]) {
    const button = photoTiles(page).nth(2).getByRole("button", { name });
    const box = await button.boundingBox();
    expect(box?.height, `${name} cao`).toBeGreaterThanOrEqual(44);
    expect(box?.width, `${name} rộng`).toBeGreaterThanOrEqual(44);
  }
  const setCover = await photoTiles(page)
    .nth(1)
    .getByRole("button", { name: "Đặt làm ảnh bìa" })
    .boundingBox();
  expect(setCover?.height).toBeGreaterThanOrEqual(44);

  // Đưa ảnh thứ 3 (bộ ảnh vị trí 2) lên: không cần kéo thả
  const before = await photoTiles(page).nth(2).locator("img").first().getAttribute("alt");
  await photoTiles(page).nth(2).getByRole("button", { name: "Đưa lên" }).tap();
  await expect(photoTiles(page).nth(1).locator("img").first()).toHaveAttribute("alt", before ?? "");
  await expect(dropzoneInput(page)).toBeAttached();
});
