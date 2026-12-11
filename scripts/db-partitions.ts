/** 例行运行：pnpm db:partitions。定点回填：pnpm db:partitions 2028-01。 */
import { drizzle } from 'drizzle-orm/node-postgres';

import { databaseUrl, describeTarget } from './lib/db.js';
import { maintainEventPartitions } from './lib/event-partitions.js';

const db = drizzle(databaseUrl());
try {
  const args = process.argv.slice(2);
  if (args.length > 1) throw new Error('用法：pnpm db:partitions [YYYY-MM]');
  console.log(`== learning_events 月分区（目标 ${describeTarget()}）==`);
  await maintainEventPartitions(db, args[0]);
} catch (err) {
  console.error('分区维护失败：', err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
