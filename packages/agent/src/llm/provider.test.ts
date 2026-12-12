import { it, expect } from 'vitest';
import { z } from 'zod';
import { chatProvider, LLMClient, MemoryLedger, routesFromEnv } from '../index.js';
it('HTTP transport sends only the selected image and text and records real usage', async () => {
  let body = '';
  const provider = chatProvider('https://example.invalid/v1', 'test', async (_url, opts) => {
    body = String(opts?.body);
    return Response.json({
      choices: [{ message: { content: '{"x":1}' } }],
      usage: { prompt_tokens: 2, completion_tokens: 3 },
    });
  });
  const routes = routesFromEnv(
    Object.fromEntries(
      ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
        ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, `a:${t}-${k}`]),
      ),
    ),
  );
  const client = new LLMClient(routes, { a: provider }, new MemoryLedger());
  const res = await client.request(
    { courseId: 'course', jobId: 'job', stepKey: 'S1' },
    {
      schema: z.object({ x: z.number() }),
      tier: 'vision',
      user: '图',
      system: 'JSON',
      images: [{ mime: 'image/png', data: Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10) }],
    },
  );
  expect(body).toContain('data:image/png;base64,iVBORw0KGgo=');
  expect(body).not.toContain('course');
  expect(res.usage).toEqual({ promptTokens: 2, completionTokens: 3 });
});
