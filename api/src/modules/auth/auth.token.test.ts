import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { Role } from "../../generated/prisma/enums";
import { signAccessToken } from "./auth.token";

const SID = "AAAAAAAAAAAAAAAAAAAAAA";
const SEVEN_DAYS_S = 7 * 24 * 60 * 60;

describe("signAccessToken (TC-112)", () => {
  it("ký HS256, sub là id dạng chuỗi, có role, hạn đúng 7 ngày", () => {
    const token = signAccessToken({ id: 12, role: Role.STAFF, tokenVersion: 0, sessionId: SID });
    const decoded = jwt.decode(token, { complete: true });
    expect(decoded?.header.alg).toBe("HS256");

    const payload = jwt.verify(token, process.env["JWT_SECRET"] ?? "", {
      algorithms: ["HS256"],
    });
    if (typeof payload === "string") throw new Error("payload phải là object");
    expect(payload.sub).toBe("12");
    expect(payload["role"]).toBe("STAFF");
    // my-account TC-063 (ADR-0008): claim tv = token_version
    expect(payload["tv"]).toBe(0);
    // account-tabs ADR-0030: claim sid = sessions.id
    expect(payload["sid"]).toBe(SID);
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(SEVEN_DAYS_S);
  });
});

describe("signAccessToken – claim tv (my-account ADR-0008)", () => {
  it("tv đúng bằng tokenVersion truyền vào", () => {
    const token = signAccessToken({ id: 12, role: Role.CUSTOMER, tokenVersion: 3, sessionId: SID });
    const payload = jwt.decode(token);
    if (payload === null || typeof payload === "string") throw new Error("payload phải là object");
    expect(payload["tv"]).toBe(3);
  });
});
