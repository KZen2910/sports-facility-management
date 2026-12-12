import { z, type ZodType } from "zod";
import { ROUTES, type ErrorDoc, type RouteDoc } from "./openapi.routes";

// Dựng tài liệu OpenAPI 3.1 từ ROUTES + schema Zod (z.toJSONSchema của Zod 4, JSON Schema 2020-12 –
// đúng phiên bản OpenAPI 3.1 dùng). Không cần thư viện ngoài. Chỉ mô tả phía request (io: "input":
// dữ liệu client gửi, trước khi Zod ép kiểu / biến đổi); response mô tả bằng lời + mã lỗi.

type JsonSchema = Record<string, unknown>;

export const OPENAPI_VERSION = "3.1.0";

// Tên cookie phiên (= ACCESS_TOKEN_COOKIE trong lib/authCookie.ts; test kiểm hai giá trị khớp). Không
// import authCookie vì file đó nạp config/env: script `npm run openapi` phải chạy được khi không có .env.
export const ACCESS_TOKEN_COOKIE = "access_token";

const toJsonSchema = (schema: ZodType): JsonSchema => {
  const json = z.toJSONSchema(schema, {
    io: "input",
    // preprocess / transform / custom: không biểu diễn được → {} (chấp nhận mọi giá trị)
    unrepresentable: "any",
  }) as JsonSchema;
  delete json["$schema"];
  return json;
};

type Parameter = {
  name: string;
  in: "path" | "query";
  required: boolean;
  schema: JsonSchema;
};

// Tách schema object (params / query) thành danh sách parameter của OpenAPI
const toParameters = (schema: ZodType | undefined, location: "path" | "query"): Parameter[] => {
  if (!schema) return [];
  const json = toJsonSchema(schema);
  const properties = (json["properties"] ?? {}) as Record<string, JsonSchema>;
  const required = new Set((json["required"] ?? []) as string[]);
  return Object.entries(properties).map(([name, propertySchema]) => ({
    name,
    in: location,
    required: location === "path" || required.has(name),
    schema: propertySchema,
  }));
};

const STATUS_TEXT: Record<number, string> = {
  400: "Dữ liệu không hợp lệ",
  401: "Chưa đăng nhập hoặc phiên hết hạn",
  403: "Không có quyền",
  404: "Không tìm thấy",
  408: "Hết thời gian chờ nhận dữ liệu",
  409: "Xung đột dữ liệu",
  413: "Dữ liệu gửi lên quá lớn",
  415: "Định dạng không được hỗ trợ",
  422: "Vi phạm quy tắc nghiệp vụ",
  429: "Quá nhiều request",
  500: "Lỗi hệ thống",
  502: "Dịch vụ bên ngoài (lưu ảnh) lỗi",
  503: "Hệ thống đang bận, thử lại sau",
};

// Gộp mã lỗi cùng status (lỗi chung + lỗi riêng của route), giữ thứ tự, bỏ trùng
const mergeErrors = (errors: readonly ErrorDoc[]): Map<number, string[]> => {
  const byStatus = new Map<number, string[]>();
  for (const { status, codes } of errors) {
    const list = byStatus.get(status) ?? [];
    for (const code of codes) if (!list.includes(code)) list.push(code);
    byStatus.set(status, list);
  }
  return byStatus;
};

export const errorsOf = (route: RouteDoc): Map<number, string[]> => {
  const common: ErrorDoc[] = [];
  if (route.params || route.query || route.body)
    common.push({ status: 400, codes: ["BAD_REQUEST"] });
  if (route.access !== "public") {
    common.push({ status: 401, codes: ["UNAUTHORIZED", "SESSION_EXPIRED"] });
  }
  if (Array.isArray(route.access)) common.push({ status: 403, codes: ["FORBIDDEN"] });
  const tail: ErrorDoc[] = [
    { status: 429, codes: ["TOO_MANY_REQUESTS"] },
    { status: 500, codes: ["INTERNAL_ERROR"] },
  ];
  const merged = mergeErrors([...common, ...(route.errors ?? []), ...tail]);
  return new Map([...merged.entries()].sort(([a], [b]) => a - b));
};

const errorResponse = (status: number, codes: string[]) => ({
  description: `${STATUS_TEXT[status] ?? "Lỗi"}. Mã lỗi: ${codes.join(", ")}`,
  content: {
    "application/json": {
      schema: {
        allOf: [
          { $ref: "#/components/schemas/ErrorResponse" },
          {
            type: "object",
            properties: {
              error: { type: "object", properties: { code: { type: "string", enum: codes } } },
            },
          },
        ],
      },
    },
  },
});

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const successResponse = (route: RouteDoc) =>
  route.success.status === 204
    ? { description: route.success.description }
    : {
        description: route.success.description,
        content:
          route.successContentType === "text/event-stream"
            ? { "text/event-stream": { schema: { type: "string" } } }
            : route.successContentType === XLSX_CONTENT_TYPE
              ? { [XLSX_CONTENT_TYPE]: { schema: { type: "string", format: "binary" } } }
              : { "application/json": { schema: { $ref: "#/components/schemas/DataResponse" } } },
      };

