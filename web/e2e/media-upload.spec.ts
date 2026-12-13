import { expect, test, type APIRequestContext } from "@playwright/test";
import { ACCOUNTS, E2E_WEB_URL } from "./env";
import {
  LIMIT_MESSAGE,
  createMediaVenue,
  deactivateVenue,
  dropzoneInput,
  mockMediaStatus,
  openVenueForm,
  photoList,
  photoTiles,
  png,
  publicImageOrder,
  saveButton,
  trackConcurrency,
  uploadError,
  uploadOk,
  UPLOAD_URL,
  type MediaVenue,
} from "./media-support";
import { apiAs } from "./tour-support";

// Tải ảnh cụm sân (media-upload; TC-802..TC-816). CI không có khoá Cloudinary: API thật báo
// "Chức năng tải ảnh chưa được bật" (TC-802); luồng tải lên giả lập bằng page.route. Mỗi test tự dựng
// CỤM RIÊNG qua API và ngừng hoạt động khi xong. Chạy ở project "chromium" (máy tính); 375px nằm ở
// media-upload.mobile.spec.ts.

test.setTimeout(90_000);
test.use({ storageState: ACCOUNTS.admin.file });

let admin: APIRequestContext;
const created: MediaVenue[] = [];

test.beforeEach(async () => {
  admin = await apiAs(E2E_WEB_URL, ACCOUNTS.admin.file);
});
test.afterEach(async () => {
  for (const venue of created.splice(0)) await deactivateVenue(admin, venue.id);
  await admin.dispose();
});

async function newVenue(images?: { coverImage?: string | null; gallery?: string[] }) {
  const venue = await createMediaVenue(admin, images);
  created.push(venue);
  return venue;
}

/** Chặn PUT lưu cụm (API thật không biết mediaId giả), ghi lại body gửi đi. */
async function captureSave(page: import("@playwright/test").Page, venue: MediaVenue) {
  const bodies: Array<Record<string, unknown>> = [];
  const current = (await (await admin.get(`/api/admin/venues/${venue.id}`)).json()) as {
    data: Record<string, unknown>;
  };
  await page.route(new RegExp(`/api/admin/venues/${venue.id}$`), async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    bodies.push(body);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      json: { data: { ...current.data, coverImage: null, gallery: [] } },
    });
  });
  return bodies;
}

