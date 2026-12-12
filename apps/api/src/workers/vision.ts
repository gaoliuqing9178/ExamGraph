import { parsePptxWithDegradation, pptxImages, transcribeFormulas } from '@examgraph/docparse';
import type { LLMClient, Scope } from '@examgraph/agent';
import { z } from 'zod';
const formula = z.object({
  latex: z.string().trim().min(1),
  speech: z
    .string()
    .trim()
    .min(1)
    .regex(/^[^\\]+$/),
});
const caption = z.object({
  caption: z.string().trim().min(1),
  keyTerms: z.array(z.string()),
  type: z.string(),
  latex: z.string().optional(),
});
export async function parseWithVision(
  bytes: Uint8Array,
  docId: string,
  client: LLMClient,
  scope: Scope,
) {
  const imageFor = pptxImages(bytes);
  const parsed = await parsePptxWithDegradation({
    bytes,
    docId,
    vlmAdapter: {
      async caption({ page, blockId, signal }) {
        const image = imageFor(page, blockId);
        if (!image) throw new Error('MISSING_RASTER');
        const { data } = await client.request(scope, {
          tier: 'vision',
          system:
            '仅据图片返回 JSON：caption 中文图注、keyTerms 字符串数组、type 图类型，可选 latex 字符串。',
          user: '请描述这张图。',
          images: [image],
          schema: caption,
          signal,
        });
        const { latex, ...required } = data;
        return latex === undefined ? required : { ...required, latex };
      },
    },
  });
  const { pages, results } = await transcribeFormulas(parsed.report.pages, {
    async transcribe({ text, signal }) {
      return (
        await client.request(scope, {
          tier: 'vision',
          system: '将公式转为 JSON：latex 和不含反斜杠命令的中文口语 speech。',
          user: text,
          schema: formula,
          signal,
        })
      ).data;
    },
  });
  return {
    pages,
    formulas: results,
    captions: parsed.vlmResult?.results ?? [],
    report: { ...parsed.report, pages },
  };
}
