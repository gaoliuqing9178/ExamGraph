-- Postgres 容器首次启动时执行（仅在数据卷为空时运行一次）。
-- 表结构由 DB-01 的 Drizzle 迁移负责，此处只做与业务无关的初始化。

-- gen_random_uuid() 在 PG13+ 内置；pgcrypto 仅作为显式声明与兼容兜底
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 统一时区，避免按月分区边界随容器默认时区漂移
ALTER DATABASE examgraph SET timezone TO 'Asia/Shanghai';

-- pg-boss 会自行创建 pgboss schema，此处不预建，避免与其迁移冲突
