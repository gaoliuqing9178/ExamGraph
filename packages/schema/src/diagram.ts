/**
 * §3.5 图表（DiagramSpec）—— 受约束的结构化 spec，而非直接让模型写 Mermaid/SVG（ADR-6）。
 *
 * 硬约束（AC4 / §5.10 规则 2）：
 * - nodes ≤ 18
 * - edges ≤ 30
 *
 * `label ≤ 18 字` 由 §5.10 的 C1 校验器负责，**不在 schema 层**（已裁决）。
 * 代价：LLM 输出超长 label 时 schema 会放行，到 §5.10 才拒，多一次 LLM 往返。
 */
import { z } from 'zod';

import { EvidenceSchema } from './doc.js';

export const DiagramKindSchema = z.enum(['flow', 'sequence', 'state', 'tree', 'compare']);
export type DiagramKind = z.infer<typeof DiagramKindSchema>;

export const DiagramShapeSchema = z.enum(['rect', 'diamond', 'circle', 'note']);
export type DiagramShape = z.infer<typeof DiagramShapeSchema>;

export const DiagramStatusSchema = z.enum(['verified', 'degraded']);
export type DiagramStatus = z.infer<typeof DiagramStatusSchema>;

/** AC4：nodes ≤ 18 */
export const DIAGRAM_MAX_NODES = 18;
/** AC4：edges ≤ 30 */
export const DIAGRAM_MAX_EDGES = 30;

export const DiagramNodeSchema = z.object({
  id: z.string().min(1),
  /**
   * 节点标签。长度上限（≤ 18 字）由 §5.10 的 C1 校验器检查，
   * schema 层只要求非空 —— 见模块注释的裁决说明。
   */
  label: z.string().min(1),
  shape: DiagramShapeSchema,
  group: z.string().optional(),
  /** 悬浮展开的一行补充 */
  detail: z.string().optional(),
});
export type DiagramNode = z.infer<typeof DiagramNodeSchema>;

export const DiagramEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  /** 如"是"/"否"/"超时" */
  label: z.string().optional(),
  style: z.enum(['solid', 'dashed']),
  arrow: z.enum(['normal', 'none', 'both']),
});
export type DiagramEdge = z.infer<typeof DiagramEdgeSchema>;

export const DiagramGroupSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
});
export type DiagramGroup = z.infer<typeof DiagramGroupSchema>;

export const DiagramLegendItemSchema = z.object({
  label: z.string().min(1),
  color: z.string().min(1),
});
export type DiagramLegendItem = z.infer<typeof DiagramLegendItemSchema>;

export const LayoutBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
});
export type LayoutBox = z.infer<typeof LayoutBoxSchema>;

/** 服务端 elkjs 计算后回写，前端只渲染（§5.10） */
export const DiagramLayoutSchema = z.object({
  nodes: z.record(z.string(), LayoutBoxSchema),
});
export type DiagramLayout = z.infer<typeof DiagramLayoutSchema>;

export const DiagramSpecSchema = z.object({
  nodeId: z.string().min(1),
  kind: DiagramKindSchema,
  title: z.string().min(1),
  /** 一句话说明这张图解释了什么（§5.10 规则 5） */
  caption: z.string().min(1),
  nodes: z.array(DiagramNodeSchema).max(DIAGRAM_MAX_NODES),
  edges: z.array(DiagramEdgeSchema).max(DIAGRAM_MAX_EDGES),
  groups: z.array(DiagramGroupSchema).optional(),
  legend: z.array(DiagramLegendItemSchema).optional(),
  evidence: z.array(EvidenceSchema),
  layout: DiagramLayoutSchema.optional(),
  status: DiagramStatusSchema,
});
export type DiagramSpec = z.infer<typeof DiagramSpecSchema>;
