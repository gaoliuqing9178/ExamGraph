/**
 * DB-01 契约守卫（不需要数据库连接）。
 *
 * §3.8 的 16 张表、主键、外键级联与列集合都在这里钉死：
 * 少一列、多一列、级联动作写错、learning_events 主键漏掉分区键，都会红。
 *
 * 之所以能脱离数据库断言：drizzle 的表对象自带配置（getTableConfig），
 * 迁移 SQL 是它的派生物，schema.ts 错了迁移必然跟着错。
 */
import { PgTable, getTableConfig } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';

import * as schema from '../schema.js';

/**
 * §3.8 的表 → 列
 * DB-P1（Codex 裁决 #3 §4）：lectures / diagrams / audio_assets / user_node_state / learning_events
 * 增加 `course_id`，使所有引用 public.nodes 的子表采用课程作用域复合键 `(course_id, node_id)`。
 */
const EXPECTED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  users: ['id', 'email', 'created_at', 'deleted_at'],
  courses: ['id', 'user_id', 'name', 'license', 'status', 'created_at'],
  documents: [
    'id',
    'course_id',
    'kind',
    'filename',
    'sha256',
    'pages',
    'storage_key',
    'parse_status',
  ],
  doc_pages: ['doc_id', 'page', 'layout'],
  nodes: [
    'id',
    'course_id',
    'chapter_id',
    'title',
    'node_type',
    'difficulty',
    'minutes',
    'weight',
    'evidence',
    'terms',
  ],
  edges: ['id', 'course_id', 'source', 'target', 'type', 'confidence', 'why', 'evidence', 'origin'],
  lectures: [
    'course_id',
    'node_id',
    'content_hash',
    'payload',
    'source_coverage',
    'status',
    'updated_at',
  ],
  // §3.8 备注「同节点多图时加 seq」：主键带上 course_id + seq，单图时 seq = 0
  diagrams: ['course_id', 'node_id', 'seq', 'content_hash', 'spec', 'svg_key', 'status'],
  audio_assets: [
    'hash',
    'course_id',
    'node_id',
    'voice_profile_id',
    'storage_key',
    'duration_ms',
    'segments',
  ],
  quiz_items: [
    'id',
    'course_id',
    'node_id',
    'qtype',
    'stem',
    'options',
    'answer_key',
    'trust_tier',
  ],
  plans: ['id', 'course_id', 'user_id', 'params', 'payload', 'engine_version', 'created_at'],
  user_node_state: ['user_id', 'course_id', 'node_id', 'p', 'source', 'updated_at'],
  learning_events: ['id', 'user_id', 'course_id', 'node_id', 'mode', 'action', 'seconds', 'at'],
  jobs: ['id', 'kind', 'course_id', 'status', 'progress', 'checkpoint', 'error'],
  job_events: ['job_id', 'seq', 'type', 'payload'],
  diagram_judgments: ['course_id', 'node_id', 'confusion', 'factors', 'required'],
};

/** §3.8 + DB-P1 的主键；learning_events 必须含分区键 at（分区表的主键约束要求） */
const EXPECTED_PRIMARY_KEYS: Readonly<Record<string, readonly string[]>> = {
  users: ['id'],
  courses: ['id'],
  documents: ['id'],
  doc_pages: ['doc_id', 'page'],
  nodes: ['course_id', 'id'],
  edges: ['course_id', 'id'],
  lectures: ['course_id', 'node_id'],
  diagrams: ['course_id', 'node_id', 'seq'],
  audio_assets: ['hash'],
  quiz_items: ['id'],
  plans: ['id'],
  user_node_state: ['user_id', 'course_id', 'node_id'],
  learning_events: ['id', 'at'],
  jobs: ['id'],
  job_events: ['job_id', 'seq'],
  diagram_judgments: ['course_id', 'node_id'],
};

/** 外键关系：`表.(列...) → 被参照表.(列...)`；全部必须是 ON DELETE CASCADE */
const EXPECTED_FOREIGN_KEYS: readonly string[] = [
  'courses.(user_id) → users.(id)',
  'documents.(course_id) → courses.(id)',
  'doc_pages.(doc_id) → documents.(id)',
  'nodes.(course_id) → courses.(id)',
  'edges.(course_id) → courses.(id)',
  'edges.(course_id,source) → nodes.(course_id,id)',
  'edges.(course_id,target) → nodes.(course_id,id)',
  'lectures.(course_id,node_id) → nodes.(course_id,id)',
  'diagrams.(course_id,node_id) → nodes.(course_id,id)',
  'audio_assets.(course_id,node_id) → nodes.(course_id,id)',
  'quiz_items.(course_id) → courses.(id)',
  'quiz_items.(course_id,node_id) → nodes.(course_id,id)',
  'plans.(course_id) → courses.(id)',
  'plans.(user_id) → users.(id)',
  'user_node_state.(user_id) → users.(id)',
  'user_node_state.(course_id,node_id) → nodes.(course_id,id)',
  'learning_events.(user_id) → users.(id)',
  'learning_events.(course_id,node_id) → nodes.(course_id,id)',
  'jobs.(course_id) → courses.(id)',
  'job_events.(job_id) → jobs.(id)',
  'diagram_judgments.(course_id) → courses.(id)',
  'diagram_judgments.(course_id,node_id) → nodes.(course_id,id)',
];

