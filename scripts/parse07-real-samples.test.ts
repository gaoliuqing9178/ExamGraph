/**
 * PARSE-07 AC1 —— 真实 PPTX 全样本归一化守卫。
 *
 * 缺样本时 skip 而非 fail（AGENTS §12）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { parsePptx } from '../packages/docparse/src/index.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST = join(FIXTURES, 'manifest.json');

interface Manifest {
  samples: { slug: string; file: string; format: string }[];
}

const manifest: Manifest = existsSync(MANIFEST)
  ? (JSON.parse(readFileSync(MANIFEST, 'utf8')) as Manifest)
  : { samples: [] };
const presentSamples = manifest.samples.filter(
  (sample) => sample.format === 'pptx' && existsSync(join(FIXTURES, sample.file)),
);

describe.skipIf(presentSamples.length === 0)('PARSE-07 AC1 —— 真实 PPTX 全样本', () => {
  it('所有可绘块 bbox 均在 [0,1] 且 x0≤x1、y0≤y1', () => {
    let pages = 0;
    let located = 0;

    for (const sample of presentSamples) {
      const bytes = new Uint8Array(readFileSync(join(FIXTURES, sample.file)));
      const parsed = parsePptx(bytes, { docId: sample.slug });
      pages += parsed.pages.length;

      for (const page of parsed.pages) {
        for (const block of page.blocks) {
          if (block.kind === 'note') continue;
          const bbox = block.bbox;
          expect(bbox, `${sample.slug} p${page.page} ${block.id} 缺少 bbox`).toBeDefined();
          if (bbox === undefined) continue;
          located += 1;
          expect(bbox.x0, `${sample.slug} p${page.page} ${block.id} x0`).toBeGreaterThanOrEqual(0);
          expect(bbox.y0, `${sample.slug} p${page.page} ${block.id} y0`).toBeGreaterThanOrEqual(0);
          expect(bbox.x1, `${sample.slug} p${page.page} ${block.id} x1`).toBeLessThanOrEqual(1);
          expect(bbox.y1, `${sample.slug} p${page.page} ${block.id} y1`).toBeLessThanOrEqual(1);
          expect(bbox.x0, `${sample.slug} p${page.page} ${block.id} 左边界`).toBeLessThanOrEqual(bbox.x1);
          expect(bbox.y0, `${sample.slug} p${page.page} ${block.id} 上边界`).toBeLessThanOrEqual(bbox.y1);
        }
      }
    }

    console.log(`[PARSE-07] samples=${presentSamples.length} pages=${pages} locatedBlocks=${located}`);
    expect(pages).toBeGreaterThan(0);
    expect(located).toBeGreaterThan(0);
  }, 60_000);
});
