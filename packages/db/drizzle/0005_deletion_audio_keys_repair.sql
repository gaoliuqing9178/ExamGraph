-- 0005_deletion_audio_keys_repair（Codex 裁决 #4 §1）：
-- 幂等补齐旧版 `0003_media03_api04.sql` 升级而来的持久化数据库中可能缺失的
-- `candidate_audio_keys` 列（api.course_deletions / api.user_deletions）。
-- 对已经包含该列的新库无任何副作用；存量墓碑行默认回填 `'[]'::jsonb`。

ALTER TABLE api.course_deletions
  ADD COLUMN IF NOT EXISTS candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE api.user_deletions
  ADD COLUMN IF NOT EXISTS candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