const tables = new Map<string, PgTable>();
for (const value of Object.values(schema)) {
  if (value instanceof PgTable) tables.set(getTableConfig(value).name, value);
}

describe('§3.8 表清单', () => {
  it('恰好导出 16 张表', () => {
    expect([...tables.keys()].sort()).toEqual(Object.keys(EXPECTED_COLUMNS).sort());
    expect(tables.size).toBe(16);
  });
});

describe.each(Object.entries(EXPECTED_COLUMNS))('表 %s', (name, expectedColumns) => {
  const table = tables.get(name);

  it('列集合与 §3.8 一致（不多不少）', () => {
    expect(table, `schema.ts 未导出表 ${name}`).toBeDefined();
    const columns = getTableConfig(table!).columns.map((c) => c.name);
    expect([...columns].sort()).toEqual([...expectedColumns].sort());
  });

  it('主键与 §3.8 一致', () => {
    const { primaryKeys } = getTableConfig(table!);
    expect(primaryKeys).toHaveLength(1);
    expect(primaryKeys[0]?.columns.map((c) => c.name)).toEqual(EXPECTED_PRIMARY_KEYS[name]);
  });
});

describe('外键与级联', () => {
  const actual: string[] = [];
  const nonCascade: string[] = [];

  for (const [name, table] of tables) {
    for (const fk of getTableConfig(table).foreignKeys) {
      const ref = fk.reference();
      const srcCols = ref.columns.map((c) => c.name).join(',');
      const dstCols = ref.foreignColumns.map((c) => c?.name).join(',');
      const label = `${name}.(${srcCols}) → ${getTableConfig(ref.foreignTable).name}.(${dstCols})`;
      actual.push(label);
      if (fk.onDelete !== 'cascade')
        nonCascade.push(`${label}（onDelete=${fk.onDelete ?? '未设置'}）`);
    }
  }

  it('外键关系与 §3.8 的父子结构一致', () => {
    expect([...actual].sort()).toEqual([...EXPECTED_FOREIGN_KEYS].sort());
  });

  it('删除 course / user / node / document / job 时级联清理子表', () => {
    expect(nonCascade).toEqual([]);
  });
});

describe('外键列索引', () => {
  const missing: string[] = [];

  for (const [name, table] of tables) {
    const cfg = getTableConfig(table);
    const indexKeys = new Set<string>();

    const keyOf = (cols: readonly string[]) => cols.join(',');
    for (const idx of cfg.indexes) {
      const cols = idx.config.columns
        .map((c) => ('name' in c && typeof c.name === 'string' ? c.name : ''))
        .filter((s) => s !== '');
      for (let i = 1; i <= cols.length; i++) indexKeys.add(keyOf(cols.slice(0, i)));
    }
    for (const pk of cfg.primaryKeys) {
      const cols = pk.columns.map((c) => c.name);
      for (let i = 1; i <= cols.length; i++) indexKeys.add(keyOf(cols.slice(0, i)));
    }
    for (const fk of cfg.foreignKeys) {
      const cols = fk.reference().columns.map((c) => c.name);
      if (!indexKeys.has(keyOf(cols))) missing.push(`${name}.(${keyOf(cols)})`);
    }
  }

  it('每个外键列组合都有以它为前缀的索引（级联删除靠它定位子行）', () => {
    expect(missing).toEqual([]);
  });
});

describe('audio_assets 的 hash 唯一性', () => {
  it('hash 是主键（全局唯一 → 天然缓存）', () => {
    const { primaryKeys, uniqueConstraints } = getTableConfig(tables.get('audio_assets')!);
    expect(primaryKeys[0]?.columns.map((c) => c.name)).toEqual(['hash']);
    // 主键已提供唯一性，不应再叠一个重复的唯一约束
    expect(uniqueConstraints).toHaveLength(0);
  });
});

describe('learning_events 分区前置条件', () => {
  it('主键包含分区键 at（否则 Postgres 拒绝建分区表）', () => {
    const { primaryKeys } = getTableConfig(tables.get('learning_events')!);
    expect(primaryKeys[0]?.columns.map((c) => c.name)).toContain('at');
  });
});
