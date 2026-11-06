import type { Role } from "../generated/prisma/enums";

// Thêm req.user (do requireAuth gán) vào kiểu Request của Express.
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        role: Role;
      };
    }
  }
}

export {};
