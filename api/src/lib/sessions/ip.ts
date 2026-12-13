import { isIP } from "node:net";

// IP rút gọn để hiện trong danh sách phiên (account-tabs design 9.4.7, BR-18). IP đầy đủ KHÔNG BAO GIỜ
// được ghi vào DB hay log.
//   IPv4            1.2.3.4              → "1.2.3.x"
//   IPv4 ánh xạ     ::ffff:1.2.3.4       → "1.2.3.x"
//   IPv6            2001:db8:abcd:12::1  → "2001:db8:abcd::/48"
//   rỗng / hỏng / undefined → null
export const truncateIp = (ip: string | undefined | null): string | null => {
  if (typeof ip !== "string") return null;
  const value = ip.trim();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(value);
  const candidate = mapped?.[1] ?? value;
  const version = isIP(candidate);
  if (version === 4) {
    const parts = candidate.split(".");
    return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
  }
  if (version === 6) return `${expandIpv6(candidate).slice(0, 3).join(":")}::/48`;
  return null;
};

// Đủ 8 nhóm, bỏ số 0 đứng đầu mỗi nhóm ("2001:0db8::1" → 2001, db8, 0, 0, 0, 0, 0, 1)
const expandIpv6 = (ip: string): string[] => {
  const zone = ip.split("%")[0] ?? ip;
  const [head = "", tail] = zone.split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const fill = tail === undefined ? 0 : 8 - left.length - right.length;
  const groups = [...left, ...Array<string>(Math.max(0, fill)).fill("0"), ...right];
  return groups.map((g) => g.replace(/^0+(?=.)/, "").toLowerCase());
};
