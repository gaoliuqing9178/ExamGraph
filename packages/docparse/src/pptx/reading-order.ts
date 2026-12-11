/**
 * PARSE-06 —— 阅读顺序推断（§3.2 五条规则）。
 *
 * 1. role=title 的块排最前；
 * 2. 备注块 order=-1，排除出正文排序；
 * 3. 其余块按 y 中心分桶（桶高 = 页高/12）；
 * 4. 桶内按 x 升序；y 重叠 >60% 且 x 区间不重叠的两块视为同一视觉行，合并同一桶；
 * 5. 组合形状已在 PARSE-03 递归展开为独立块，这里按块坐标参与排序。
 *
 * 坐标已归一化，桶高恒为 1/12，因此桶号 = floor(y 中心 × 12)。
 * 纯函数：同一输入返回同一顺序。
 */
import type { DocBlock } from '@examgraph/schema';

export const READING_BUCKET_COUNT = 12;

/** §3.2 规则 4 的 y 重叠门槛 */
const VISUAL_ROW_Y_OVERLAP = 0.6;

type NoteBlock = Extract<DocBlock, { kind: 'note' }>;
type ContentBlock = Exclude<DocBlock, NoteBlock>;

interface Row {
  /** 原始数组下标，用于打破所有几何并列，保证确定性 */
  index: number;
  block: ContentBlock;
  bucket: number;
  yCenter: number;
  x0: number;
  x1: number;
  hasGeometry: boolean;
}

function isContentBlock(block: DocBlock): block is ContentBlock {
  return block.kind !== 'note';
}

function toRow(block: ContentBlock, index: number): Row {
  const bbox = block.bbox;
  if (bbox === undefined) {
    // 理论上有坐标的正文块都应带 bbox；兜底放到最后一桶，保持输入顺序。
    return {
      index,
      block,
      bucket: READING_BUCKET_COUNT,
      yCenter: 1,
      x0: 0,
      x1: 0,
      hasGeometry: false,
    };
  }

  const x0 = Math.min(bbox.x0, bbox.x1);
  const x1 = Math.max(bbox.x0, bbox.x1);
  const y0 = Math.min(bbox.y0, bbox.y1);
  const y1 = Math.max(bbox.y0, bbox.y1);
  const yCenter = (y0 + y1) / 2;

  return {
    index,
    block,
    bucket: Math.min(READING_BUCKET_COUNT - 1, Math.max(0, Math.floor(yCenter * READING_BUCKET_COUNT))),
    yCenter,
    x0,
    x1,
    hasGeometry: true,
  };
}

/** §3.2 规则 3/4：先桶，桶内再按 x 升序；y 中心只用于打破 x 并列 */
function compareVisual(a: Row, b: Row): number {
  return a.bucket - b.bucket || a.x0 - b.x0 || a.yCenter - b.yCenter || a.index - b.index;
}

/** 同一视觉行内按 x 从左到右 */
function compareWithinRow(a: Row, b: Row): number {
  return a.x0 - b.x0 || a.yCenter - b.yCenter || a.index - b.index;
}

/** 两块的 y 重叠是否超过较小高度的 60% */
function sharesVisualRow(a: Row, b: Row): boolean {
  if (!a.hasGeometry || !b.hasGeometry) return false;
  const aBBox = a.block.bbox;
  const bBBox = b.block.bbox;
  if (aBBox === undefined || bBBox === undefined) return false;

  const aTop = Math.min(aBBox.y0, aBBox.y1);
  const aBottom = Math.max(aBBox.y0, aBBox.y1);
  const bTop = Math.min(bBBox.y0, bBBox.y1);
  const bBottom = Math.max(bBBox.y0, bBBox.y1);
  const overlap = Math.max(0, Math.min(aBottom, bBottom) - Math.max(aTop, bTop));
  const smallerHeight = Math.min(aBottom - aTop, bBottom - bTop);
  const yOverlap = smallerHeight > 0 ? overlap / smallerHeight : 0;

  // 左右并排：x 区间不重叠（端点相接算不重叠）
  const xDisjoint = a.x1 <= b.x0 || b.x1 <= a.x0;
  return yOverlap > VISUAL_ROW_Y_OVERLAP && xDisjoint;
}

function createUnionFind(size: number) {
  const parents = Array.from({ length: size }, (_, index) => index);

  function find(index: number): number {
    let root = index;
    for (;;) {
      const parent = parents[root] ?? root;
      if (parent === root) break;
      root = parent;
    }
    let current = index;
    while (current !== root) {
      const parent = parents[current] ?? root;
      parents[current] = root;
      current = parent;
    }
    return root;
  }

  function union(a: number, b: number): void {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parents[rootB] = rootA;
  }

  return { find, union };
}

/**
 * 对一页的块重排并写入连续 order。
 * 备注块原样保留（order=-1），排在返回数组末尾。
 */
export function applyReadingOrder(blocks: readonly DocBlock[]): DocBlock[] {
  const notes: NoteBlock[] = [];
  const rows: Row[] = [];

  for (const block of blocks) {
    if (!isContentBlock(block)) {
      notes.push(block);
      continue;
    }
    rows.push(toRow(block, rows.length));
  }

  const titles = rows.filter((row) => row.block.role === 'title').sort(compareVisual);
  const body = rows.filter((row) => row.block.role !== 'title');

  // 规则 4：把同一视觉行的块并到同一组（并查集）。
  const unionFind = createUnionFind(body.length);
  for (let i = 0; i < body.length; i += 1) {
    for (let j = i + 1; j < body.length; j += 1) {
      const left = body[i];
      const right = body[j];
      if (left !== undefined && right !== undefined && sharesVisualRow(left, right)) {
        unionFind.union(i, j);
      }
    }
  }

  const groups = new Map<number, Row[]>();
  body.forEach((row, index) => {
    const root = unionFind.find(index);
    const group = groups.get(root);
    if (group === undefined) {
      groups.set(root, [row]);
    } else {
      group.push(row);
    }
  });

  const orderedGroups = [...groups.values()]
    .map((group) => [...group].sort(compareWithinRow))
    .sort((a, b) => {
      const firstA = a[0];
      const firstB = b[0];
      if (firstA === undefined || firstB === undefined) return 0;
      return compareVisual(firstA, firstB);
    });

  const ordered = [...titles, ...orderedGroups.flat()];

  return [
    ...ordered.map((row, index) => ({ ...row.block, order: index })),
    ...notes,
  ];
}
