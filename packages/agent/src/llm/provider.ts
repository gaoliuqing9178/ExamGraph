import { z } from 'zod';
import { ProviderError } from './client.js';
import type { Provider } from './client.js';
import { buildDeepSeekThinkingFields } from './policy.js';

const costs = z.object({
  prompt_tokens: z.number().int().nonnegative(),
  completion_tokens: z.number().int().nonnegative(),
  completion_tokens_details: z
    .object({ reasoning_tokens: z.number().int().nonnegative().optional() })
    .optional(),
});
const answer = z.object({
  choices: z.array(
    z.object({
      finish_reason: z.string().nullable().optional(),
      message: z.object({ content: z.string() }),
    }),
  ),
});

export interface ChatProviderOptions {
  /** 指定供应商协议特性：`deepseek` 会按 `r.reasoningEffort` 写入 thinking 字段，绝不抬高 `max_tokens`。 */
  providerKind?: 'openai' | 'deepseek' | 'dash';
  /** DashScope `qwen3/4` 默认关闭 thinking。 */
  dashscopeDisableThinking?: boolean;
}

/** 商用兼容端点。白名单组包，禁止将业务上下文、文件、原始响应或凭据写进错误。 */
export function chatProvider(
  base: string,
  key: string,
  send: typeof fetch = fetch,
  options: ChatProviderOptions = {},
): Provider {
  if (new URL(base).protocol !== 'https:' || !key) throw new Error('INVALID_PROVIDER_CONFIG');
  return async (r) => {
    const content = r.images
      ? [
          { type: 'text', text: r.user },
          ...r.images.map(({ mime, data }) => ({
            type: 'image_url',
            image_url: { url: `data:${mime};base64,${Buffer.from(data).toString('base64')}` },
          })),
        ]
      : r.user;
    const bodyObj: Record<string, unknown> = {
      model: r.model,
      temperature: r.temperature,
      max_tokens: r.maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: r.system },
        { role: 'user', content },
      ],
    };
    if (options.providerKind === 'deepseek' && r.reasoningEffort !== undefined) {
      Object.assign(bodyObj, buildDeepSeekThinkingFields(r.reasoningEffort));
    } else if (
      options.providerKind === 'dash' &&
      options.dashscopeDisableThinking !== false &&
      /^qwen[34]/i.test(r.model)
    ) {
      bodyObj['enable_thinking'] = false;
    }
    const res = await send(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      redirect: 'error',
      signal: r.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
    });
    const body: unknown = await res.json().catch(() => null);
    const cost = z.object({ usage: costs }).safeParse(body);
    const reasoningTokens = cost.success
      ? cost.data.usage.completion_tokens_details?.reasoning_tokens
      : undefined;
    const usage = cost.success
      ? {
          promptTokens: cost.data.usage.prompt_tokens,
          completionTokens: cost.data.usage.completion_tokens,
          ...(reasoningTokens === undefined ? {} : { reasoningTokens }),
        }
      : undefined;
    if (!res.ok) throw new ProviderError(res.status, usage);
    if (!usage) throw new ProviderError(502);
    const firstChoice = answer.safeParse(body).data?.choices[0];
    const finishReason =
      typeof firstChoice?.finish_reason === 'string' ? firstChoice.finish_reason : undefined;
    return {
      text: firstChoice?.message.content ?? '',
      usage,
      ...(finishReason === undefined ? {} : { finishReason }),
    };
  };
}