test("TC-802: chưa cấu hình Cloudinary → vùng tải khoá, ảnh mẫu vẫn thêm được", async ({
  page,
}) => {
  await page.goto("/admin/venues");
  await page.getByRole("link", { name: "Thêm cụm sân" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Thêm cụm sân" })).toBeVisible();
  await expect(page.getByText("Chức năng tải ảnh chưa được bật")).toBeVisible();
  await expect(dropzoneInput(page)).toBeDisabled();

  await page.getByRole("button", { name: "Chọn ảnh mẫu" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Sân bóng đá mini cỏ nhân tạo có lưới/ })
    .click();
  await page.keyboard.press("Escape");
  await expect(photoTiles(page)).toHaveCount(1);
});

test("TC-803, TC-813: ảnh mẫu thêm / đặt bìa / đổi thứ tự / lưu; Huỷ giữ ảnh cũ; gỡ bìa", async ({
  page,
  request: api,
}) => {
  const venue = await newVenue();
  await openVenueForm(page, venue);

  await page.getByRole("button", { name: "Chọn ảnh mẫu" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /Sân bóng đá mini cỏ nhân tạo có lưới/ }).click(); // football-1
  await dialog.getByRole("button", { name: /Góc sân bóng đá mini/ }).click(); // football-2
  await dialog.getByRole("button", { name: /Sân cỏ nhân tạo vạch trắng/ }).click(); // football-3
  await page.keyboard.press("Escape");
  await expect(photoTiles(page)).toHaveCount(3);

  // football-3 (ảnh thứ 3) làm bìa; bìa chưa có nên chỉ rời bộ ảnh
  await photoTiles(page).nth(2).getByRole("button", { name: "Đặt làm ảnh bìa" }).click();
  await expect(photoTiles(page).first().getByText("Ảnh bìa")).toBeVisible();
  // Bộ ảnh hiện [football-1, football-2]; đưa football-2 lên
  await photoTiles(page).nth(2).getByRole("button", { name: "Đưa lên" }).click();
  await saveButton(page).click();
  await expect(page.getByText(/Đã lưu cụm sân/)).toBeVisible();

  expect(await publicImageOrder(api, venue.slug)).toEqual({
    cover: "football-3",
    gallery: ["football-2", "football-1"],
  });

  // Mở lại form sửa: đúng danh sách
  await openVenueForm(page, venue);
  await expect(photoTiles(page)).toHaveCount(3);
  await expect(photoTiles(page).first().getByText("Ảnh bìa")).toBeVisible();

  // TC-813: gỡ rồi Huỷ thay đổi → cụm giữ ảnh cũ
  await photoTiles(page).nth(1).getByRole("button", { name: "Gỡ ảnh" }).click();
  await expect(photoTiles(page)).toHaveCount(2);
  await page.getByRole("button", { name: "Huỷ thay đổi" }).click();
  await expect(photoTiles(page)).toHaveCount(3);
  expect((await publicImageOrder(api, venue.slug)).gallery).toHaveLength(2);

  // Gỡ ảnh bìa + Lưu → không có ảnh bìa, không đôn ảnh khác lên
  await photoTiles(page).first().getByRole("button", { name: "Gỡ ảnh" }).click();
  await expect(page.getByText("Ảnh bìa", { exact: true })).toHaveCount(0);
  await saveButton(page).click();
  await expect(page.getByText(/Đã lưu cụm sân/)).toBeVisible();
  expect(await publicImageOrder(api, venue.slug)).toEqual({
    cover: null,
    gallery: ["football-2", "football-1"],
  });
  // Không mở trang công khai của cụm vừa tạo: getVenue chỉ phục vụ slug có trong danh sách sitemap, được
  // cache 5 phút (design 5.1), nên cụm mới tạo trả 404 tới khi hết cache. Nhánh "không bìa → minh hoạ
  // theo môn" do venue-photos.test.tsx và venue-card.test.tsx kiểm.
});

test("TC-804: chọn 3 file → xem trước + tiến độ, tải nối tiếp, Lưu gửi { mediaId, alt } đúng thứ tự", async ({
  page,
}) => {
  const venue = await newVenue();
  await mockMediaStatus(page);
  const tracker = trackConcurrency();
  let nextId = 100;
  const gates: Array<() => void> = [];
  await page.route(UPLOAD_URL, async (route) => {
    tracker.enter();
    await new Promise<void>((release) => gates.push(release)); // giữ response tới khi test cho qua
    tracker.leave();
    await uploadOk(route, nextId++);
  });
  const saved = await captureSave(page, venue);
  await openVenueForm(page, venue);

  await dropzoneInput(page).setInputFiles([png("a.png"), png("b.png"), png("c.png")]);
  await expect(photoTiles(page)).toHaveCount(3);
  await expect(page.getByRole("progressbar")).toHaveCount(3);
  await expect.poll(() => gates.length).toBe(1); // chỉ 1 request chạy cùng lúc
  for (let i = 0; i < 3; i++) {
    await expect.poll(() => gates.length).toBe(i + 1);
    gates[i]();
  }
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  expect(tracker.state.max).toBe(1);
  await expect(page.getByText("Ảnh tải lên", { exact: true })).toHaveCount(3);

  await photoTiles(page).first().getByLabel("Mô tả ảnh (không bắt buộc)").fill("Cổng chính");
  await saveButton(page).click();
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({
    coverImage: null,
    gallery: [
      { mediaId: 100, alt: "Cổng chính" },
      { mediaId: 101, alt: null },
      { mediaId: 102, alt: null },
    ],
  });
});

test("TC-805: 415 / 413 / 422 báo đúng câu ở từng ô, file thứ 4 vẫn tải xong", async ({ page }) => {
  const venue = await newVenue();
  await mockMediaStatus(page);
  const replies = [
    (r: import("@playwright/test").Route) => uploadError(r, 415, "MEDIA_UNSUPPORTED_TYPE"),
    (r: import("@playwright/test").Route) => uploadError(r, 413, "MEDIA_FILE_TOO_LARGE"),
    (r: import("@playwright/test").Route) => uploadError(r, 422, "MEDIA_DIMENSIONS_TOO_SMALL"),
    (r: import("@playwright/test").Route) => uploadOk(r, 201),
  ];
  let call = 0;
  await page.route(UPLOAD_URL, (route) => replies[call++](route));
  await openVenueForm(page, venue);

  await dropzoneInput(page).setInputFiles([png("1.png"), png("2.png"), png("3.png"), png("4.png")]);
  await expect(page.getByText("Chỉ nhận ảnh JPG, PNG hoặc WebP")).toBeVisible();
  await expect(page.getByText("Ảnh quá lớn (tối đa 5 MB)")).toBeVisible();
  await expect(page.getByText("Ảnh quá nhỏ (tối thiểu 800×500 px)")).toBeVisible();
  await expect(page.getByLabel("Mô tả ảnh (không bắt buộc)")).toHaveCount(1); // chỉ ảnh thứ 4 xong
  await expect(photoTiles(page)).toHaveCount(4);
  await expect(page.getByText(/\b(413|415|422)\b/)).toHaveCount(0);
});

test("TC-806: mất mạng → 'Không tải được ảnh', Thử lại thành công, dữ liệu form giữ nguyên", async ({
  page,
}) => {
  const venue = await newVenue();
  await mockMediaStatus(page);
  let call = 0;
  await page.route(UPLOAD_URL, (route) =>
    call++ === 0 ? route.abort("failed") : uploadOk(route, 300),
  );
  await openVenueForm(page, venue);
  await page.getByLabel("Địa chỉ").fill("77 Đường Giữ Nguyên");

  await dropzoneInput(page).setInputFiles(png("a.png"));
  await expect(page.getByText("Không tải được ảnh, vui lòng thử lại")).toBeVisible();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByText("Không tải được ảnh, vui lòng thử lại")).toHaveCount(0);
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByLabel("Mô tả ảnh (không bắt buộc)")).toBeVisible();
  await expect(page.getByLabel("Địa chỉ")).toHaveValue("77 Đường Giữ Nguyên");
});

