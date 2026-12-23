// Hình biểu tượng logo (mẫu B, ADR-0041), không phụ thuộc React để script sinh icon dùng được.

/** Hình của biểu tượng trong khung 32×32 (dùng chung cho SVG trong trang và ảnh sinh bằng Satori / sharp). */
export const LOGO_SHAPES = {
  /** Ô nền: bo góc 8. */
  tile: { width: 32, height: 32, rx: 8 },
  /** Chữ "S" như vạch sân, nét đều 2,8, đầu nét tròn. */
  curve:
    "M21.5 11C21.5 8.2 19 6.8 16 6.8C12.6 6.8 10.2 8.4 10.2 11C10.2 13.8 12.9 14.9 16 16C19.1 17.1 21.8 18.2 21.8 21C21.8 23.6 19.4 25.2 16 25.2C13.2 25.2 10.8 24.1 10.2 21.8",
  curveWidth: 2.8,
  /** Chấm bóng bịt đầu nét cong phía trên bên phải. */
  ball: { cx: 21.6, cy: 10.4, r: 3 },
  /** Viền mảnh quanh bóng cùng màu chữ S: bóng vàng vẫn tách khỏi ô ở cả chế độ sáng lẫn tối. */
  ballRing: 1,
} as const;
