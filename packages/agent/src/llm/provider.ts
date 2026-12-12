import { z } from 'zod';
import { ProviderError } from './client.js';
import type { Provider } from './client.js';
const costs = z.object({
  prompt_tokens: z.number().int().nonnegative(),
  completion_tokens: z.number().int().nonnegative(),
});
const answer = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })),
});
/** 商用兼容端点。白名单组包，禁止将业务上下文、文件、原始响应或凭据写进错误。 */
export function chatProvider(base: string, key: string, send: typeof fetch = fetch): Provider {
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
    const res = await send(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      redirect: 'error',
      signal: r.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: r.model,
        temperature: r.temperature,
        max_tokens: r.maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: r.system },
          { role: 'user', content },
        ],
      }),
    });
    const body: unknown = await res.json().catch(() => null);
    const cost = z.object({ usage: costs }).safeParse(body);
    const usage = cost.success
      ? {
          promptTokens: cost.data.usage.prompt_tokens,
          completionTokens: cost.data.usage.completion_tokens,
        }
      : undefined;
    if (!res.ok) throw new ProviderError(res.status, usage);
    if (!usage) throw new ProviderError(502);
    return { text: answer.safeParse(body).data?.choices[0]?.message.content ?? '', usage };
  };
}
