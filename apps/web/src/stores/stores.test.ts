import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import type { AudioAsset, CourseGraph, DiagramSpec, Lecture, Plan } from '@examgraph/schema';

import { useAudioStore } from './audio.js';
import { useCourseStore } from './course.js';
import { useDiagramStore } from './diagram.js';
import { useLearnStore } from './learn.js';
import { useLectureStore } from './lecture.js';
import { usePlanStore } from './plan.js';
import { useUiStore } from './ui.js';

beforeEach(() => {
  setActivePinia(createPinia());
});

describe('六个 store 分层', () => {
  it('ui：toast 可推入与 dismiss，错误态可查询', () => {
    const ui = useUiStore();
    ui.pushToast('请求失败（500）', 'error');
    expect(ui.toasts).toHaveLength(1);
    expect(ui.hasError).toBe(true);
    ui.dismissToast(ui.toasts[0]!.id);
    expect(ui.toasts).toHaveLength(0);
    expect(ui.hasError).toBe(false);
  });

  it('course：保存课程 id 与图谱', () => {
    const course = useCourseStore();
    course.setCourseId('c_1');
    course.setGraph({ nodes: [], edges: [] } as unknown as CourseGraph);
    expect(course.courseId).toBe('c_1');
    expect(course.graph).not.toBeNull();
  });

  it('plan：写入计划时同步 feasible，并支持跨路由存取 lastDiff', () => {
    const plan = usePlanStore();
    plan.setPlan({ expected: { feasible: true } } as unknown as Plan);
    expect(plan.feasible).toBe(true);
    plan.setPlan(null);
    expect(plan.feasible).toBe(false);

    const diff = { added: [], removed: [], moved: [], counts: { added: 0, moved: 0, removed: 0 } };
    plan.setLastDiff('c_1', diff);
    expect(plan.consumeLastDiff('c_2')).toBeNull();
    expect(plan.consumeLastDiff('c_1')).toEqual(diff);
    expect(plan.consumeLastDiff('c_1')).toBeNull();
  });

  it('lecture：按节点存取讲义', () => {
    const lecture = useLectureStore();
    const value = { nodeId: 'n_1' } as unknown as Lecture;
    lecture.setLecture('n_1', value);
    expect(lecture.getLecture('n_1')).toEqual(value);
    expect(lecture.getLecture('n_2')).toBeNull();
  });

  it('audio：写入资产后就绪状态为 ready', () => {
    const audio = useAudioStore();
    audio.setReadiness('n_1', 'loading');
    expect(audio.readiness.n_1).toBe('loading');
    audio.setAsset('n_1', { url: 'audio/n_1.mp3' } as unknown as AudioAsset);
    expect(audio.readiness.n_1).toBe('ready');
    expect(audio.getAsset('n_1')).not.toBeNull();
  });

  it('diagram：按 courseId+nodeId 隔离保存图表并递增变体序号', () => {
    const diagram = useDiagramStore();
    diagram.setSpec('c_1', 'n_1', { nodeId: 'n_1', title: 'C1' } as unknown as DiagramSpec);
    expect(diagram.getSpec('c_1', 'n_1')?.title).toBe('C1');
    expect(diagram.getSpec('c_2', 'n_1')).toBeNull();
    expect(diagram.getEntry('c_2', 'n_1')).toBeNull();
    expect(diagram.nextVariant('c_1', 'n_1')).toBe(1);
    expect(diagram.nextVariant('c_1', 'n_1')).toBe(2);
    expect(diagram.nextVariant('c_2', 'n_1')).toBe(1);
  });

  it('learn：audio/diagram 404 缺失缓存按 courseId+nodeId 隔离，并支持清除', () => {
    const learn = useLearnStore();
    learn.markAudioMissing('c_1', 'n_1');
    learn.markDiagramMissing('c_1', 'n_1');
    expect(learn.isAudioMissing('c_1', 'n_1')).toBe(true);
    expect(learn.isAudioMissing('c_1', 'n_2')).toBe(false);
    expect(learn.isAudioMissing('c_2', 'n_1')).toBe(false);
    expect(learn.isDiagramMissing('c_1', 'n_1')).toBe(true);
    expect(learn.isDiagramMissing('c_1', 'n_2')).toBe(false);
    expect(learn.isDiagramMissing('c_2', 'n_1')).toBe(false);

    learn.clearAudioMissing('c_1', 'n_1');
    learn.clearDiagramMissing('c_1', 'n_1');
    expect(learn.isAudioMissing('c_1', 'n_1')).toBe(false);
    expect(learn.isDiagramMissing('c_1', 'n_1')).toBe(false);
  });
});
