/**
 * DB-01 —— §3.8 的 16 张 Postgres 表（drizzle-orm 定义）。
 *
 * 约定：
 * - DB-P1（Codex 裁决 #3 §4）：`nodes` / `edges` 及引用节点的子表使用课程作用域复合键
 *   `(course_id, id)` / `(course_id, node_id)`，消除不同课程同 slug ID 全局撞键与跨课串读。
 *   JSONB 列用 packages/schema 的类型标注，DB 层不重复校验结构，结构由 Zod 负责（唯一事实来源）。
 * - `diagrams` 因备注「同节点多图时加 seq」用 `(course_id, node_id, seq)`。
 * - 所有外键 `ON DELETE CASCADE`：删 course / user / node / document / job 时
 *   子表整棵子树被清理（AC2）。
 * - 外键列组合都建了前导索引：Postgres 不会自动给外键建索引，级联删除要靠它定位子行。
 * - `learning_events` 在迁移 SQL 里是 `PARTITION BY RANGE (at)` 的分区父表；
 *   drizzle 的表定义不建模分区，因此主键必须带上分区键 `at`（否则建表会失败）。
 *
 * id 一律用 text：规格里 courseId / nodeId / edgeId 都是自由字符串（§3.3），
 * 只有 `learning_events.id` 按 §3.8 用 bigserial。`[选定]`
 */
import {
  bigserial,
  boolean,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

import type {
  AudioSegment,
  ConfusionFactors,
  DiagramSpec,
  DocPage,
  Evidence,
  KnowledgeNode,
  Lecture,
  Plan,
  PlanParams,
  QuizOption,
  Weight,
} from '@examgraph/schema';

// ---- 枚举：取值全部来自规格 / packages/schema，未指定的（jobs.status 等）保持 text ----

export const courseStatusEnum = pgEnum('course_status', ['parsing', 'ready', 'failed']);
export const docKindEnum = pgEnum('doc_kind', ['pdf', 'pptx', 'image']);
export const nodeTypeEnum = pgEnum('node_type', [
  'concept',
  'calculation',
  'derivation',
  'comprehensive',
]);
export const dependencyTypeEnum = pgEnum('dependency_type', ['hard', 'soft', 'related']);
export const edgeOriginEnum = pgEnum('edge_origin', ['llm', 'rule', 'golden', 'user']);
export const lectureStatusEnum = pgEnum('lecture_status', ['draft', 'verified', 'degraded']);
export const diagramStatusEnum = pgEnum('diagram_status', ['verified', 'degraded']);
export const quizQTypeEnum = pgEnum('quiz_qtype', ['single_choice', 'true_false', 'numeric_fill']);
export const quizTrustTierEnum = pgEnum('quiz_trust_tier', [
  'human_verified',
  'template_generated',
  'ai_dual_verified',
]);
export const nodeStateSourceEnum = pgEnum('node_state_source', [
  'default',
  'quiz',
  'manual',
  'completed',
]);
export const learnModeEnum = pgEnum('learn_mode', [
  'read',
  'listen',
  'visual',
  'practice',
  'recall',
]);
export const learnEventActionEnum = pgEnum('learn_event_action', [
  'open',
  'view',
  'audio_play',
  'audio_end',
  'diagram_view',
  'practice',
  'complete',
]);

/** 软删除，24 h 后硬清（§3.8） */
export const users = pgTable(
  'users',
  {
    id: text('id'),
    email: text('email').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.id] })],
);

export const courses = pgTable(
  'courses',
  {
    id: text('id'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    license: text('license').notNull(),
    status: courseStatusEnum('status').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.id] }), index('courses_user_id_idx').on(t.userId)],
);

export const documents = pgTable(
  'documents',
  {
    id: text('id'),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    kind: docKindEnum('kind').notNull(),
    filename: text('filename').notNull(),
    sha256: text('sha256').notNull(),
    pages: integer('pages').notNull(),
    storageKey: text('storage_key').notNull(),
    /** 取值规格未定义（解析流水线自有状态机），保持 text `[选定]` */
    parseStatus: text('parse_status').notNull(),
  },
  (t) => [primaryKey({ columns: [t.id] }), index('documents_course_id_idx').on(t.courseId)],
);

