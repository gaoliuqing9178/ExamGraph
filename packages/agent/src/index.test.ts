import { describe, expect, it } from 'vitest';

import { AGENT_PACKAGE } from './index.js';

describe('@examgraph/agent 占位导出', () => {
  it('导出包标识常量', () => {
    expect(AGENT_PACKAGE).toBe('@examgraph/agent');
  });
});
