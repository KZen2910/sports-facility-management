import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { signAccessToken } from "./auth.token";

const SEVEN_DAYS_S = 7 * 24 * 60 * 60;

describe("signAccessToken (TC-112)", () => {
  it("ký HS256, sub là id dạng chuỗi, có role, hạn đúng 7 ngày", () => {
    const token = signAccessToken({ id: 12, role: Role.STAFF });
    const decoded = jwt.decode(token, { complete: true });
    expect(decoded?.header.alg).toBe("HS256");

    const payload = jwt.verify(token, process.env["JWT_SECRET"] ?? "", {
      algorithms: ["HS256"],
    });
    if (typeof payload === "string") throw new Error("payload phải là object");
    expect(payload.sub).toBe("12");
    expect(payload["role"]).toBe("STAFF");
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(SEVEN_DAYS_S);
  });
});
