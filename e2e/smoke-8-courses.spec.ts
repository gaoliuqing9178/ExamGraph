/**
 * QA-02 AC3 —— 快速 CI 冒烟 Spec（8 门样本课经真实 UI/API/DB/S1–S12 管线，仅替身外部 LLM/TTS）。
 * 注意：依 Codex 裁决 #3 §3，此替身 CI spec 不作为 AC3 的唯一证据；
 * 真实生产默认 `deepseek-flash` 8/8 证据由 `scripts/qa02-smoke-8-courses.ts` 独立实跑并落盘至
 * `.tmp/workflow/qa02/smoke-8-courses/summary.json`。
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CourseGraphSchema } from '@examgraph/schema';
import { expect, test } from '../apps/web/node_modules/@playwright/test/index.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURE_DIR = resolve(REPO_ROOT, 'data/fixtures/pptx');
const MANIFEST = JSON.parse(readFileSync(join(FIXTURE_DIR, 'manifest.json'), 'utf8')) as {
  samples: Array<{ slug: string; course: string; file: string; format: 'pptx' | 'pdf'; hasTextLayer?: boolean }>;
};
const API_PORT = Number(process.env['QA01_API_PORT'] ?? 3299);
const API_URL = `http://127.0.0.1:${API_PORT}`;

test('QA-02 AC3 CI 冒烟：4 份真实 PPTX 经真实上传与管线产出合法 CourseGraph（完整 8 门真实 LLM 见 qa02-smoke-8-courses.ts）', async ({
  request,
}) => {
  const userId = `u_qa02_ci_smoke_${Date.now()}`;
  await request.post(`${API_URL}/__qa01/ensure-user`, { data: { userId } });
  const headers = { authorization: `Bearer ${userId}` };

  try {
    const pptxSamples = MANIFEST.samples.filter((s) => s.format === 'pptx');
    expect(pptxSamples).toHaveLength(4);

    for (const sample of pptxSamples) {
      const createRes = await request.post(`${API_URL}/api/v1/courses`, {
        headers,
        data: { name: `Smoke-${sample.slug}`, licenseAck: true },
      });
      expect(createRes.status()).toBe(201);
      const { courseId } = (await createRes.json()) as { courseId: string };

      const bytes = readFileSync(join(FIXTURE_DIR, sample.file));
      const uploadRes = await request.post(`${API_URL}/api/v1/courses/${courseId}/documents`, {
        headers,
        multipart: {
          kind: 'pptx',
          file: {
            name: sample.file.split('/').at(-1) ?? `${sample.slug}.pptx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            buffer: bytes,
          },
        },
      });
      expect(uploadRes.status()).toBe(202);

      const ingestRes = await request.post(`${API_URL}/api/v1/courses/${courseId}/ingest`, {
        headers,
        data: {},
      });
      expect(ingestRes.status()).toBe(202);
      const { jobId } = (await ingestRes.json()) as { jobId: string };

      // 轮询直到图谱就绪（GET /graph 200）
      let graphBody: unknown = null;
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const gRes = await request.get(`${API_URL}/api/v1/courses/${courseId}/graph`, { headers });
        if (gRes.status() === 200) {
          graphBody = await gRes.json();
          break;
        }
        await new Promise((r) => setTimeout(r, 300));
      }
      expect(graphBody, `Course ${sample.slug} (job=${jobId}) graph ready timeout`).not.toBeNull();
      const parsed = CourseGraphSchema.safeParse(graphBody);
      expect(parsed.success, `Course ${sample.slug} schema invalid: ${JSON.stringify(parsed)}`).toBe(true);
    }
  } finally {
    await request.post(`${API_URL}/__qa01/cleanup-user`, { data: { userId } });
  }
});
