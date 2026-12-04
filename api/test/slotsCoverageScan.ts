import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

// Bộ quét AST cho `slots.coverage.test.ts` (design realtime-slots 2.4 "Chống quên phát"): tìm mọi lệnh
// GHI vào các bảng ảnh hưởng lưới giờ trống và mọi lời gọi `publishSlots` trong mã nguồn (không tính
// test, thư mục generated). Chỉ đọc cây cú pháp: chú thích và tên biến không bị tính nhầm.

export const MODELS = [
  "booking",
  "recurringBooking",
  "court",
  "venue",
  "sport",
  "priceRule",
] as const;
const WRITE_METHODS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "upsert",
  "delete",
  "deleteMany",
]);
const TABLES = "bookings|recurring_bookings|courts|venues|sports|price_rules";
const RAW_WRITE = new RegExp(
  String.raw`\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(${TABLES})\b`,
  "i",
);

export type WriteSite = { file: string; fn: string; what: string };
export type PublishCall = {
  file: string;
  fn: string;
  insideTransaction: boolean;
};

const listSources = (dir: string): string[] => {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "generated") continue;
      out.push(...listSources(full));
    } else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name) && !name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
};

// Tên hàm có tên gần nhất bao quanh node (function, method, hoặc biến gán arrow / function)
const enclosingName = (node: ts.Node): string => {
  for (let cur: ts.Node | undefined = node.parent; cur; cur = cur.parent) {
    if ((ts.isFunctionDeclaration(cur) || ts.isMethodDeclaration(cur)) && cur.name) {
      return cur.name.getText();
    }
    if (
      ts.isVariableDeclaration(cur) &&
      cur.initializer &&
      (ts.isArrowFunction(cur.initializer) || ts.isFunctionExpression(cur.initializer))
    ) {
      return cur.name.getText();
    }
  }
  return "<module>";
};

const calleeName = (call: ts.CallExpression): string => {
  const expr = call.expression;
  if (ts.isPropertyAccessExpression(expr)) return expr.name.text;
  if (ts.isIdentifier(expr)) return expr.text;
  return "";
};

// Lời gọi nằm trong callback truyền cho `$transaction(...)` hoặc `withDeadlockRetry(...)`?
const insideTransactionCallback = (node: ts.Node): boolean => {
  for (let cur: ts.Node | undefined = node.parent; cur; cur = cur.parent) {
    if (
      (ts.isArrowFunction(cur) || ts.isFunctionExpression(cur)) &&
      cur.parent &&
      ts.isCallExpression(cur.parent) &&
      cur.parent.arguments.includes(cur as ts.Expression)
    ) {
      const name = calleeName(cur.parent);
      if (name === "$transaction" || name === "withDeadlockRetry") return true;
    }
  }
  return false;
};

export type ScanResult = { writes: WriteSite[]; publishes: PublishCall[] };

export const scanSources = (root: string): ScanResult => {
  const writes: WriteSite[] = [];
  const publishes: PublishCall[] = [];
  for (const path of listSources(root)) {
    const file = relative(root, path).split(sep).join("/");
    const source = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const expr = node.expression;
        // <x>.<model>.<method>(...)
        if (
          ts.isPropertyAccessExpression(expr) &&
          WRITE_METHODS.has(expr.name.text) &&
          ts.isPropertyAccessExpression(expr.expression) &&
          (MODELS as readonly string[]).includes(expr.expression.name.text)
        ) {
          writes.push({
            file,
            fn: enclosingName(node),
            what: `${expr.expression.name.text}.${expr.name.text}`,
          });
        }
        if (
          ts.isIdentifier(expr) &&
          expr.text === "publishSlots" &&
          file !== "modules/browse/slots.events.ts"
        ) {
          publishes.push({
            file,
            fn: enclosingName(node),
            insideTransaction: insideTransactionCallback(node),
          });
        }
      }
      // SQL thô: mọi chuỗi / template có INSERT INTO | UPDATE | DELETE FROM <bảng>
      if (
        (ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isStringLiteral(node) ||
          ts.isTemplateHead(node)) &&
        RAW_WRITE.test(node.text)
      ) {
        writes.push({
          file,
          fn: enclosingName(node),
          what: `raw:${RAW_WRITE.exec(node.text)?.[2]?.toLowerCase() ?? ""}`,
        });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return { writes, publishes };
};
