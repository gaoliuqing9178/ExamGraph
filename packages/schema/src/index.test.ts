import { describe, expect, it } from 'vitest';

import { SCHEMA_PACKAGE } from './index.js';

describe('@examgraph/schema 占位导出', () => {
  it('导出包标识常量', () => {
    expect(SCHEMA_PACKAGE).toBe('@examgraph/schema');
  });
});
