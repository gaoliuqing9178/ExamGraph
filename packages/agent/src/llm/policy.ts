/**
 * 按阶段分配推理强度（DeepSeek `thinking` / `reasoning_effort`）的唯一事实来源。
 * - 禁止在 provider 包装层全局抬升 `max_tokens`；
 * - `max` 不再出现在默认配置中，仅允许作为显式实验覆盖项传入。
 */
export type ThinkingEffort = 'off' | 'low' | 'medium' | 'high' | 'max';

export interface StageThinkingPolicy {
  S2: ThinkingEffort;
  S3: ThinkingEffort;
  S4: ThinkingEffort;
  S8: ThinkingEffort;
  S9_generate: ThinkingEffort;
  S9_verify: ThinkingEffort;
  default: ThinkingEffort;
}

export const DEFAULT_STAGE_THINKING_POLICY: Readonly<StageThinkingPolicy> = Object.freeze({
  S2: 'off',
  S3: 'off',
  S4: 'off',
  S8: 'off',
  S9_generate: 'off',
  S9_verify: 'high',
  default: 'off',
});

/** 根据 `stepKey` 解析对应阶段的推理强度，支持局部覆盖（如实验单开 `{ S4: 'max' }`）。 */
export function resolveStageEffort(
  stepKey: string,
  overrides?: Partial<StageThinkingPolicy>,
): ThinkingEffort {
  const policy: StageThinkingPolicy = {
    ...DEFAULT_STAGE_THINKING_POLICY,
    ...(overrides ?? {}),
  };
  if (stepKey.startsWith('S2')) return policy.S2;
  if (stepKey.startsWith('S3')) return policy.S3;
  if (stepKey.startsWith('S4')) return policy.S4;
  if (stepKey.startsWith('S8')) return policy.S8;
  if (stepKey.startsWith('S9')) {
    if (stepKey.includes(':verify')) return policy.S9_verify;
    return policy.S9_generate;
  }
  return policy.default;
}

/** 构造 DeepSeek 兼容请求体的思考控制字段；绝不修改调用方 `max_tokens`。 */
export function buildDeepSeekThinkingFields(effort: ThinkingEffort): Record<string, unknown> {
  if (effort === 'off') {
    return { thinking: { type: 'disabled' }, stream: false };
  }
  return {
    thinking: { type: 'enabled' },
    reasoning_effort: effort,
    stream: false,
  };
}
