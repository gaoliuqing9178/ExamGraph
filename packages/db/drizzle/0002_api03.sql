-- API-03：计划接口的当前有效反馈集合（跨请求/跨设备持久化，显式传 [] 清空）。
-- 二次判定按节点去重：selfcheck_failed / misunderstood 各贡献 0.25 penalty。

CREATE TABLE IF NOT EXISTS api.plan_feedback (
  user_id text NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  course_id text NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  node_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('selfcheck_failed', 'misunderstood')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, course_id, node_id, kind)
);
CREATE INDEX IF NOT EXISTS api_plan_feedback_course_idx ON api.plan_feedback(course_id);

ALTER TABLE api.plan_feedback ENABLE ROW LEVEL SECURITY;
CREATE POLICY plan_feedback_owner ON api.plan_feedback FOR ALL
  USING (
    user_id = api.current_user_id()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = plan_feedback.course_id AND c.user_id = api.current_user_id()
    )
  )
  WITH CHECK (
    user_id = api.current_user_id()
    AND EXISTS (
      SELECT 1 FROM public.courses c
      WHERE c.id = plan_feedback.course_id AND c.user_id = api.current_user_id()
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON api.plan_feedback TO examgraph_app;