test("TC-807: đang tải thì Lưu bị khoá kèm câu hướng dẫn; xong thì mở khoá", async ({ page }) => {
  const venue = await newVenue();
  await mockMediaStatus(page);
  // Mỗi request đang bị giữ đẩy một resolver vào mảng; test chờ có ít nhất một rồi nhả tất cả.
  const held: Array<() => void> = [];
  let released = false;
  await page.route(UPLOAD_URL, async (route) => {
    if (!released) await new Promise<void>((resolve) => held.push(resolve));
    await uploadOk(route, 400);
  });
  await openVenueForm(page, venue);

  await dropzoneInput(page).setInputFiles(png("a.png"));
  await expect(saveButton(page)).toBeDisabled();
  await expect(page.getByText("Đang tải ảnh, vui lòng chờ")).toBeVisible();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  released = true;
  held.splice(0).forEach((resolve) => resolve());
  await expect(saveButton(page)).toBeEnabled();
  await expect(page.getByText("Đang tải ảnh, vui lòng chờ")).toHaveCount(0);
});

test("TC-808: cụm đã đủ 5 ảnh → chọn thêm file không gửi request, hiện câu giới hạn", async ({
  page,
}) => {
  const venue = await newVenue({
    coverImage: "football-1",
    gallery: ["football-2", "football-3", "football-4", "football-5"],
  });
  await mockMediaStatus(page);
  let posts = 0;
  await page.route(UPLOAD_URL, (route) => {
    posts += 1;
    return uploadOk(route, 1);
  });
  await openVenueForm(page, venue);
  await expect(photoTiles(page)).toHaveCount(5);

  await dropzoneInput(page).setInputFiles(png("a.png"));
  await expect(page.getByText(LIMIT_MESSAGE)).toBeVisible();
  expect(posts).toBe(0);
  await expect(photoTiles(page)).toHaveCount(5);
});

test("TC-809: tài khoản demo → vùng tải khoá, ảnh mẫu vẫn dùng được", async ({ page }) => {
  const venue = await newVenue();
  await mockMediaStatus(page, "DEMO_READONLY");
  await openVenueForm(page, venue);
  await expect(page.getByText("Tài khoản demo không được thực hiện thao tác này")).toBeVisible();
  await expect(dropzoneInput(page)).toBeDisabled();
  await page.getByRole("button", { name: "Chọn ảnh mẫu" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Quả bóng đá trên mặt cỏ/ })
    .click();
  await page.keyboard.press("Escape");
  await expect(photoTiles(page)).toHaveCount(1);
});

test("TC-810: kéo thả bằng chuột đổi thứ tự, Lưu và trang công khai theo thứ tự đó", async ({
  page,
  request: api,
}) => {
  const venue = await newVenue({
    coverImage: null,
    gallery: ["football-1", "football-2", "football-3"],
  });
  // Màn hình cao để cả hàng ảnh đầu và hàng ảnh thứ hai cùng nằm trong khung nhìn: toạ độ chuột ngoài
  // khung nhìn sẽ không kéo được gì
  await page.setViewportSize({ width: 1280, height: 2200 });
  await openVenueForm(page, venue);
  await expect(photoTiles(page)).toHaveCount(3);
  await photoList(page).scrollIntoViewIfNeeded();

  const handle = photoTiles(page).nth(2).locator(".cursor-grab");
  const target = photoTiles(page).nth(0);
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 - 10, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 15 });
  await page.mouse.up();

  await saveButton(page).click();
  await expect(page.getByText(/Đã lưu cụm sân/)).toBeVisible();
  const order = await publicImageOrder(api, venue.slug);
  expect(order.gallery[0]).toBe("football-3");
  expect(order.gallery).toHaveLength(3);
});

