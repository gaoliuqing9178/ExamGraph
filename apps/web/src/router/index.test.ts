import { createMemoryHistory } from 'vue-router';
import { describe, expect, it } from 'vitest';

import { createAppRouter, routes } from './index.js';

interface RouteCase {
  path: string;
  name: string;
  params: Record<string, string>;
}

const cases: RouteCase[] = [
  { path: '/', name: 'home', params: {} },
  { path: '/new', name: 'new-course', params: {} },
  { path: '/c/c_1/import/job_1', name: 'import', params: { id: 'c_1', jobId: 'job_1' } },
  { path: '/c/c_1/setup', name: 'setup', params: { id: 'c_1' } },
  { path: '/c/c_1/quiz', name: 'quiz', params: { id: 'c_1' } },
  { path: '/c/c_1/plan', name: 'plan', params: { id: 'c_1' } },
  { path: '/c/c_1/learn/n_1', name: 'learn', params: { id: 'c_1', nodeId: 'n_1' } },
  { path: '/c/c_1/graph', name: 'graph', params: { id: 'c_1' } },
  { path: '/c/c_1/list', name: 'list', params: { id: 'c_1' } },
  { path: '/c/c_1/settings', name: 'settings', params: { id: 'c_1' } },
  { path: '/eval', name: 'eval', params: {} },
];

describe('路由表', () => {
  it('§6.1 的 11 条路由全部注册', () => {
    expect(routes).toHaveLength(11);
    expect(routes.map((route) => route.name)).toEqual(cases.map((item) => item.name));
  });

  it.each(cases)('$path 定位到 $name 并解析参数', ({ path, name, params }) => {
    const router = createAppRouter(createMemoryHistory());
    const resolved = router.resolve(path);
    expect(resolved.name).toBe(name);
    for (const [key, value] of Object.entries(params)) {
      expect(resolved.params[key]).toBe(value);
    }
  });

  it('参数缺失时 learn 路由不匹配', () => {
    const router = createAppRouter(createMemoryHistory());
    const resolved = router.resolve('/c/c_1/learn');
    expect(resolved.name).not.toBe('learn');
  });
});