/** 每页一行；layout 存 DocPage（含 blocks） */
export const docPages = pgTable(
  'doc_pages',
  {
    docId: text('doc_id')
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    page: integer('page').notNull(),
    layout: jsonb('layout').$type<DocPage>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.docId, t.page] })],
);

export const nodes = pgTable(
  'nodes',
  {
    id: text('id').notNull(),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id').notNull(),
    title: text('title').notNull(),
    nodeType: nodeTypeEnum('node_type').notNull(),
    difficulty: smallint('difficulty').notNull(),
    minutes: doublePrecision('minutes').notNull(),
    weight: jsonb('weight').$type<Weight>().notNull(),
    evidence: jsonb('evidence').$type<Evidence[]>().notNull(),
    terms: jsonb('terms').$type<KnowledgeNode['terms']>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.id] }),
    index('nodes_course_id_idx').on(t.courseId),
  ],
);

export const edges = pgTable(
  'edges',
  {
    id: text('id').notNull(),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    target: text('target').notNull(),
    type: dependencyTypeEnum('type').notNull(),
    confidence: doublePrecision('confidence').notNull(),
    why: text('why').notNull(),
    evidence: jsonb('evidence').$type<Evidence[]>().notNull(),
    origin: edgeOriginEnum('origin').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.id] }),
    foreignKey({
      name: 'edges_course_id_source_nodes_fk',
      columns: [t.courseId, t.source],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'edges_course_id_target_nodes_fk',
      columns: [t.courseId, t.target],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    index('edges_course_id_idx').on(t.courseId),
    index('edges_source_idx').on(t.source),
    index('edges_target_idx').on(t.target),
    index('edges_course_id_source_idx').on(t.courseId, t.source),
    index('edges_course_id_target_idx').on(t.courseId, t.target),
  ],
);

export const lectures = pgTable(
  'lectures',
  {
    courseId: text('course_id').notNull(),
    nodeId: text('node_id').notNull(),
    contentHash: text('content_hash').notNull(),
    payload: jsonb('payload').$type<Lecture>().notNull(),
    sourceCoverage: doublePrecision('source_coverage').notNull(),
    status: lectureStatusEnum('status').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.nodeId] }),
    foreignKey({
      name: 'lectures_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
  ],
);

/** 同节点多图时用 seq 区分；单图 seq = 0（§3.8 备注） */
export const diagrams = pgTable(
  'diagrams',
  {
    courseId: text('course_id').notNull(),
    nodeId: text('node_id').notNull(),
    seq: integer('seq').notNull().default(0),
    contentHash: text('content_hash').notNull(),
    spec: jsonb('spec').$type<DiagramSpec>().notNull(),
    /** SVG 尚未生成时为空 `[选定]` */
    svgKey: text('svg_key'),
    status: diagramStatusEnum('status').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.nodeId, t.seq] }),
    foreignKey({
      name: 'diagrams_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
  ],
);

/** hash 全局唯一 → 天然缓存：主键即唯一约束（AC4） */
export const audioAssets = pgTable(
  'audio_assets',
  {
    hash: text('hash'),
    courseId: text('course_id').notNull(),
    nodeId: text('node_id').notNull(),
    voiceProfileId: text('voice_profile_id').notNull(),
    storageKey: text('storage_key').notNull(),
    durationMs: integer('duration_ms').notNull(),
    segments: jsonb('segments').$type<AudioSegment[]>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.hash] }),
    foreignKey({
      name: 'audio_assets_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    index('audio_assets_node_id_idx').on(t.nodeId),
    index('audio_assets_course_id_node_id_idx').on(t.courseId, t.nodeId),
  ],
);

