import { describe, expect, it } from 'vitest';

import { ENGINE_PACKAGE } from './index.js';

describe('@examgraph/engine 占位导出', () => {
  it('导出包标识常量', () => {
    expect(ENGINE_PACKAGE).toBe('@examgraph/engine');
  });
});