test("TC-812: chỉ dùng bàn phím — Tab tới vùng tải, Enter mở hộp chọn file, focus nhìn thấy", async ({
  page,
}) => {
  const venue = await newVenue({ coverImage: "football-1", gallery: ["football-2"] });
  await mockMediaStatus(page);
  await openVenueForm(page, venue);

  await dropzoneInput(page).focus();
  await expect(dropzoneInput(page)).toBeFocused();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.keyboard.press("Enter"),
  ]);
  expect(chooser.isMultiple()).toBe(true);
  // Tab tiếp tới nút "Chọn ảnh mẫu" rồi tới nút trong ô ảnh đầu tiên
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Chọn ảnh mẫu" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(photoTiles(page).first().getByRole("button", { name: "Gỡ ảnh" })).toBeFocused();
});

test("TC-814: ảnh ở /, /venues, /venues/[slug] đều tải được, không lỗi hostname / ảnh 4xx", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /hostname|not configured|Failed to load resource/i.test(message.text())
    ) {
      problems.push(message.text());
    }
  });
  page.on("response", (response) => {
    if (response.url().includes("/_next/image") && response.status() >= 400) {
      problems.push(`${response.status()} ${response.url()}`);
    }
  });
  for (const path of ["/", "/venues", "/venues/nha-thi-dau-binh-minh"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(async () => {
      const images = Array.from(document.images);
      for (const img of images) {
        img.scrollIntoView();
        img.loading = "eager";
      }
      await Promise.all(images.map((img) => img.decode().catch(() => undefined)));
    });
    const broken = await page.evaluate(() =>
      Array.from(document.images)
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.currentSrc || img.src),
    );
    expect(broken, `${path}: ảnh hỏng`).toEqual([]);
  }
  expect(problems).toEqual([]);
});

test("TC-815: form sửa — skeleton → lỗi + Thử lại → có dữ liệu; cụm không ảnh hiện trạng thái rỗng", async ({
  page,
}) => {
  const venue = await newVenue();
  let mode: "hold" | "fail" | "ok" = "hold";
  // Giữ mọi GET đến trước khi nhả (trang có thể gọi nhiều lần); request đến sau khi nhả đi thẳng nhánh fail.
  const held: Array<() => void> = [];
  await page.route(new RegExp(`/api/admin/venues/${venue.id}$`), async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    if (mode === "hold") {
      await new Promise<void>((resolve) => held.push(resolve));
    }
    if (mode === "hold") mode = "fail";
    if (mode === "fail") {
      return route.fulfill({
        status: 500,
        contentType: "application/json",
        json: { error: { code: "INTERNAL_ERROR", message: "technical" } },
      });
    }
    return route.fallback();
  });
  await page.goto(`/admin/venues/${venue.id}`);
  await expect(page.getByText("Đang tải thông tin cụm sân")).toBeAttached();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  mode = "fail";
  held.splice(0).forEach((resolve) => resolve());
  await expect(page.getByRole("button", { name: "Thử lại" })).toBeVisible({ timeout: 20_000 });
  mode = "ok";
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByLabel("Tên cụm sân")).toHaveValue(venue.name);
  await expect(
    page.getByText("Chưa có ảnh. Kéo thả ảnh vào đây, chọn ảnh từ máy hoặc chọn ảnh mẫu"),
  ).toBeVisible();
});

test.describe("quyền truy cập (TC-816)", () => {
  test("chưa đăng nhập → chuyển /login", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      baseURL: E2E_WEB_URL,
    });
    const page = await context.newPage();
    await page.goto("/admin/venues");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("#venue-media-input")).toHaveCount(0);
    await context.close();
  });

  test("khách hàng bị chặn, không thấy vùng tải ảnh", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: ACCOUNTS.customer.file,
      baseURL: E2E_WEB_URL,
    });
    const page = await context.newPage();
    await page.goto("/admin/venues/new");
    await expect(
      page.getByRole("heading", { level: 1, name: "Bạn không có quyền truy cập trang này" }),
    ).toBeVisible();
    await expect(page.locator("#venue-media-input")).toHaveCount(0);
    await context.close();
  });
});