const accessText = (route: RouteDoc): string => {
  if (route.access === "public") return "Công khai, không cần đăng nhập.";
  if (route.access === "auth") return "Cần đăng nhập (mọi vai trò).";
  return `Cần đăng nhập, vai trò: ${route.access.join(", ")}.`;
};

const operationOf = (route: RouteDoc) => {
  const responses: Record<string, unknown> = {
    [String(route.success.status)]: successResponse(route),
  };
  for (const [status, codes] of errorsOf(route)) {
    responses[String(status)] = errorResponse(status, codes);
  }
  const parameters = [...toParameters(route.params, "path"), ...toParameters(route.query, "query")];
  return {
    tags: [route.tag],
    summary: route.summary,
    description: accessText(route),
    operationId: `${route.method}${route.path.replace(/[^a-zA-Z0-9]+(.)?/g, (_m, c: string | undefined) => (c ?? "").toUpperCase())}`,
    // Công khai: security rỗng ghi đè security chung (cookie)
    security: route.access === "public" ? [] : [{ cookieAuth: [] }],
    ...(parameters.length > 0 ? { parameters } : {}),
    ...(route.binaryBody
      ? {
          requestBody: {
            required: true,
            description: route.binaryBody.description,
            content: { [XLSX_CONTENT_TYPE]: { schema: { type: "string", format: "binary" } } },
          },
        }
      : {}),
    ...(route.multipartBody
      ? {
          requestBody: {
            required: true,
            description: route.multipartBody.description,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: [route.multipartBody.field],
                  additionalProperties: false,
                  properties: { [route.multipartBody.field]: { type: "string", format: "binary" } },
                },
              },
            },
          },
        }
      : {}),
    ...(route.body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: toJsonSchema(route.body) } },
          },
        }
      : {}),
    responses,
  };
};

export type OpenApiDocument = {
  openapi: string;
  info: Record<string, unknown>;
  servers: { url: string; description?: string }[];
  tags: { name: string }[];
  security: Record<string, string[]>[];
  paths: Record<string, Record<string, unknown>>;
  components: Record<string, unknown>;
};

export const buildOpenApiDocument = (
  routes: readonly RouteDoc[] = ROUTES,
  version = "0.1.0",
): OpenApiDocument => {
  const paths: Record<string, Record<string, unknown>> = {};
  const tags: string[] = [];
  for (const route of routes) {
    paths[route.path] ??= {};
    paths[route.path]![route.method] = operationOf(route);
    if (!tags.includes(route.tag)) tags.push(route.tag);
  }
  return {
    openapi: OPENAPI_VERSION,
    info: {
      title: "Sports Facility Booking & Management API",
      version,
      description:
        "REST API đặt sân thể thao và quản lý công việc nhân viên sân. Schema request sinh từ schema " +
        "Zod mà API dùng để validate. Đăng nhập bằng POST /api/auth/login: API đặt cookie httpOnly " +
        `\`${ACCESS_TOKEN_COOKIE}\`, trình duyệt tự gửi kèm các request sau. Lỗi luôn có dạng ` +
        "`{ error: { code, message, details? } }`; tiền là chuỗi Decimal (VND), thời gian ISO 8601 UTC.",
    },
    servers: [{ url: "/", description: "Cùng origin với trang tài liệu" }],
    tags: tags.map((name) => ({ name })),
    security: [{ cookieAuth: [] }],
    paths,
    components: {
      securitySchemes: {
        cookieAuth: { type: "apiKey", in: "cookie", name: ACCESS_TOKEN_COOKIE },
      },
      schemas: {
        ErrorResponse: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: {
                  type: "string",
                  description: "Mã lỗi máy đọc (frontend dịch sang tiếng Việt)",
                },
                message: { type: "string" },
                details: {
                  type: "array",
                  description: "Lỗi từng trường khi 400 BAD_REQUEST",
                  items: {
                    type: "object",
                    properties: { field: { type: "string" }, message: { type: "string" } },
                  },
                },
              },
            },
          },
        },
        DataResponse: {
          type: "object",
          required: ["data"],
          properties: {
            data: { description: "Dữ liệu trả về" },
            meta: { type: "object", description: "Phân trang, serverTime... (tuỳ route)" },
          },
        },
      },
    },
  };
};
