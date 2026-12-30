-- DB-P1（Codex 裁决 #3 §4）：
-- 将 public.nodes / public.edges 及所有引用节点的子表主键/外键升级为按课程作用域的复合键
-- `(course_id, id)` / `(course_id, node_id)`，消除不同课程导出同 slug 节点/边 ID 时的全局撞键与跨课串读。
--
-- 不改动 packages/schema 或任何 HTTP API 返回的节点/边 ID；
-- public.audio_assets 保留 `PK (hash)`（§3.8 AC4），public.learning_events 保留 `PK (id, at)`（分区表要求）。

-- 1. 移除现有所有指向 public.nodes / public.edges 的外键（精确按系统目录筛选，不使用盲目 CASCADE）
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT n.nspname AS schema_name, c.relname AS table_name, con.conname AS constraint_name
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE con.contype = 'f'
      AND con.confrelid = 'public.nodes'::regclass
      AND con.conparentid = 0
      AND NOT c.relispartition
  LOOP
    EXECUTE format('ALTER TABLE %I.%I DROP CONSTRAINT %I', rec.schema_name, rec.table_name, rec.constraint_name);
  END LOOP;
END$$;

-- 2. 为此前缺少 course_id 的子表补列并从 public.nodes 回填（迁移前 nodes.id 为全局唯一主键）
ALTER TABLE "public"."lectures" ADD COLUMN IF NOT EXISTS "course_id" text;
UPDATE "public"."lectures" l SET "course_id" = n."course_id"
FROM "public"."nodes" n WHERE n."id" = l."node_id" AND l."course_id" IS NULL;
ALTER TABLE "public"."lectures" ALTER COLUMN "course_id" SET NOT NULL;

ALTER TABLE "public"."diagrams" ADD COLUMN IF NOT EXISTS "course_id" text;
UPDATE "public"."diagrams" d SET "course_id" = n."course_id"
FROM "public"."nodes" n WHERE n."id" = d."node_id" AND d."course_id" IS NULL;
ALTER TABLE "public"."diagrams" ALTER COLUMN "course_id" SET NOT NULL;

ALTER TABLE "public"."audio_assets" ADD COLUMN IF NOT EXISTS "course_id" text;
UPDATE "public"."audio_assets" a SET "course_id" = n."course_id"
FROM "public"."nodes" n WHERE n."id" = a."node_id" AND a."course_id" IS NULL;
ALTER TABLE "public"."audio_assets" ALTER COLUMN "course_id" SET NOT NULL;

ALTER TABLE "public"."user_node_state" ADD COLUMN IF NOT EXISTS "course_id" text;
UPDATE "public"."user_node_state" s SET "course_id" = n."course_id"
FROM "public"."nodes" n WHERE n."id" = s."node_id" AND s."course_id" IS NULL;
ALTER TABLE "public"."user_node_state" ALTER COLUMN "course_id" SET NOT NULL;

-- learning_events 为分区父表；Postgres 16 自动将 ADD COLUMN / SET NOT NULL 传播到全部分区与 default 分区
ALTER TABLE "public"."learning_events" ADD COLUMN IF NOT EXISTS "course_id" text;
UPDATE "public"."learning_events" e SET "course_id" = n."course_id"
FROM "public"."nodes" n WHERE n."id" = e."node_id" AND e."course_id" IS NULL;
ALTER TABLE "public"."learning_events" ALTER COLUMN "course_id" SET NOT NULL;

-- 3. 切换主键为课程作用域复合主键
ALTER TABLE "public"."nodes" DROP CONSTRAINT IF EXISTS "nodes_id_pk";
ALTER TABLE "public"."nodes" ADD CONSTRAINT "nodes_course_id_id_pk" PRIMARY KEY ("course_id", "id");

ALTER TABLE "public"."edges" DROP CONSTRAINT IF EXISTS "edges_id_pk";
ALTER TABLE "public"."edges" ADD CONSTRAINT "edges_course_id_id_pk" PRIMARY KEY ("course_id", "id");

ALTER TABLE "public"."lectures" DROP CONSTRAINT IF EXISTS "lectures_node_id_pk";
ALTER TABLE "public"."lectures" ADD CONSTRAINT "lectures_course_id_node_id_pk" PRIMARY KEY ("course_id", "node_id");

ALTER TABLE "public"."diagrams" DROP CONSTRAINT IF EXISTS "diagrams_node_id_seq_pk";
ALTER TABLE "public"."diagrams" ADD CONSTRAINT "diagrams_course_id_node_id_seq_pk" PRIMARY KEY ("course_id", "node_id", "seq");

ALTER TABLE "public"."user_node_state" DROP CONSTRAINT IF EXISTS "user_node_state_user_id_node_id_pk";
ALTER TABLE "public"."user_node_state" ADD CONSTRAINT "user_node_state_user_id_course_id_node_id_pk" PRIMARY KEY ("user_id", "course_id", "node_id");

