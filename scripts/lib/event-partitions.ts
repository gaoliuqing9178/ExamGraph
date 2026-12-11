import { sql, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/** 只认实际挂在父表下的分区。同名独立表会让 CREATE 报错并回滚。 */
function attached(name: SQL | string): SQL {
  return sql`EXISTS (
    SELECT 1 FROM pg_catalog.pg_inherits
    WHERE inhparent = 'public.learning_events'::regclass
      AND inhrelid = to_regclass('public.' || ${name})
  )`;
}

/** 不传月份时，从初始迁移首月补齐到本月之后的三个月，停调后也能追上。 */
export async function missingEventPartitions<T extends Record<string, unknown>>(
  db: NodePgDatabase<T>,
  month?: string,
) {
  if (month !== undefined && !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new Error('用法：pnpm db:partitions [YYYY-MM]');
  }
  const months =
    month !== undefined
      ? sql`SELECT ${`${month}-01`}::date::timestamp AS start_at`
      : sql`SELECT generate_series(least(timestamp '2026-01-01', this_month),
            this_month + interval '3 months', interval '1 month') AS start_at
          FROM (SELECT date_trunc('month', now() AT TIME ZONE interval '+08:00') AS this_month) clock`;
  const result = await db.execute<{ name: string; lower: string; upper: string }>(sql`
    WITH months AS (${months}), bounds AS (
      SELECT 'learning_events_' || to_char(start_at, 'YYYY_MM') AS name,
             to_char(start_at, 'YYYY-MM-DD') || ' 00:00:00+08' AS lower,
             to_char(start_at + interval '1 month', 'YYYY-MM-DD') || ' 00:00:00+08' AS upper
      FROM months
    )
    SELECT name, lower, upper FROM bounds WHERE NOT ${attached(sql`bounds.name`)} ORDER BY lower
  `);
  return result.rows;
}

export async function maintainEventPartitions<T extends Record<string, unknown>>(
  db: NodePgDatabase<T>,
  month?: string,
): Promise<void> {
  const missing = await missingEventPartitions(db, month);
  if (!missing.length) console.log('月份分区已就绪');
  for (const { name, lower, upper } of missing) {
    const child = sql`public.${sql.identifier(name)}`;
    const moved = await db.transaction(async (tx) => {
      // 每月单独提交。先锁父表阻止新事件路由，再锁 DEFAULT 防止直接写入。
      await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
      await tx.execute(sql`LOCK TABLE ONLY public.learning_events IN ACCESS EXCLUSIVE MODE`);
      if ((await tx.execute(sql`SELECT 1 WHERE ${attached(name)}`)).rows.length) return null;
      await tx.execute(sql`LOCK TABLE public.learning_events_default IN ACCESS EXCLUSIVE MODE`);

      await tx.execute(sql`CREATE TABLE ${child} (LIKE public.learning_events INCLUDING DEFAULTS)`);
      // LIKE 保证两边列顺序相同，显式搬整行以保留原 id，不消耗 bigserial。
      const rows = await tx.execute(sql`
        WITH moved AS (
          DELETE FROM public.learning_events_default WHERE at >= ${lower} AND at < ${upper} RETURNING *
        ) INSERT INTO ${child} SELECT * FROM moved
      `);
      // 分区 DDL 要求字面量，交给方言转义。ATTACH 同时继承父表的索引与外键。
      await tx.execute(
        sql`ALTER TABLE public.learning_events ATTACH PARTITION ${child}
        FOR VALUES FROM (${lower}) TO (${upper})`.inlineParams(),
      );
      return rows.rowCount;
    });
    if (moved !== null) console.log(`${name} 已挂接，从 DEFAULT 迁回 ${moved} 行`);
  }
}
