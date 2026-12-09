import { describe, expect, it } from 'vitest';

import { parseImage } from '../image/parse.js';

describe('parseImage', () => {
  it('creates a stable one-block page whose full-page bbox is normalized', () => {
    const first = parseImage({ docId: 'figure', width: 1200, height: 800 });
    const second = parseImage({ docId: 'figure', width: 1200, height: 800 });

    expect(first).toEqual(second);
    expect(first).toEqual({
      docId: 'figure',
      page: 1,
      kind: 'image',
      width: 1200,
      height: 800,
      hasTextLayer: false,
      blocks: [
        {
          id: 'image-1',
          kind: 'image',
          text: '',
          bbox: { x0: 0, y0: 0, x1: 1, y1: 1 },
          order: 0,
        },
      ],
    });
  });

  it('accepts an explicit image id and rejects invalid dimensions', () => {
    expect(parseImage({ docId: 'figure', imageId: 'chart-a', width: 10, height: 20 }).blocks[0]?.id).toBe(
      'chart-a',
    );
    expect(() => parseImage({ width: 0, height: 20 })).toThrow(RangeError);
    expect(() => parseImage({ width: 10, height: Number.NaN })).toThrow(RangeError);
  });
});
