CREATE TYPE "public"."course_status" AS ENUM('parsing', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."dependency_type" AS ENUM('hard', 'soft', 'related');--> statement-breakpoint
CREATE TYPE "public"."diagram_status" AS ENUM('verified', 'degraded');--> statement-breakpoint
CREATE TYPE "public"."doc_kind" AS ENUM('pdf', 'pptx');--> statement-breakpoint
CREATE TYPE "public"."edge_origin" AS ENUM('llm', 'rule', 'golden', 'user');--> statement-breakpoint
CREATE TYPE "public"."learn_event_action" AS ENUM('open', 'view', 'audio_play', 'audio_end', 'diagram_view', 'practice', 'complete');--> statement-breakpoint
CREATE TYPE "public"."learn_mode" AS ENUM('read', 'listen', 'visual', 'practice', 'recall');--> statement-breakpoint
CREATE TYPE "public"."lecture_status" AS ENUM('draft', 'verified', 'degraded');--> statement-breakpoint
CREATE TYPE "public"."node_state_source" AS ENUM('default', 'quiz', 'manual', 'completed');--> statement-breakpoint
CREATE TYPE "public"."node_type" AS ENUM('concept', 'calculation', 'derivation', 'comprehensive');--> statement-breakpoint
CREATE TYPE "public"."quiz_qtype" AS ENUM('single_choice', 'true_false', 'numeric_fill');--> statement-breakpoint
CREATE TYPE "public"."quiz_trust_tier" AS ENUM('human_verified', 'template_generated', 'ai_dual_verified');--> statement-breakpoint
CREATE TABLE "audio_assets" (
	"hash" text,
	"node_id" text NOT NULL,
	"voice_profile_id" text NOT NULL,
	"storage_key" text NOT NULL,
	"duration_ms" integer NOT NULL,
	"segments" jsonb NOT NULL,
	CONSTRAINT "audio_assets_hash_pk" PRIMARY KEY("hash")
);
--> statement-breakpoint
CREATE TABLE "courses" (
	"id" text,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"license" text NOT NULL,
	"status" "course_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "courses_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "diagram_judgments" (
	"course_id" text NOT NULL,
	"node_id" text NOT NULL,
	"confusion" double precision NOT NULL,
	"factors" jsonb NOT NULL,
	"required" boolean NOT NULL,
	CONSTRAINT "diagram_judgments_course_id_node_id_pk" PRIMARY KEY("course_id","node_id")
);
--> statement-breakpoint
CREATE TABLE "diagrams" (
	"node_id" text NOT NULL,
	"seq" integer DEFAULT 0 NOT NULL,
	"content_hash" text NOT NULL,
	"spec" jsonb NOT NULL,
	"svg_key" text,
	"status" "diagram_status" NOT NULL,
	CONSTRAINT "diagrams_node_id_seq_pk" PRIMARY KEY("node_id","seq")
);
--> statement-breakpoint
CREATE TABLE "doc_pages" (
	"doc_id" text NOT NULL,
	"page" integer NOT NULL,
	"layout" jsonb NOT NULL,
	CONSTRAINT "doc_pages_doc_id_page_pk" PRIMARY KEY("doc_id","page")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" text,
	"course_id" text NOT NULL,
	"kind" "doc_kind" NOT NULL,
	"filename" text NOT NULL,
	"sha256" text NOT NULL,
	"pages" integer NOT NULL,
	"storage_key" text NOT NULL,
	"parse_status" text NOT NULL,
	CONSTRAINT "documents_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "edges" (
	"id" text,
	"course_id" text NOT NULL,
	"source" text NOT NULL,
	"target" text NOT NULL,
	"type" "dependency_type" NOT NULL,
	"confidence" double precision NOT NULL,
	"why" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"origin" "edge_origin" NOT NULL,
	CONSTRAINT "edges_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "job_events" (
	"job_id" text NOT NULL,
	"seq" integer NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	CONSTRAINT "job_events_job_id_seq_pk" PRIMARY KEY("job_id","seq")
);
--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" text,
	"kind" text NOT NULL,
	"course_id" text,
	"status" text NOT NULL,
	"progress" double precision,
	"checkpoint" jsonb,
	"error" jsonb,
	CONSTRAINT "jobs_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "learning_events" (
	"id" bigserial NOT NULL,
	"user_id" text NOT NULL,
	"node_id" text NOT NULL,
	"mode" "learn_mode" NOT NULL,
	"action" "learn_event_action" NOT NULL,
	"seconds" double precision NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "learning_events_id_at_pk" PRIMARY KEY("id","at")
) PARTITION BY RANGE ("at");
--> statement-breakpoint
CREATE TABLE "lectures" (
	"node_id" text NOT NULL,
	"content_hash" text NOT NULL,
	"payload" jsonb NOT NULL,
	"source_coverage" double precision NOT NULL,
	"status" "lecture_status" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lectures_node_id_pk" PRIMARY KEY("node_id")
);
--> statement-breakpoint
CREATE TABLE "nodes" (
	"id" text,
	"course_id" text NOT NULL,
	"chapter_id" text NOT NULL,
	"title" text NOT NULL,
	"node_type" "node_type" NOT NULL,
	"difficulty" smallint NOT NULL,
	"minutes" double precision NOT NULL,
	"weight" jsonb NOT NULL,
	"evidence" jsonb NOT NULL,
	"terms" jsonb NOT NULL,
	CONSTRAINT "nodes_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" text,
	"course_id" text NOT NULL,
	"user_id" text NOT NULL,
	"params" jsonb NOT NULL,
	"payload" jsonb NOT NULL,
	"engine_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "quiz_items" (
	"id" text,
	"course_id" text NOT NULL,
	"node_id" text NOT NULL,
	"qtype" "quiz_qtype" NOT NULL,
	"stem" text NOT NULL,
	"options" jsonb,
	"answer_key" text NOT NULL,
	"trust_tier" "quiz_trust_tier" NOT NULL,
	CONSTRAINT "quiz_items_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "user_node_state" (
	"user_id" text NOT NULL,
	"node_id" text NOT NULL,
	"p" double precision NOT NULL,
	"source" "node_state_source" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_node_state_user_id_node_id_pk" PRIMARY KEY("user_id","node_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
ALTER TABLE "audio_assets" ADD CONSTRAINT "audio_assets_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagram_judgments" ADD CONSTRAINT "diagram_judgments_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagram_judgments" ADD CONSTRAINT "diagram_judgments_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagrams" ADD CONSTRAINT "diagrams_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_pages" ADD CONSTRAINT "doc_pages_doc_id_documents_id_fk" FOREIGN KEY ("doc_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edges" ADD CONSTRAINT "edges_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edges" ADD CONSTRAINT "edges_source_nodes_id_fk" FOREIGN KEY ("source") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "edges" ADD CONSTRAINT "edges_target_nodes_id_fk" FOREIGN KEY ("target") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_events" ADD CONSTRAINT "job_events_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jobs" ADD CONSTRAINT "jobs_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_events" ADD CONSTRAINT "learning_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_events" ADD CONSTRAINT "learning_events_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lectures" ADD CONSTRAINT "lectures_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nodes" ADD CONSTRAINT "nodes_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_items" ADD CONSTRAINT "quiz_items_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_items" ADD CONSTRAINT "quiz_items_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_node_state" ADD CONSTRAINT "user_node_state_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_node_state" ADD CONSTRAINT "user_node_state_node_id_nodes_id_fk" FOREIGN KEY ("node_id") REFERENCES "public"."nodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audio_assets_node_id_idx" ON "audio_assets" USING btree ("node_id");--> statement-breakpoint
CREATE INDEX "courses_user_id_idx" ON "courses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "diagram_judgments_node_id_idx" ON "diagram_judgments" USING btree ("node_id");--> statement-breakpoint
CREATE INDEX "documents_course_id_idx" ON "documents" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "edges_course_id_idx" ON "edges" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "edges_source_idx" ON "edges" USING btree ("source");--> statement-breakpoint
CREATE INDEX "edges_target_idx" ON "edges" USING btree ("target");--> statement-breakpoint
CREATE INDEX "jobs_course_id_idx" ON "jobs" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "learning_events_user_id_idx" ON "learning_events" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "learning_events_node_id_idx" ON "learning_events" USING btree ("node_id");--> statement-breakpoint
CREATE INDEX "nodes_course_id_idx" ON "nodes" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "plans_course_id_idx" ON "plans" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "plans_user_id_idx" ON "plans" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "quiz_items_course_id_idx" ON "quiz_items" USING btree ("course_id");--> statement-breakpoint
CREATE INDEX "quiz_items_node_id_idx" ON "quiz_items" USING btree ("node_id");--> statement-breakpoint
CREATE INDEX "user_node_state_node_id_idx" ON "user_node_state" USING btree ("node_id");--> statement-breakpoint
-- DB-01 手工补写：learning_events 按 at 的 range 分区（按月，§3.8）。
-- drizzle-kit 不建模分区，schema.ts 只负责把分区键 at 放进主键；
-- 迁移里的分区由下面这段 DDL 负责。边界用 +08（容器时区 Asia/Shanghai），与时区无关地确定。
-- 覆盖 2026-01 ~ 2027-12；超出范围的事件落到 default 分区，避免写入直接失败
-- （后续由运维 feature 滚动建未来月份分区）。
CREATE TABLE "learning_events_2026_01" PARTITION OF "learning_events" FOR VALUES FROM ('2026-01-01 00:00:00+08') TO ('2026-02-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_02" PARTITION OF "learning_events" FOR VALUES FROM ('2026-02-01 00:00:00+08') TO ('2026-03-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_03" PARTITION OF "learning_events" FOR VALUES FROM ('2026-03-01 00:00:00+08') TO ('2026-04-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_04" PARTITION OF "learning_events" FOR VALUES FROM ('2026-04-01 00:00:00+08') TO ('2026-05-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_05" PARTITION OF "learning_events" FOR VALUES FROM ('2026-05-01 00:00:00+08') TO ('2026-06-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_06" PARTITION OF "learning_events" FOR VALUES FROM ('2026-06-01 00:00:00+08') TO ('2026-07-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_07" PARTITION OF "learning_events" FOR VALUES FROM ('2026-07-01 00:00:00+08') TO ('2026-08-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_08" PARTITION OF "learning_events" FOR VALUES FROM ('2026-08-01 00:00:00+08') TO ('2026-09-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_09" PARTITION OF "learning_events" FOR VALUES FROM ('2026-09-01 00:00:00+08') TO ('2026-10-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_10" PARTITION OF "learning_events" FOR VALUES FROM ('2026-10-01 00:00:00+08') TO ('2026-11-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_11" PARTITION OF "learning_events" FOR VALUES FROM ('2026-11-01 00:00:00+08') TO ('2026-12-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2026_12" PARTITION OF "learning_events" FOR VALUES FROM ('2026-12-01 00:00:00+08') TO ('2027-01-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_01" PARTITION OF "learning_events" FOR VALUES FROM ('2027-01-01 00:00:00+08') TO ('2027-02-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_02" PARTITION OF "learning_events" FOR VALUES FROM ('2027-02-01 00:00:00+08') TO ('2027-03-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_03" PARTITION OF "learning_events" FOR VALUES FROM ('2027-03-01 00:00:00+08') TO ('2027-04-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_04" PARTITION OF "learning_events" FOR VALUES FROM ('2027-04-01 00:00:00+08') TO ('2027-05-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_05" PARTITION OF "learning_events" FOR VALUES FROM ('2027-05-01 00:00:00+08') TO ('2027-06-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_06" PARTITION OF "learning_events" FOR VALUES FROM ('2027-06-01 00:00:00+08') TO ('2027-07-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_07" PARTITION OF "learning_events" FOR VALUES FROM ('2027-07-01 00:00:00+08') TO ('2027-08-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_08" PARTITION OF "learning_events" FOR VALUES FROM ('2027-08-01 00:00:00+08') TO ('2027-09-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_09" PARTITION OF "learning_events" FOR VALUES FROM ('2027-09-01 00:00:00+08') TO ('2027-10-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_10" PARTITION OF "learning_events" FOR VALUES FROM ('2027-10-01 00:00:00+08') TO ('2027-11-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_11" PARTITION OF "learning_events" FOR VALUES FROM ('2027-11-01 00:00:00+08') TO ('2027-12-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_2027_12" PARTITION OF "learning_events" FOR VALUES FROM ('2027-12-01 00:00:00+08') TO ('2028-01-01 00:00:00+08');--> statement-breakpoint
CREATE TABLE "learning_events_default" PARTITION OF "learning_events" DEFAULT;