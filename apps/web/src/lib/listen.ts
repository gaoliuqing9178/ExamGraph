/**
 * WEB-12 听讲模式纯函数：句级高亮定位、时长格式化、配额估算、heard 信号与错误文案。
 * 复用 `@examgraph/engine` 的 `isHeard`（HEARD_RATIO = 0.9，不直接改掌握度 p）。
 */
import { isHeard } from '@examgraph/engine';
import type { AudioSegment, Lecture } from '@examgraph/schema';

export const PLAYBACK_RATES = [1, 1.25, 1.5] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

/**
 * 按当前毫秒位置查询高亮句索引。
 * 段间停顿（segments[i].endMs <= currentMs < segments[i+1].startMs）保持前一句，避免字幕闪烁；
 * 早于首句 startMs 或无字幕时返回 -1。
 */
export function activeSegmentIndex(segments: readonly AudioSegment[], currentMs: number): number {
  if (segments.length === 0 || !Number.isFinite(currentMs)) return -1;
  const first = segments[0]!;
  if (currentMs < first.startMs) return -1;
  let active = 0;
  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i]!;
    if (currentMs >= seg.startMs) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}

export function formatTimeMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function codePointCount(text: string): number {
  return [...text].length;
}

export function estimateQuotaChars(
  scriptText: string | null | undefined,
  lecture: Lecture | null,
): number {
  if (typeof scriptText === 'string' && scriptText.trim() !== '') {
    return codePointCount(scriptText.trim());
  }
  if (lecture === null) return 0;
  const parts: string[] = [lecture.tldr];
  for (const section of lecture.outline) {
    parts.push(section.title, section.body);
    if (section.speech) parts.push(section.speech);
  }
  if (lecture.workedExample !== undefined) {
    parts.push(lecture.workedExample.stem);
    for (const step of lecture.workedExample.steps) parts.push(step.text);
    parts.push(lecture.workedExample.answer);
  }
  parts.push(...lecture.pitfalls);
  if (lecture.memoryHook) parts.push(lecture.memoryHook);
  parts.push(...lecture.selfCheck);
  return codePointCount(parts.join(''));
}

export function shouldEmitHeard(playedRatio: number, alreadyEmitted: boolean): boolean {
  if (alreadyEmitted) return false;
  return isHeard(playedRatio);
}

/** 合并已播放毫秒区间（去重重叠部分），用于严格判定 ≥90% 实际播放（不计入快进跳过区间）。 */
export function sumMergedPlayedMs(intervals: readonly (readonly [number, number])[]): number {
  const valid: [number, number][] = [];
  for (const [rawStart, rawEnd] of intervals) {
    if (!Number.isFinite(rawStart) || !Number.isFinite(rawEnd)) continue;
    const start = Math.max(0, rawStart);
    const end = Math.max(0, rawEnd);
    if (end > start) valid.push([start, end]);
  }
  if (valid.length === 0) return 0;
  valid.sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  let total = 0;
  let [curStart, curEnd] = valid[0]!;
  for (let i = 1; i < valid.length; i += 1) {
    const [nextStart, nextEnd] = valid[i]!;
    if (nextStart <= curEnd) {
      if (nextEnd > curEnd) curEnd = nextEnd;
    } else {
      total += curEnd - curStart;
      curStart = nextStart;
      curEnd = nextEnd;
    }
  }
  total += curEnd - curStart;
  return Math.round(total);
}

export function formatQuotaExceededMessage(details: unknown): string {
  if (typeof details === 'object' && details !== null) {
    const resetsAt = (details as Record<string, unknown>)['resetsAt'];
    if (typeof resetsAt === 'string' && resetsAt.trim() !== '') {
      return `本月语音字符配额已耗尽，将于 ${resetsAt.trim()} 恢复。`;
    }
  }
  return '本月语音字符配额已耗尽，请下月配额恢复后重试。';
}

export function formatAudioReason(reason: string | undefined): string {
  if (reason === undefined || reason.trim() === '') return '语音尚未就绪';
  switch (reason) {
    case 'TTS_BUDGET_EXCEEDED':
      return '超出语音字符配额，可点击下方按钮按需生成。';
    case 'TTS_PROVIDER_NOT_CONFIGURED':
      return '当前环境未配置语音合成服务。';
    case 'TTS_TIMEOUT':
      return '语音合成超时，已保留讲义与口播稿，请重试。';
    case 'TTS_ALL_PROVIDERS_FAILED':
    case 'TTS_SYNTHESIS_FAILED':
      return '语音合成失败，已保留讲义与口播稿，请稍后重试。';
    case 'TTS_INVALID_TIMESTAMPS':
      return '语音时间戳校验未通过，已保留讲义与口播稿。';
    default:
      return `语音生成未完成（${reason}），已保留讲义与口播稿。`;
  }
}

export function buildAudioStreamUrl(courseId: string, nodeId: string): string {
  return `/api/v1/courses/${encodeURIComponent(courseId)}/audio/${encodeURIComponent(nodeId)}/stream`;
}
