import type { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";
import { deferred, sleep } from "./pricingFixtures";

// Kỹ thuật test đồng thời TẤT ĐỊNH (design booking 2.8, my-account 2.7): transaction của test giữ
// một khoá dòng, poll information_schema.innodb_trx tới khi đủ số request đang LOCK WAIT, rồi nhả.

// Transaction test giữ khoá dòng cho tới khi gọi `release` (gọi nhiều lần vô hại).
export const hold = async (lockSql: (tx: Prisma.TransactionClient) => Promise<unknown>) => {
  const held = deferred();
  const release = deferred();
  const holder = prisma.$transaction(
    async (tx) => {
      await lockSql(tx);
      held.resolve();
      await release.promise;
    },
    { timeout: 20_000 },
  );
  await held.promise;
  return {
    release: async () => {
      release.resolve();
      await holder;
    },
  };
};

// Số transaction InnoDB đang chờ khoá dòng. Test chạy tuần tự (fileParallelism: false) nên mọi
// transaction đang chờ là request của test.
export const lockWaitCount = async (): Promise<number> => {
  const rows = await prisma.$queryRaw<{ n: bigint | number }[]>`
    SELECT COUNT(*) AS n FROM information_schema.innodb_trx WHERE trx_state = 'LOCK WAIT'`;
  return Number(rows[0]?.n ?? 0);
};

// Poll tới khi có ít nhất `expected` transaction chờ khoá (hạn nhỏ hơn LOCK_WAIT_TIMEOUT_SECONDS).
// 100 ms giữa hai lần poll: poll dày hơn làm request supertest không chen được vào vòng sự kiện.
const POLL_MS = 100;
export const waitForLockWaits = async (expected: number, timeoutMs = 3_000): Promise<number> => {
  const deadline = performance.now() + timeoutMs;
  let n = await lockWaitCount();
  while (n < expected && performance.now() < deadline) {
    await sleep(POLL_MS);
    n = await lockWaitCount();
  }
  return n;
};

// information_schema.innodb_trx là BỘ ĐỆM, InnoDB làm mới tối đa mỗi 100 ms: đọc ngay sau vòng trước
// có thể còn thấy transaction đã xong. Ca tất định phân biệt "1 rồi 2 request chờ" gọi hàm này
// trước khi giữ khoá, để số đếm bắt đầu từ 0 thật (không trông vào bản đệm cũ).
export const waitForNoLockWaits = async (timeoutMs = 3_000): Promise<void> => {
  const deadline = performance.now() + timeoutMs;
  while ((await lockWaitCount()) > 0 && performance.now() < deadline) {
    await sleep(POLL_MS);
  }
};

// Gửi ngay một request supertest (gọi .then) và trả Promise kết quả
export const fire = <T>(req: PromiseLike<T>): Promise<T> => Promise.resolve(req);
