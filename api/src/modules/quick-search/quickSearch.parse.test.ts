import { describe, expect, it } from "vitest";
import { escapeLike } from "../../lib/like";
import { bookingCodeOf, foldVi, matchedByOf, parseQuery } from "./quickSearch.parse";

// TC-133..136 (ux-power BE-11): hàm thuần, không DB

describe("TC-133: nhận dạng mã đơn", () => {
  it.each([
    ["123", 123],
    ["#123", 123],
    ["#000123", 123],
    ["0000000042", 42],
    ["2147483647", 2_147_483_647],
  ])("%s → code %i", (q, code) => {
    expect(bookingCodeOf(q)).toBe(code);
    expect(parseQuery(q).code).toBe(code);
  });

  it.each(["12a", "#", "##1", "# 1", "1 2", "2147483648", "12345678901", "0", "#0", "an"])(
    "%s không phải mã đơn (rơi về tìm theo SĐT / chữ, không lỗi)",
    (q) => {
      expect(bookingCodeOf(q)).toBeNull();
      expect(parseQuery(q).code).toBeNull();
    },
  );

  it("vượt INT vẫn có phoneDigits và text để tìm tiếp", () => {
    const p = parseQuery("2147483648");
    expect(p.code).toBeNull();
    expect(p.phoneDigits).toBe("2147483648");
    expect(p.kinds).toEqual(["phone", "text"]);
  });

  it("kinds: code + phone + text theo thứ tự cố định", () => {
    expect(parseQuery("#000123").kinds).toEqual(["code", "text"]);
    expect(parseQuery("123").kinds).toEqual(["code", "phone", "text"]);
    expect(parseQuery("nguyen an").kinds).toEqual(["text"]);
  });
});

describe("TC-134: chuẩn hoá SĐT", () => {
  it.each(["+84 901 234 567", "0901 234 567", "0901234567", "0901   234  567", "+84901234567"])(
    "%j → 0901234567",
    (q) => {
      // schema đã cắt / gộp khoảng trắng; hàm vẫn chịu được khoảng trắng thừa
      expect(parseQuery(q.trim()).phoneDigits).toBe("0901234567");
    },
  );

  it("không phải số → null", () => {
    expect(parseQuery("nguyen.an@").phoneDigits).toBeNull();
    expect(parseQuery("#abc").phoneDigits).toBeNull();
  });
});

describe("TC-135: foldVi", () => {
  it("mọi dạng của 'Đêm Xanh' cùng một chuỗi gấp", () => {
    const forms = [
      "Đêm Xanh",
      "ĐÊM XANH",
      "đêm xanh",
      "dem xanh",
      "Đêm Xanh".normalize("NFD"),
      "đêm xanh".normalize("NFD"),
    ];
    for (const f of forms) expect(foldVi(f)).toBe("dem xanh");
  });

  it("bỏ dấu tiếng Việt khác", () => {
    expect(foldVi("Nguyễn Văn Ân")).toBe("nguyen van an");
    expect(foldVi("Bình Minh")).toBe("binh minh");
  });
});

describe("TC-136: thoát %, _ và dấu gạch ngược cho LIKE", () => {
  it.each(["%", "_", "\\", "a%b_c\\d"])("%s được coi là ký tự thường", (q) => {
    expect(parseQuery(q).text).toBe(escapeLike(q));
  });
  it("'%' thành dấu gạch ngược + '%'", () => {
    expect(parseQuery("%").text).toBe(String.raw`\%`);
  });
});

describe("matchedByOf", () => {
  const user = { name: "Nguyễn Văn An", phone: "0901234567", email: "an.nguyen@gmail.com" };
  it("họ tên trước, rồi SĐT, rồi email, mặc định họ tên", () => {
    expect(matchedByOf(user, parseQuery("van an"), "van an")).toBe("name");
    expect(matchedByOf(user, parseQuery("0901234"), "0901234")).toBe("phone");
    expect(matchedByOf(user, parseQuery("an.nguyen@"), "an.nguyen@")).toBe("email");
    expect(matchedByOf(user, parseQuery("zzz"), "zzz")).toBe("name");
  });
});
