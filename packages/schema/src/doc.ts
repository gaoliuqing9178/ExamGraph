/**
 * §3.2 课件抽象：DocPage 与 DocBlock。
 *
 * v1.1 的 Evidence 只能表达 PDF 的「行」；PPTX 的天然单元是形状，
 * 因此泛化为「页 + 块」（C2 变更）。
 */
import { z } from 'zod';

/** 课件类型；image 为独立图片上传形成的单页文档。 */
export const DocKindSchema = z.enum(['pdf', 'pptx', 'image']);
export type DocKind = z.infer<typeof DocKindSchema>;

/** 逐页解析/渲染诊断码（D2-3）。 */
export const DocDiagnosticCodeSchema = z.enum([
  'partial',
  'ocr_degraded',
  'render_failed',
  'ratio_mismatch',
]);
export type DocDiagnosticCode = z.infer<typeof DocDiagnosticCodeSchema>;

export const DocDiagnosticSchema = z.object({
  code: DocDiagnosticCodeSchema,
  message: z.string().optional(),
});
export type DocDiagnostic = z.infer<typeof DocDiagnosticSchema>;

/**
 * 归一化坐标，原点左上，取值 0~1。
 * 规格只写「归一化 0~1」，未说明是否允许越界；
 * 解析端算出的 bbox 可能因形状跨页而略超出，这里不裁剪也不拒绝，
 * 由渲染层 clamp —— 避免 schema 拒掉解析器的合法中间产物。`[选定]`
 */
export const BBoxSchema = z.object({
  x0: z.number(),
  y0: z.number(),
  x1: z.number(),
  y1: z.number(),
});
export type BBox = z.infer<typeof BBoxSchema>;

export const BlockKindSchema = z.enum(['text', 'table', 'image', 'formula', 'chart', 'note']);
export type BlockKind = z.infer<typeof BlockKindSchema>;

export const BlockRoleSchema = z.enum(['title', 'body', 'note']);
export type BlockRole = z.infer<typeof BlockRoleSchema>;

/**
 * 块 id 的稳定性约定（§3.2）：
 * - pdf 为 "L<行号>"，如 "L12"
 * - pptx 为形状 id "sp3" 或表格单元格 "sp5!r2c1"
 *
 * 规格未规定是否强制该格式。强制会让解析器的 id 约定变成硬契约，
 * 未来改 id 规则（如加文档前缀）就成了破坏性变更，因此只要求非空字符串。`[选定]`
 */
const docBlockBase = {
  id: z.string().min(1),
  /** 文本内容；image 先为空，由 VLM 回填 caption */
  text: z.string(),
  /** 备注等没有可绘制位置的块可省略；缺失时消费方不得画框。 */
  bbox: BBoxSchema.optional(),
  /** 归一化到页高的比例，用于标题识别 */
  fontSize: z.number().optional(),
  /** 仅 image：VLM 生成的一句话图注 */
  caption: z.string().optional(),
  /** 仅 image：VLM 提取的关键术语 */
  keyTerms: z.array(z.string()).optional(),
  /** 仅 formula：VLM 转写的 LaTeX */
  latex: z.string().optional(),
  /** 仅 formula：口语化读法，供 TTS 用，如 "c 等于 w 乘以 p" */
  speech: z.string().optional(),
} as const;

/**
 * 备注块（D1 裁决）：`kind` 与 `role` 必须同为 `note`，专用 `order=-1`。
 * 用两分支 union 而不是 superRefine，是为了让该约束能导出成 JSON Schema
 * （D1 要求 DocBlock.json / DocPage.json 内联块都能表达）。
 */
const NoteDocBlockSchema = z.object({
  ...docBlockBase,
  kind: z.literal('note'),
  role: z.literal('note'),
  order: z.literal(-1),
});

/** 参与正文阅读的块：order 为非负整数，role 只能是 title/body */
const ContentDocBlockSchema = z.object({
  ...docBlockBase,
  kind: z.enum(['text', 'table', 'image', 'formula', 'chart']),
  role: z.enum(['title', 'body']).optional(),
  order: z.number().int().min(0),
});

export const DocBlockSchema = z.union([NoteDocBlockSchema, ContentDocBlockSchema]);
export type DocBlock = z.infer<typeof DocBlockSchema>;

export const DocPageSchema = z.object({
  docId: z.string().min(1),
  /** 1-based */
  page: z.number().int().min(1),
  kind: DocKindSchema,
  /** pt，用于 LibreOffice 转换后的比例校验 */
  width: z.number().positive(),
  height: z.number().positive(),
  hasTextLayer: z.boolean(),
  blocks: z.array(DocBlockSchema),
  /** 逐页解析、OCR 与渲染状态；旧数据可省略。 */
  diagnostics: z.array(DocDiagnosticSchema).optional(),
});
export type DocPage = z.infer<typeof DocPageSchema>;

/**
 * 证据：页 + 块引用。
 * 展示用 quote 由 blocks 文本拼接，永不接受模型自由书写（§3.2）。
 *
 * `blocks` 允许为空数组：图表降级、讲义降级等路径可能只有页级证据。
 * 规格未要求至少一块。`[选定]`
 */
export const EvidenceSchema = z.object({
  docId: z.string().min(1),
  page: z.number().int().min(1),
  blocks: z.array(z.string().min(1)),
});
export type Evidence = z.infer<typeof EvidenceSchema>;
