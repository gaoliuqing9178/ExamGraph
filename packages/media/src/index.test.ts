import { describe, expect, it } from 'vitest';

import { MEDIA_PACKAGE } from './index.js';

describe('@examgraph/media 占位导出', () => {
  it('导出包标识常量', () => {
    expect(MEDIA_PACKAGE).toBe('@examgraph/media');
  });
});