ALTER TABLE "api"."node_audio_assets" DROP CONSTRAINT IF EXISTS "node_audio_assets_pkey";
ALTER TABLE "api"."node_audio_assets" ADD CONSTRAINT "node_audio_assets_course_id_node_id_pk" PRIMARY KEY ("course_id", "node_id");

-- 4. 重建全部复合外键 `(course_id, node_id/source/target) -> public.nodes(course_id, id) ON DELETE CASCADE`
ALTER TABLE "public"."edges"
  ADD CONSTRAINT "edges_course_id_source_nodes_fk"
  FOREIGN KEY ("course_id", "source") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "public"."edges"
  ADD CONSTRAINT "edges_course_id_target_nodes_fk"
  FOREIGN KEY ("course_id", "target") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."lectures"
  ADD CONSTRAINT "lectures_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."diagrams"
  ADD CONSTRAINT "diagrams_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."audio_assets"
  ADD CONSTRAINT "audio_assets_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."quiz_items"
  ADD CONSTRAINT "quiz_items_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."user_node_state"
  ADD CONSTRAINT "user_node_state_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."learning_events"
  ADD CONSTRAINT "learning_events_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "public"."diagram_judgments"
  ADD CONSTRAINT "diagram_judgments_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

ALTER TABLE "api"."node_audio_assets"
  ADD CONSTRAINT "node_audio_assets_course_id_node_id_nodes_fk"
  FOREIGN KEY ("course_id", "node_id") REFERENCES "public"."nodes"("course_id", "id") ON DELETE cascade ON UPDATE no action;

-- 5. 复合外键索引（确保级联删除与按课查询高效定位）
CREATE INDEX IF NOT EXISTS "edges_course_id_source_idx" ON "public"."edges" USING btree ("course_id", "source");
CREATE INDEX IF NOT EXISTS "edges_course_id_target_idx" ON "public"."edges" USING btree ("course_id", "target");
CREATE INDEX IF NOT EXISTS "audio_assets_course_id_node_id_idx" ON "public"."audio_assets" USING btree ("course_id", "node_id");
CREATE INDEX IF NOT EXISTS "quiz_items_course_id_node_id_idx" ON "public"."quiz_items" USING btree ("course_id", "node_id");
CREATE INDEX IF NOT EXISTS "user_node_state_course_id_node_id_idx" ON "public"."user_node_state" USING btree ("course_id", "node_id");
CREATE INDEX IF NOT EXISTS "learning_events_course_id_node_id_idx" ON "public"."learning_events" USING btree ("course_id", "node_id");

-- 6. 更新 RLS 策略，按 (course_id, node_id) 严格隔离，消除同名 node_id 跨课程可见/越权写入
DROP POLICY IF EXISTS lectures_owner ON public.lectures;
CREATE POLICY lectures_owner ON public.lectures FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = lectures.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                      WHERE n.course_id = lectures.course_id AND n.id = lectures.node_id AND c.user_id = api.current_user_id()));

DROP POLICY IF EXISTS diagrams_owner ON public.diagrams;
CREATE POLICY diagrams_owner ON public.diagrams FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = diagrams.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                      WHERE n.course_id = diagrams.course_id AND n.id = diagrams.node_id AND c.user_id = api.current_user_id()));

DROP POLICY IF EXISTS audio_assets_owner ON public.audio_assets;
CREATE POLICY audio_assets_owner ON public.audio_assets FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = audio_assets.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                      WHERE n.course_id = audio_assets.course_id AND n.id = audio_assets.node_id AND c.user_id = api.current_user_id()));

DROP POLICY IF EXISTS user_node_state_owner ON public.user_node_state;
CREATE POLICY user_node_state_owner ON public.user_node_state FOR ALL
  USING (
    user_id = api.current_user_id()
    AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = user_node_state.course_id AND c.user_id = api.current_user_id())
  )
  WITH CHECK (
    user_id = api.current_user_id()
    AND EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                WHERE n.course_id = user_node_state.course_id AND n.id = user_node_state.node_id AND c.user_id = api.current_user_id())
  );

DROP POLICY IF EXISTS learning_events_owner ON public.learning_events;
CREATE POLICY learning_events_owner ON public.learning_events FOR ALL
  USING (
    user_id = api.current_user_id()
    AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = learning_events.course_id AND c.user_id = api.current_user_id())
  )
  WITH CHECK (
    user_id = api.current_user_id()
    AND EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                WHERE n.course_id = learning_events.course_id AND n.id = learning_events.node_id AND c.user_id = api.current_user_id())
  );

DROP POLICY IF EXISTS audio_blobs_owner_read ON api.audio_blobs;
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
      JOIN public.nodes n ON n.course_id = a.course_id AND n.id = a.node_id
      JOIN public.courses c ON c.id = n.course_id
      WHERE a.hash = audio_blobs.hash
        AND c.user_id = api.current_user_id()
    )
  );
