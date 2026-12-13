import type { Role } from "../generated/prisma/enums";

// Thêm vào kiểu Request của Express:
// - req.user: do requireAuth gán
// - req.validated: kết quả validate(schema, "query" | "params") (Express 5 không cho gán req.query);
//   controller ép kiểu theo schema tương ứng, như với req.body.
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        role: Role;
        // users.token_version lúc requireAuth đọc (ADR-0008): đổi mật khẩu dùng để ghi có điều kiện
        tokenVersion: number;
        // sessions.id (claim `sid`, ADR-0030) của phiên đang dùng
        sessionId: string;
      };
      validated?: {
        query?: unknown;
        params?: unknown;
      };
    }
  }
}

export {};
