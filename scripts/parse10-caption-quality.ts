/**
 * PARSE-10 AC3 实测脚本：生理学纯图页（去重）+ 独立授权解剖图补充集（合计 ≥ 10 幅），
 * 通过真实 vision 模型（DashScope 兼容接口，默认 qwen3-vl-plus）调用 `captionImages`，
 * 分别统计「本课组」与「全体样本集」产出非空 caption 且至少 2 个 keyTerms 的通过率（门槛 ≥ 80%）。
 *
 * 用法：pnpm parse10:caption
 * 必需环境变量：DASHSCOPE_API_KEY（缺失立即报错，绝不回落默认值或打印密钥值）。
 * 可选环境变量：DASHSCOPE_VISION_MODEL（默认 qwen3-vl-plus）、DASHSCOPE_BASE_URL（默认 DashScope 兼容端点）。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  captionImages,
  parseImage,
  parsePptx,
  readSlideOrder,
  unzipPptx,
} from '../packages/docparse/src/index.js';
import type { ImageCaptionAdapter, ImageCaptionResult } from '../packages/docparse/src/index.js';
import { DocPageSchema } from '../packages/schema/src/index.js';
import type { DocPage } from '../packages/schema/src/index.js';
import { loadEnv } from './lib/env.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const FIXTURES = join(REPO_ROOT, 'data', 'fixtures', 'pptx');
const MANIFEST_PATH = join(FIXTURES, 'manifest.json');

const DEFAULT_MODEL = 'qwen3-vl-plus';
const DEFAULT_BASE_URL = 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const MIN_PASS_RATE = 0.8;
const MIN_TOTAL_IMAGES = 10;
const MIN_KEY_TERMS = 2;
const PER_IMAGE_TIMEOUT_MS = 45_000;
const MAX_RETRIES = 2;

interface ManifestCourse {
  slug: string;
  file: string;
  imageOnlyPages?: number[];
}

interface ManifestCaptionSample {
  slug: string;
  title: string;
  file: string;
  format: string;
  width: number;
  height: number;
  source: string;
  license: string;
}

interface Manifest {
  samples: ManifestCourse[];
  captionSamples?: ManifestCaptionSample[];
}

interface ImageEntry {
  key: string;
  group: 'physiology' | 'supplement';
  label: string;
  source: string;
  sha256: string;
  mime: string;
  bytes: Uint8Array;
  page: DocPage;
}

function sha256Of(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function mimeOf(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/png';
}

function entryKey(docId: string, page: number, blockId: string): string {
  return `${docId}\u0000${page}\u0000${blockId}`;
}

/** 从幻灯片 XML 与对应 _rels 解析单页唯一嵌入图片的 media 路径与字节 */
function extractSlideImageBytes(
  pkg: ReturnType<typeof unzipPptx>,
  slidePath: string,
): { mediaPath: string; bytes: Uint8Array } {
  const slideXml = pkg.text(slidePath);
  if (slideXml === undefined) throw new Error(`找不到幻灯片 XML：${slidePath}`);

  const embedMatch = /r:embed="([^"]+)"/.exec(slideXml);
  const relId = embedMatch?.[1];
  if (relId === undefined) throw new Error(`${slidePath} 未找到 r:embed 图片引用`);

  const relsPath = posix.join(
    posix.dirname(slidePath),
    '_rels',
    `${posix.basename(slidePath)}.rels`,
  );
  const relsXml = pkg.text(relsPath);
  if (relsXml === undefined) throw new Error(`找不到关系文件：${relsPath}`);

  const relPattern = new RegExp(
    `<Relationship[^>]*Id="${relId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*Target="([^"]+)"`,
  );
  const relPatternAlt = new RegExp(
    `<Relationship[^>]*Target="([^"]+)"[^>]*Id="${relId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`,
  );
  const target = relPattern.exec(relsXml)?.[1] ?? relPatternAlt.exec(relsXml)?.[1];
  if (target === undefined) throw new Error(`${relsPath} 未找到 ${relId} 的 Target`);

  const mediaPath = posix.normalize(posix.join(posix.dirname(slidePath), target));
  const bytes = pkg.bytes(mediaPath);
  if (bytes === undefined) throw new Error(`找不到媒体字节：${mediaPath}`);
  return { mediaPath, bytes };
}

