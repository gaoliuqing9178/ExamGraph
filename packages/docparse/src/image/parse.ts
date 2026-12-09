import type { DocBlock, DocPage } from '@examgraph/schema';

export interface ParseImageOptions {
  docId?: string;
  width: number;
  height: number;
  imageId?: string;
}

export type ImageDocPage = Omit<DocPage, 'kind' | 'blocks'> & {
  kind: 'image';
  blocks: DocBlock[];
};

export function parseImage(options: ParseImageOptions): ImageDocPage {
  const { docId = 'doc', width, height, imageId = 'image-1' } = options;
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new RangeError('图片宽高必须为正的有限数');
  }

  const block: DocBlock = {
    id: imageId,
    kind: 'image',
    text: '',
    bbox: { x0: 0, y0: 0, x1: 1, y1: 1 },
    order: 0,
  };

  return {
    docId,
    page: 1,
    kind: 'image',
    width,
    height,
    hasTextLayer: false,
    blocks: [block],
  };
}
