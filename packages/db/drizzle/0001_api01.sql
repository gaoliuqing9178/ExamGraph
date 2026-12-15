-- API-01：D2-5 独立图片文档类型、D4/D5 的 API 载荷事实源，以及 §8.2 的 RLS 兜底策略。
-- 公开 §3.8 的 16 张业务表结构保持不变；API 自有表放在 api schema，避免改动 DB-01 契约。

ALTER TYPE "public"."doc_kind" ADD VALUE IF NOT EXISTS 'image';

CREATE SCHEMA IF NOT EXISTS api;

CREATE TABLE IF NOT EXISTS api.course_graphs (
  course_id text PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
  graph jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS api.user_study_state (
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  course_id text NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  state jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, course_id)
);
CREATE INDEX IF NOT EXISTS api_user_study_state_course_idx ON api.user_study_state(course_id);
CREATE TABLE IF NOT EXISTS api.quiz_payloads (
  id text PRIMARY KEY REFERENCES public.quiz_items(id) ON DELETE CASCADE,
  payload jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS api.document_meta (
  doc_id text PRIMARY KEY REFERENCES public.documents(id) ON DELETE CASCADE,
  scanned boolean NOT NULL DEFAULT false,
  diagnostics jsonb NOT NULL DEFAULT '[]'::jsonb,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS api.monthly_usage (
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  month text NOT NULL,
  tokens bigint NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  chars bigint NOT NULL DEFAULT 0 CHECK (chars >= 0),
  PRIMARY KEY (user_id, month)
);

CREATE OR REPLACE FUNCTION api.current_user_id() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')
$$;

-- 应用数据库角色：受 RLS 约束（NOBYPASSRLS），业务连接经 SET LOCAL ROLE 使用。
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'examgraph_app') THEN
    CREATE ROLE examgraph_app LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END$$;

GRANT USAGE ON SCHEMA public, api TO examgraph_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO examgraph_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA api TO examgraph_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO examgraph_app;
GRANT EXECUTE ON FUNCTION api.current_user_id() TO examgraph_app;

-- 后续月份分区由迁移角色创建时自动继承授权
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO examgraph_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO examgraph_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA api
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO examgraph_app;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doc_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.edges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lectures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagrams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_node_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagram_judgments ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.course_graphs ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.user_study_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.quiz_payloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.document_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE api.monthly_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_self ON public.users FOR ALL
  USING (id = api.current_user_id())
  WITH CHECK (id = api.current_user_id());
CREATE POLICY courses_owner ON public.courses FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());
CREATE POLICY plans_owner ON public.plans FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());
CREATE POLICY user_node_state_owner ON public.user_node_state FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());
CREATE POLICY learning_events_owner ON public.learning_events FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());
CREATE POLICY user_study_state_owner ON api.user_study_state FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());
CREATE POLICY monthly_usage_owner ON api.monthly_usage FOR ALL
  USING (user_id = api.current_user_id())
  WITH CHECK (user_id = api.current_user_id());

CREATE POLICY documents_owner ON public.documents FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = documents.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = documents.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY doc_pages_owner ON public.doc_pages FOR ALL
  USING (EXISTS (SELECT 1 FROM public.documents d JOIN public.courses c ON c.id = d.course_id
                  WHERE d.id = doc_pages.doc_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.documents d JOIN public.courses c ON c.id = d.course_id
                  WHERE d.id = doc_pages.doc_id AND c.user_id = api.current_user_id()));
CREATE POLICY nodes_owner ON public.nodes FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = nodes.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = nodes.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY edges_owner ON public.edges FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = edges.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = edges.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY lectures_owner ON public.lectures FOR ALL
  USING (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                  WHERE n.id = lectures.node_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                  WHERE n.id = lectures.node_id AND c.user_id = api.current_user_id()));
CREATE POLICY diagrams_owner ON public.diagrams FOR ALL
  USING (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                  WHERE n.id = diagrams.node_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                  WHERE n.id = diagrams.node_id AND c.user_id = api.current_user_id()));
CREATE POLICY audio_assets_owner ON public.audio_assets FOR ALL
  USING (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                  WHERE n.id = audio_assets.node_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.nodes n JOIN public.courses c ON c.id = n.course_id
                  WHERE n.id = audio_assets.node_id AND c.user_id = api.current_user_id()));
CREATE POLICY quiz_items_owner ON public.quiz_items FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = quiz_items.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = quiz_items.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY jobs_owner ON public.jobs FOR ALL
  USING (course_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = jobs.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (course_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.courses c WHERE c.id = jobs.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY job_events_owner ON public.job_events FOR ALL
  USING (EXISTS (SELECT 1 FROM public.jobs j JOIN public.courses c ON c.id = j.course_id
                  WHERE j.id = job_events.job_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.jobs j JOIN public.courses c ON c.id = j.course_id
                  WHERE j.id = job_events.job_id AND c.user_id = api.current_user_id()));
CREATE POLICY diagram_judgments_owner ON public.diagram_judgments FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = diagram_judgments.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = diagram_judgments.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY course_graphs_owner ON api.course_graphs FOR ALL
  USING (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_graphs.course_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.courses c WHERE c.id = course_graphs.course_id AND c.user_id = api.current_user_id()));
CREATE POLICY quiz_payloads_owner ON api.quiz_payloads FOR ALL
  USING (EXISTS (SELECT 1 FROM public.quiz_items q JOIN public.courses c ON c.id = q.course_id
                  WHERE q.id = quiz_payloads.id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.quiz_items q JOIN public.courses c ON c.id = q.course_id
                  WHERE q.id = quiz_payloads.id AND c.user_id = api.current_user_id()));
CREATE POLICY document_meta_owner ON api.document_meta FOR ALL
  USING (EXISTS (SELECT 1 FROM public.documents d JOIN public.courses c ON c.id = d.course_id
                  WHERE d.id = document_meta.doc_id AND c.user_id = api.current_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.documents d JOIN public.courses c ON c.id = d.course_id
                  WHERE d.id = document_meta.doc_id AND c.user_id = api.current_user_id()));
