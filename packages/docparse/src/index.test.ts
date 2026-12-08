import { describe, expect, it } from 'vitest';

import { DOCPARSE_PACKAGE } from './index.js';

describe('@examgraph/docparse 占位导出', () => {
  it('导出包标识常量', () => {
    expect(DOCPARSE_PACKAGE).toBe('@examgraph/docparse');
  });
});
