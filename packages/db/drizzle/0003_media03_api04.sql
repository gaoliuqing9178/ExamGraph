-- MEDIA-03 / API-04（D6、D7 裁决）：
-- 1. 音频全局内容缓存（api.audio_blobs）与私有节点绑定（api.node_audio_assets）解耦，
--    解决 public.audio_assets(hash PK, node_id FK CASCADE) 跨课程共享/删除冲突；
-- 2. 课程软删（api.course_deletions）与账号注销（api.user_deletions）墓碑表，
--    通过 RESTRICTIVE RLS 策略在删除瞬间撤销全部访问，保留 24h 硬删与残留验证记录；
-- 3. public.* 16 张 §3.8 契约表结构保持不变，确保 DB-01 schema-contract 零破坏。

CREATE TABLE IF NOT EXISTS api.audio_blobs (
  hash text PRIMARY KEY,
  voice_profile_id text NOT NULL,
  storage_key text NOT NULL,
  duration_ms integer NOT NULL CHECK (duration_ms >= 0),
  segments jsonb NOT NULL,
  char_count integer NOT NULL DEFAULT 0 CHECK (char_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS api.node_audio_assets (
  node_id text PRIMARY KEY REFERENCES public.nodes(id) ON DELETE CASCADE,
  course_id text NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  voice_profile_id text NOT NULL,
  hash text REFERENCES api.audio_blobs(hash),
  status text NOT NULL CHECK (status IN ('pending', 'ready', 'failed', 'none')),
  script_text text NOT NULL DEFAULT '',
  script_segments jsonb NOT NULL DEFAULT '[]'::jsonb,
  chunk_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_code text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'ready' OR hash IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS api_node_audio_assets_course_idx ON api.node_audio_assets(course_id);
CREATE INDEX IF NOT EXISTS api_node_audio_assets_hash_idx ON api.node_audio_assets(hash);

CREATE TABLE IF NOT EXISTS api.course_deletions (
  course_id text PRIMARY KEY,
  user_id text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  purge_after timestamptz NOT NULL,
  purged_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'purged', 'failed')),
  candidate_audio_hashes jsonb NOT NULL DEFAULT '[]'::jsonb,
  candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  scoped_object_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_code text
);
ALTER TABLE api.course_deletions
  ADD COLUMN IF NOT EXISTS candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS api_course_deletions_user_idx ON api.course_deletions(user_id);
CREATE INDEX IF NOT EXISTS api_course_deletions_status_idx ON api.course_deletions(status, purge_after);

CREATE TABLE IF NOT EXISTS api.user_deletions (
  user_id text PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now(),
  purge_after timestamptz NOT NULL,
  purged_at timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'purged', 'failed')),
  candidate_audio_hashes jsonb NOT NULL DEFAULT '[]'::jsonb,
  candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  scoped_object_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  error_code text
);
ALTER TABLE api.user_deletions
  ADD COLUMN IF NOT EXISTS candidate_audio_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS api_user_deletions_status_idx ON api.user_deletions(status, purge_after);

ALTER TABLE api.audio_blobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.node_audio_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.course_deletions ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.user_deletions ENABLE ROW LEVEL SECURITY;

-- examgraph_app 仅可读取本账号仍持有效引用的共享音频内容，禁止枚举或越权篡改。
CREATE POLICY audio_blobs_owner_read ON api.audio_blobs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM api.node_audio_assets r
      JOIN public.courses c ON c.id = r.course_id
      WHERE r.hash = audio_blobs.hash
        AND r.status = 'ready'
        AND c.user_id = api.current_user_id()
    )
    OR EXISTS (
      SELECT 1 FROM public.audio_assets a
      JOIN public.nodes n ON n.id = a.node_id
      JOIN public.courses c ON c.id = n.course_id
      WHERE a.hash = audio_blobs.hash
        AND c.user_id = api.current_user_id()
    )
  );

CREATE POLICY node_audio_assets_owner ON api.node_audio_assets FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = node_audio_assets.course_id AND c.user_id = api.current_user_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.nodes n
      JOIN public.courses c ON c.id = n.course_id
      WHERE n.id = node_audio_assets.node_id
        AND n.course_id = node_audio_assets.course_id
        AND c.user_id = api.current_user_id()
    )
  );

CREATE POLICY course_deletions_owner ON api.course_deletions FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());

CREATE POLICY user_deletions_owner ON api.user_deletions FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());

-- 软删即时撤销：在 public.courses 上叠加 RESTRICTIVE 策略，连同所有子表 JOIN RLS 立即不可见/不可写。
DROP POLICY IF EXISTS courses_not_deleted ON public.courses;
CREATE POLICY courses_not_deleted ON public.courses AS RESTRICTIVE FOR ALL
  USING (
    NOT EXISTS (SELECT 1 FROM api.course_deletions cd WHERE cd.course_id = courses.id)
    AND NOT EXISTS (SELECT 1 FROM api.user_deletions ud WHERE ud.user_id = courses.user_id)
  )
  WITH CHECK (
    NOT EXISTS (SELECT 1 FROM api.course_deletions cd WHERE cd.course_id = courses.id)
    AND NOT EXISTS (SELECT 1 FROM api.user_deletions ud WHERE ud.user_id = courses.user_id)
  );

GRANT SELECT ON api.audio_blobs TO examgraph_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON api.node_audio_assets TO examgraph_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON api.course_deletions TO examgraph_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON api.user_deletions TO examgraph_app;