/** 从模型文本输出中提取 JSON 对象（兼容 ```json 代码块与纯 JSON） */
function parseModelJson(raw: string): ImageCaptionResult {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error(`模型输出不包含 JSON 对象：${trimmed.slice(0, 160)}`);
  }
  const parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  const caption = typeof parsed['caption'] === 'string' ? parsed['caption'].trim() : '';
  const rawTerms = Array.isArray(parsed['keyTerms']) ? parsed['keyTerms'] : [];
  const keyTerms = rawTerms
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  const type =
    typeof parsed['type'] === 'string' && parsed['type'].trim() !== ''
      ? parsed['type'].trim()
      : 'anatomy';
  const latex =
    typeof parsed['latex'] === 'string' && parsed['latex'].trim() !== ''
      ? parsed['latex'].trim()
      : undefined;

  return {
    caption,
    keyTerms,
    type,
    ...(latex === undefined ? {} : { latex }),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function createDashScopeVisionAdapter(
  apiKey: string,
  baseUrl: string,
  model: string,
  imageMap: ReadonlyMap<string, { mime: string; bytes: Uint8Array }>,
): ImageCaptionAdapter {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const systemPrompt = [
    '你是大学医学与生理学课件的图像图注助手。',
    '请识别这张解剖/生理插图，并严格返回单个 JSON 对象（不要输出其他解释文字），格式：',
    '{"caption":"一句完整准确的中文或英文图注，概括图中解剖结构与生理意义","keyTerms":["核心术语1","核心术语2","核心术语3"],"type":"anatomy","latex":""}',
    '要求：caption 必须非空；keyTerms 至少 2 个具体解剖或生理术语；若图中无数学公式则 latex 留空字符串。',
  ].join('\n');

  return {
    async caption(request): Promise<ImageCaptionResult> {
      const lookup = imageMap.get(entryKey(request.docId, request.page, request.blockId));
      if (lookup === undefined) {
        throw new Error(`未找到图片字节：${request.docId}#p${request.page}#${request.blockId}`);
      }
      const dataUrl = `data:${lookup.mime};base64,${Buffer.from(lookup.bytes).toString('base64')}`;

      let lastError: Error | undefined;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
        if (attempt > 0) await sleep(600 * attempt);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: [
                  { type: 'image_url', image_url: { url: dataUrl } },
                  {
                    type: 'text',
                    text: '请为这张解剖图输出 JSON，包含非空 caption、至少 2 个 keyTerms 和 type。',
                  },
                ],
              },
            ],
          }),
          signal: request.signal,
        });

        if (res.ok) {
          const body = (await res.json()) as {
            choices?: { message?: { content?: string | { text?: string }[] } }[];
          };
          const content = body.choices?.[0]?.message?.content;
          const text =
            typeof content === 'string'
              ? content
              : Array.isArray(content)
                ? content.map((part) => part.text ?? '').join('')
                : '';
          if (text.trim() === '') throw new Error('模型返回空内容');
          return parseModelJson(text);
        }

        const errBody = (await res.text()).slice(0, 300);
        lastError = new Error(`DashScope HTTP ${res.status}: ${errBody}`);
        // 429 / 5xx 允许短暂退避重试，4xx 鉴权或入参错误直接失败
        if (res.status !== 429 && res.status < 500) break;
      }

      throw lastError ?? new Error('DashScope vision 调用失败');
    },
  };
}

function summarize(
  label: string,
  entries: readonly ImageEntry[],
  blockByKey: ReadonlyMap<string, DocPage['blocks'][number]>,
): { denominator: number; passed: number; rate: number } {
  let passed = 0;
  for (const entry of entries) {
    const block = blockByKey.get(entry.key);
    const caption = block?.caption?.trim() ?? '';
    const terms = (block?.keyTerms ?? []).filter((t) => t.trim().length > 0);
    if (caption.length > 0 && terms.length >= MIN_KEY_TERMS) passed += 1;
  }
  const denominator = entries.length;
  const rate = denominator === 0 ? 0 : passed / denominator;
  console.log(
    `  [${label}] 通过 ${passed} / ${denominator} = ${(rate * 100).toFixed(1)}%（门槛 ≥ ${(MIN_PASS_RATE * 100).toFixed(0)}%）`,
  );
  return { denominator, passed, rate };
}

