import type { Scope } from '../llm/budget.js';
import type { LLMRequest, LLMResponse } from '../llm/client.js';

/** S2/S3 等阶段对 LLMClient 的最小依赖，便于测试在最外层替换实现。 */
export interface StageClient {
  request<T>(scope: Scope, req: LLMRequest<T>): Promise<LLMResponse<T>>;
}

export interface StageJob {
  courseId: string;
  jobId: string;
}

export interface StageRunOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export function stageScope(job: StageJob, stepKey: string): Scope {
  return { courseId: job.courseId, jobId: job.jobId, stepKey };
}
