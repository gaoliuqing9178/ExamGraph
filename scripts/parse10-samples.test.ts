/**
 * PARSE-10 AC3 样本守卫：生理学纯图页（去重）+ 独立授权解剖图补充集必须合计 ≥ 10 幅互异解剖图。
 *
 * 覆盖：样本与 license.md 齐备、PNG 魔数与尺寸自洽、字节数与 SHA-256 与 manifest 一致、
 * 与生理学 ppt/media 合并去重后总独立解剖图 ≥ 10 幅。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { unzipPptx } from '../packages/docparse/src/index.js';

const FIXTURES = fileURLToPath(new URL('../data/fixtures/pptx/', import.meta.url));
const MAX_BYTES = 5 * 1024 * 1024;
const PNG_SIGNATURE = '89504e470d0a1a0a';

interface CaptionSample {
  slug: string;
  title: string;
  file: string;
  licenseFile: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
  sha256: string;
  source: string;
  sourceUrl: string;
  pngUrl: string;
  license: string;
}

interface Manifest {
  samples: { slug: string; file: string; imageOnlyPages?: number[] }[];
  captionSamples?: CaptionSample[];
}

const manifest = JSON.parse(
  readFileSync(new URL('../data/fixtures/pptx/manifest.json', import.meta.url), 'utf8'),
) as Manifest;

const captionSamples = manifest.captionSamples ?? [];
const physiologySample = manifest.samples.find((s) => s.slug === 'physiology');

function sha256Of(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('PARSE-10 AC3 独立解剖图样本集', () => {
  it('manifest.captionSamples 至少补 4 幅，且 slug 唯一', () => {
    expect(captionSamples.length).toBeGreaterThanOrEqual(4);
    expect(new Set(captionSamples.map((s) => s.slug)).size).toBe(captionSamples.length);
  });

  it.each(captionSamples.map((s) => [s.slug, s] as const))(
    '%s：图片与 license.md 在盘，PNG 头、尺寸、字节数与 SHA-256 与 manifest 一致',
    (_slug, sample) => {
      const filePath = `${FIXTURES}${sample.file}`;
      const licensePath = `${FIXTURES}${sample.licenseFile}`;
      expect(existsSync(filePath), `缺样本 ${sample.file}`).toBe(true);
      expect(existsSync(licensePath), `缺授权文件 ${sample.licenseFile}`).toBe(true);

      const bytes = readFileSync(filePath);
      expect(statSync(filePath).size).toBe(sample.bytes);
      expect(bytes.byteLength).toBeLessThanOrEqual(MAX_BYTES);
      expect(bytes.subarray(0, 8).toString('hex')).toBe(PNG_SIGNATURE);
      expect(bytes.readUInt32BE(16)).toBe(sample.width);
      expect(bytes.readUInt32BE(20)).toBe(sample.height);
      expect(sha256Of(bytes)).toBe(sample.sha256.toLowerCase());
      expect(sample.license.length).toBeGreaterThan(0);
      expect(sample.sourceUrl.startsWith('https://')).toBe(true);
      expect(sample.pngUrl.startsWith('https://')).toBe(true);
    },
  );

  it('生理学原样本去重解剖图 + 补充样本合计 ≥ 10 幅互异独立图', () => {
    expect(physiologySample).toBeDefined();
    const physPath = `${FIXTURES}${physiologySample?.file ?? ''}`;
    expect(existsSync(physPath)).toBe(true);

    const pkg = unzipPptx(new Uint8Array(readFileSync(physPath)));
    const physMedia = pkg.paths.filter((p) => p.startsWith('ppt/media/'));
    const physDigests = new Set<string>();
    for (const mediaPath of physMedia) {
      const raw = pkg.bytes(mediaPath);
      if (raw !== undefined) physDigests.add(sha256Of(raw));
    }
    expect(physDigests.size).toBe(6);

    const allDigests = new Set<string>(physDigests);
    for (const sample of captionSamples) {
      allDigests.add(sha256Of(readFileSync(`${FIXTURES}${sample.file}`)));
    }
    expect(allDigests.size).toBeGreaterThanOrEqual(10);
    expect(allDigests.size).toBe(physDigests.size + captionSamples.length);
  });
});
