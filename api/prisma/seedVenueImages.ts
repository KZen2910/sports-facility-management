// Seed chỉ dùng ảnh thư viện (key chuỗi), không có ảnh tải lên
type VenueImages = { coverImage: string; gallery: string[] };

// Ảnh của các cụm sân mẫu (ui-polish design-api.md): ảnh bìa + 3 ảnh bộ ảnh theo môn chính của cụm,
// mỗi cụm một ảnh bìa khác nhau để trang danh sách không lặp ảnh. Key phải có trong
// src/lib/venueImages.ts (test seedVenueImages.test.ts kiểm).

export const SEED_VENUE_IMAGES: Record<string, VenueImages> = {
  // Bóng đá mini + cầu lông: bìa bóng đá, bộ ảnh lẫn cả cầu lông
  "san-the-thao-anh-duong": {
    coverImage: "football-1",
    gallery: ["football-2", "football-3", "badminton-1"],
  },
  "clb-pickleball-sao-mai": {
    coverImage: "pickleball-1",
    gallery: ["pickleball-2", "pickleball-3", "pickleball-4"],
  },
  // Cầu lông + pickleball
  "nha-thi-dau-binh-minh": {
    coverImage: "badminton-2",
    gallery: ["badminton-3", "badminton-4", "pickleball-5"],
  },
  "san-pickleball-gio-nam": {
    coverImage: "pickleball-5",
    gallery: ["pickleball-1", "pickleball-3", "pickleball-2"],
  },
  "san-cau-long-dem-xanh": {
    coverImage: "badminton-5",
    gallery: ["badminton-1", "badminton-2", "badminton-3"],
  },
  "san-bong-hoang-hon": {
    coverImage: "football-4",
    gallery: ["football-5", "football-1", "football-2"],
  },
};

// Cụm mẫu chưa khai báo ảnh → dừng seed (thêm cụm mới phải chọn ảnh)
export const seedVenueImagesFor = (slug: string): VenueImages => {
  const images = SEED_VENUE_IMAGES[slug];
  if (!images) throw new Error(`Cụm sân mẫu "${slug}" chưa có ảnh trong prisma/seedVenueImages.ts`);
  return { coverImage: images.coverImage, gallery: [...images.gallery] };
};
