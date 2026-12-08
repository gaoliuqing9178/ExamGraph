import { describe, expect, it } from 'vitest';

import { EVAL_PACKAGE } from './index.js';

describe('@examgraph/eval 占位导出', () => {
  it('导出包标识常量', () => {
    expect(EVAL_PACKAGE).toBe('@examgraph/eval');
  });
});