async function main(): Promise<void> {
  const env = loadEnv();
  const apiKey = env['DASHSCOPE_API_KEY'];
  if (apiKey === undefined || apiKey === '') {
    throw new Error('缺少环境变量 DASHSCOPE_API_KEY（请配置环境变量或在本地 .env.local 注入）');
  }
  const model = env['DASHSCOPE_VISION_MODEL'] || DEFAULT_MODEL;
  const baseUrl = env['DASHSCOPE_BASE_URL'] || DEFAULT_BASE_URL;

  if (!existsSync(MANIFEST_PATH)) {
    throw new Error(`找不到 ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
  const phys = manifest.samples.find((s) => s.slug === 'physiology');
  if (phys === undefined || phys.imageOnlyPages === undefined || phys.imageOnlyPages.length === 0) {
    throw new Error('manifest.samples 缺少 physiology 或 imageOnlyPages 标注');
  }

  const physBytes = new Uint8Array(readFileSync(join(FIXTURES, phys.file)));
  const pkg = unzipPptx(physBytes);
  const order = readSlideOrder(pkg);
  const parsedPhys = parsePptx(physBytes, { docId: phys.slug });

  const physEntries: ImageEntry[] = [];
  const seenDigests = new Set<string>();
  const imageMap = new Map<string, { mime: string; bytes: Uint8Array }>();

  for (const visiblePage of phys.imageOnlyPages) {
    const slide = order.slides[visiblePage - 1];
    const docPage = parsedPhys.pages[visiblePage - 1];
    if (slide === undefined || docPage === undefined) {
      throw new Error(`physiology 缺少可见页 ${visiblePage}`);
    }
    const imageBlock = docPage.blocks.find((b) => b.kind === 'image');
    if (imageBlock === undefined) {
      throw new Error(`physiology 第 ${visiblePage} 页缺少 image 块`);
    }
    const { mediaPath, bytes } = extractSlideImageBytes(pkg, slide.path);
    const digest = sha256Of(bytes);
    if (seenDigests.has(digest)) continue;
    seenDigests.add(digest);

    const key = entryKey(docPage.docId, docPage.page, imageBlock.id);
    const mime = mimeOf(mediaPath);
    imageMap.set(key, { mime, bytes });
    physEntries.push({
      key,
      group: 'physiology',
      label: `physiology#p${visiblePage}`,
      source: `${phys.file} (page ${visiblePage}, ${mediaPath})`,
      sha256: digest,
      mime,
      bytes,
      page: docPage,
    });
  }

  const supplementEntries: ImageEntry[] = [];
  for (const sample of manifest.captionSamples ?? []) {
    const fullPath = join(FIXTURES, sample.file);
    if (!existsSync(fullPath)) {
      throw new Error(`缺少补充解剖图样本：${dirname(fullPath)}/${sample.file}`);
    }
    const bytes = new Uint8Array(readFileSync(fullPath));
    const digest = sha256Of(bytes);
    if (seenDigests.has(digest)) continue;
    seenDigests.add(digest);

    const docPage = parseImage({
      docId: sample.slug,
      width: sample.width,
      height: sample.height,
      imageId: sample.slug,
    });
    const key = entryKey(docPage.docId, docPage.page, sample.slug);
    const mime = mimeOf(sample.file);
    imageMap.set(key, { mime, bytes });
    supplementEntries.push({
      key,
      group: 'supplement',
      label: sample.slug,
      source: `${sample.file} (${sample.source}, ${sample.license})`,
      sha256: digest,
      mime,
      bytes,
      page: docPage,
    });
  }

  const allEntries = [...physEntries, ...supplementEntries];
  console.log('== PARSE-10 AC3 真实 vision 图注质量验证 ==');
  console.log(
    `  provider=dashscope-compatible model=${model} baseUrl=${baseUrl} ` +
      `本课去重=${physEntries.length} 补充独立图=${supplementEntries.length} 全体独立图=${allEntries.length}`,
  );

  if (allEntries.length < MIN_TOTAL_IMAGES) {
    throw new Error(`全体独立解剖图仅 ${allEntries.length} 幅，不足 ${MIN_TOTAL_IMAGES} 幅`);
  }

  const adapter = createDashScopeVisionAdapter(apiKey, baseUrl, model, imageMap);
  const captioned = await captionImages(
    allEntries.map((e) => e.page),
    adapter,
    { timeoutMs: PER_IMAGE_TIMEOUT_MS },
  );

  const blockByKey = new Map<string, DocPage['blocks'][number]>();
  for (const page of captioned.pages) {
    DocPageSchema.parse(page);
    for (const block of page.blocks) {
      if (block.kind === 'image') {
        blockByKey.set(entryKey(page.docId, page.page, block.id), block);
      }
    }
  }
  const recordByKey = new Map<string, (typeof captioned.results)[number]>();
  allEntries.forEach((entry, i) => {
    const rec = captioned.results[i];
    if (rec !== undefined) recordByKey.set(entry.key, rec);
  });

  console.log('\n== 逐图结果 ==');
  for (const entry of allEntries) {
    const block = blockByKey.get(entry.key);
    const record = recordByKey.get(entry.key);
    const caption = block?.caption?.trim() ?? '';
    const terms = (block?.keyTerms ?? []).filter((t) => t.trim().length > 0);
    const ok = caption.length > 0 && terms.length >= MIN_KEY_TERMS;
    console.log(
      `  ${ok ? 'PASS' : 'FAIL'}  [${entry.group}] ${entry.label} sha256=${entry.sha256.slice(0, 16)} ` +
        `source="${entry.source}" status=${record?.status ?? 'none'} type=${record?.type ?? '-'} ` +
        `keyTerms(${terms.length})=${JSON.stringify(terms)} caption=${JSON.stringify(caption)}`,
    );
    if (record?.message !== undefined) {
      console.log(`        error=${record.message}`);
    }
  }

  console.log('\n== 汇总统计 ==');
  const physSummary = summarize('本课组（生理学纯图页去重）', physEntries, blockByKey);
  const allSummary = summarize('全体样本集（≥10 幅独立解剖图）', allEntries, blockByKey);

  const passed =
    captioned.results.length === allEntries.length &&
    physSummary.denominator > 0 &&
    physSummary.rate >= MIN_PASS_RATE &&
    allSummary.denominator >= MIN_TOTAL_IMAGES &&
    allSummary.rate >= MIN_PASS_RATE;

  console.log(`  实际调用数=${captioned.results.length}（预期 ${allEntries.length}）`);
  console.log(passed ? '全部通过' : '存在未达标项');
  process.exitCode = passed ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
