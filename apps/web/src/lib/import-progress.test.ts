import { describe, expect, it } from 'vitest';

import {
  MONTHLY_CHAR_QUOTA,
  MONTHLY_TOKEN_QUOTA,
  PIPELINE_STAGES,
  alignWithGraphNodes,
  applyImportEvent,
  createImportProgressState,
  usagePercent,
} from './import-progress.js';

function json(value: unknown): string {
  return JSON.stringify(value);
}

describe('导入进度事件归约（WEB-03）', () => {
  it('S1–S12 阶段时间轴：stage 事件推进当前阶段并标记已完成阶段', () => {
    expect(PIPELINE_STAGES.map((s) => s.id)).toEqual([
      'S1',
      'S2',
      'S3',
      'S4',
      'S5',
      'S6',
      'S7',
      'S8',
      'S9',
      'S10',
      'S11',
      'S12',
    ]);
    let state = createImportProgressState();
    state = applyImportEvent(
      state,
      'stage',
      json({ stage: 'S3', status: 'running', progress: 0.45, message: '正在抽取第 4 章' }),
    );
    expect(state.currentStage).toBe('S3');
    expect(state.stageStates['S1']).toBe('completed');
    expect(state.stageStates['S2']).toBe('completed');
    expect(state.stageStates['S3']).toBe('running');
    expect(state.stageProgress).toBe(0.45);
    expect(state.stageMessage).toBe('正在抽取第 4 章');

    state = applyImportEvent(
      state,
      'stage',
      json({ stage: 'S4', status: 'failed', progress: 0.2, message: '依赖推理失败' }),
    );
    expect(state.stageStates['S4']).toBe('failed');
    expect(state.failed).toBe(true);
    expect(state.currentStage).toBe('S4');
  });

  it('node_added 按 ID 去重，同节点重复更新覆盖不增加数量', () => {
    let state = createImportProgressState();
    state = applyImportEvent(
      state,
      'node_added',
      json({ node: { id: 'n1', chapterId: 'ch1', title: '旧标题' } }),
    );
    state = applyImportEvent(
      state,
      'node_added',
      json({ node: { id: 'n1', chapterId: 'ch1', title: '新标题' } }),
    );
    state = applyImportEvent(
      state,
      'node_added',
      json({ node: { id: 'n2', chapterId: 'ch2', title: '节点 2' } }),
    );
    expect(Object.keys(state.nodes)).toEqual(['n1', 'n2']);
    expect(state.nodes['n1']?.title).toBe('新标题');
    expect(state.nodes['n2']?.title).toBe('节点 2');
  });

  it('checkpoint 更新 Token 用量（最新值，不重复累加）；done 覆盖为最终 cost', () => {
    let state = createImportProgressState();
    const checkpoint = json({
      stage: 'S5',
      payload: { ok: true },
      usage: { prompt: 182000, completion: 24000 },
    });
    state = applyImportEvent(state, 'checkpoint', checkpoint);
    expect(state.tokens).toBe(206000);
    expect(state.chars).toBe(0);
    expect(state.stageStates['S5']).toBe('completed');
    expect(state.stageProgress).toBeGreaterThanOrEqual(0);

    // 重放同一 checkpoint 不累加
    state = applyImportEvent(state, 'checkpoint', checkpoint);
    expect(state.tokens).toBe(206000);

    // checkpoint 若带 chars 也读取；done.cost 为最终权威值
    state = applyImportEvent(
      state,
      'checkpoint',
      json({ stage: 'S7', usage: { prompt: 200000, completion: 10000, chars: 1200 } }),
    );
    expect(state.tokens).toBe(210000);
    expect(state.chars).toBe(1200);

    state = applyImportEvent(
      state,
      'done',
      json({ courseId: 'c_1', stats: { steps: 12 }, cost: { tokens: 412000, chars: 88000 } }),
    );
    expect(state.done).toBe(true);
    expect(state.tokens).toBe(412000);
    expect(state.chars).toBe(88000);
    expect(state.courseId).toBe('c_1');
    expect(state.stageStates['S12']).toBe('completed');
  });

  it('asset_ready / asset_failed 点亮资产，warning 去重记录', () => {
    let state = createImportProgressState();
    state = applyImportEvent(
      state,
      'asset_ready',
      json({ kind: 'audio', nodeId: 'n_cidr', url: '/a.mp3', durationMs: 278000 }),
    );
    state = applyImportEvent(
      state,
      'asset_failed',
      json({ kind: 'diagram', nodeId: 'n_dns', reason: 'anchor_validation_failed', degraded: true }),
    );
    state = applyImportEvent(
      state,
      'warning',
      json({ code: 'CYCLE_PRUNED', message: '检测到 1 处循环依赖' }),
    );
    state = applyImportEvent(
      state,
      'warning',
      json({ code: 'CYCLE_PRUNED', message: '检测到 1 处循环依赖' }),
    );

    expect(state.assets['audio:n_cidr']).toMatchObject({ kind: 'audio', status: 'ready' });
    expect(state.assets['diagram:n_dns']).toMatchObject({
      kind: 'diagram',
      status: 'failed',
      reason: 'anchor_validation_failed',
      degraded: true,
    });
    expect(state.warnings).toHaveLength(1);
    expect(state.warnings[0]?.code).toBe('CYCLE_PRUNED');
  });

  it('alignWithGraphNodes 用 S5 最终图谱节点集合对齐预览（去除近重复节点）', () => {
    let state = createImportProgressState();
    for (const node of [
      { id: 'n1', chapterId: 'ch1', title: 'CIDR 与子网划分' },
      { id: 'n1_dup', chapterId: 'ch1', title: 'CIDR 与子网划分' },
      { id: 'n2', chapterId: 'ch1', title: '路由表' },
    ]) {
      state = applyImportEvent(state, 'node_added', json({ node }));
    }
    expect(Object.keys(state.nodes)).toHaveLength(3);

    state = alignWithGraphNodes(state, [
      { id: 'n1', chapterId: 'ch1', title: 'CIDR 与子网划分' },
      { id: 'n2', chapterId: 'ch1', title: '路由表' },
    ]);
    expect(Object.keys(state.nodes).sort()).toEqual(['n1', 'n2']);
    expect(state.aligned).toBe(true);
  });

  it('非法事件数据不抛错；未知事件忽略；usagePercent 按预算计算', () => {
    const state = createImportProgressState();
    expect(() => applyImportEvent(state, 'stage', '{bad json')).not.toThrow();
    expect(applyImportEvent(state, 'unknown_event', json({}))).toEqual(state);
    expect(usagePercent(206000, MONTHLY_TOKEN_QUOTA)).toBeCloseTo(4.12, 5);
    expect(usagePercent(88000, MONTHLY_CHAR_QUOTA)).toBeCloseTo(44, 5);
    expect(usagePercent(1, 0)).toBe(0);
  });
});