export const quizItems = pgTable(
  'quiz_items',
  {
    id: text('id'),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    qtype: quizQTypeEnum('qtype').notNull(),
    stem: text('stem').notNull(),
    /** true_false / numeric_fill 没有选项 `[选定]` */
    options: jsonb('options').$type<QuizOption[]>(),
    answerKey: text('answer_key').notNull(),
    trustTier: quizTrustTierEnum('trust_tier').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    foreignKey({
      name: 'quiz_items_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    index('quiz_items_course_id_idx').on(t.courseId),
    index('quiz_items_node_id_idx').on(t.nodeId),
    index('quiz_items_course_id_node_id_idx').on(t.courseId, t.nodeId),
  ],
);

/** 保留最近 20 份便于回放（§3.8）；清理策略由后续 feature 负责 */
export const plans = pgTable(
  'plans',
  {
    id: text('id'),
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    params: jsonb('params').$type<PlanParams>().notNull(),
    payload: jsonb('payload').$type<Plan>().notNull(),
    engineVersion: text('engine_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    index('plans_course_id_idx').on(t.courseId),
    index('plans_user_id_idx').on(t.userId),
  ],
);

export const userNodeState = pgTable(
  'user_node_state',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id').notNull(),
    nodeId: text('node_id').notNull(),
    p: doublePrecision('p').notNull(),
    source: nodeStateSourceEnum('source').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.courseId, t.nodeId] }),
    foreignKey({
      name: 'user_node_state_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    index('user_node_state_node_id_idx').on(t.nodeId),
    index('user_node_state_course_id_node_id_idx').on(t.courseId, t.nodeId),
  ],
);

/**
 * 学习事件：既是进度，也是 §9.4 的效果证据。
 *
 * 迁移 SQL 里是按 `at` 的 range 分区父表（按月），主键必须含 `at`。
 * DB-P1 新增 `course_id` 以支持 `(course_id, node_id) → nodes(course_id, id)` 复合外键与 RLS 隔离。
 */
export const learningEvents = pgTable(
  'learning_events',
  {
    id: bigserial('id', { mode: 'bigint' }).notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id').notNull(),
    nodeId: text('node_id').notNull(),
    mode: learnModeEnum('mode').notNull(),
    action: learnEventActionEnum('action').notNull(),
    seconds: doublePrecision('seconds').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.at] }),
    foreignKey({
      name: 'learning_events_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    index('learning_events_user_id_idx').on(t.userId),
    index('learning_events_node_id_idx').on(t.nodeId),
    index('learning_events_course_id_node_id_idx').on(t.courseId, t.nodeId),
  ],
);

/** pg-boss 元表之上加业务视图；不与 pgboss schema 建外键，避免耦合其迁移 */
export const jobs = pgTable(
  'jobs',
  {
    id: text('id'),
    kind: text('kind').notNull(),
    /** 与 course 无关的任务（如用户清理）为空 `[选定]` */
    courseId: text('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    progress: doublePrecision('progress'),
    checkpoint: jsonb('checkpoint').$type<Record<string, unknown>>(),
    error: jsonb('error').$type<Record<string, unknown>>(),
  },
  (t) => [primaryKey({ columns: [t.id] }), index('jobs_course_id_idx').on(t.courseId)],
);

/** SSE 重放源 */
export const jobEvents = pgTable(
  'job_events',
  {
    jobId: text('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.seq] })],
);

/** 二次判定可复现（§4.11） */
export const diagramJudgments = pgTable(
  'diagram_judgments',
  {
    courseId: text('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    confusion: doublePrecision('confusion').notNull(),
    factors: jsonb('factors').$type<ConfusionFactors>().notNull(),
    required: boolean('required').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.courseId, t.nodeId] }),
    foreignKey({
      name: 'diagram_judgments_course_id_node_id_nodes_fk',
      columns: [t.courseId, t.nodeId],
      foreignColumns: [nodes.courseId, nodes.id],
    }).onDelete('cascade'),
    index('diagram_judgments_node_id_idx').on(t.nodeId),
  ],
);
