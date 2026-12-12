import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { LLMClient, MemoryLedger, ProviderError, routesFromEnv } from '@examgraph/agent';
import type { ProviderRequest } from '@examgraph/agent';
import { parseWithVision } from './vision.js';
const files = [
  'discrete-math/10-groups-and-rings.pptx',
  'physiology/phyl142l-heart-circulation.pptx',
];
it.each([true, false])(
  'AC6 vision real PPTX provider available=%s',
  async (available) => {
    const calls: ProviderRequest[] = [];
    const routes = routesFromEnv(
      Object.fromEntries(
        ['FAST', 'REASONING', 'VERIFY', 'VISION'].flatMap((t) =>
          ['PRIMARY', 'FALLBACK'].map((k) => [`LLM_${t}_${k}`, `p:${t}-${k}`]),
        ),
      ),
    );
    const client = new LLMClient(
      routes,
      {
        p: async (r) => {
          calls.push(r);
          if (!available) throw new ProviderError(503);
          return {
            text: JSON.stringify(
              r.images
                ? { caption: '心脏', keyTerms: ['心脏'], type: '结构' }
                : { latex: 'x', speech: '未知数' },
            ),
            usage: { promptTokens: 1, completionTokens: 1 },
          };
        },
      },
      new MemoryLedger(),
      async () => {},
    );
    for (const [i, file] of files.entries()) {
      const bytes = readFileSync(
        new URL(`../../../../data/fixtures/pptx/${file}`, import.meta.url),
      );
      const out = await parseWithVision(bytes, `doc${i}`, client, {
        courseId: 'A',
        jobId: 'j',
        stepKey: 'S1',
      });
      const records = i === 0 ? out.formulas : out.captions;
      expect(records.length).toBeGreaterThan(0);
      expect(records.every((r) => r.status === (available ? 'ok' : 'failed'))).toBe(true);
      const blocks = out.pages.flatMap((p) => p.blocks);
      expect(blocks.some((b) => (i === 0 ? b.latex === 'x' : b.caption === '心脏'))).toBe(
        available,
      );
      console.log({ file, count: records.length, status: records[0]?.status });
      for (const r of calls) {
        expect(r.model).toMatch(/^VISION-/);
        expect(r.tier).toBe('vision');
        expect(r.user.length).toBeLessThan(10000);
        expect(r).not.toHaveProperty('bytes');
        if (r.images) {
          const image = r.images[0]!;
          expect(image.mime).toMatch(/^image\/(jpeg|png|gif|webp)$/);
          expect(image.data.byteLength).toBeLessThan(bytes.length);
          expect(Array.from(image.data.slice(0, 2))).not.toEqual([80, 75]);
        } else expect(blocks.some((b) => b.kind === 'formula' && b.text === r.user)).toBe(true);
      }
      console.log({
        tier: calls[0]?.tier,
        requests: calls.length,
        images: calls
          .filter((r) => r.images)
          .map((r) => r.images?.[0]?.mime)
          .slice(0, 8),
      });
      calls.length = 0;
    }
  },
  30000,
);
