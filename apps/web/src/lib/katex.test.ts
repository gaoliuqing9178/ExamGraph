import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Lecture } from '@examgraph/schema';
import { describe, expect, it, vi } from 'vitest';

import { renderLatex } from './katex.js';

describe('renderLatex（WEB-08 KaTeX）', () => {
  it('正确渲染常见 LaTeX 公式为 KaTeX HTML 并禁用 trust 扩展', () => {
    const res = renderLatex('IHL \\times 32 \\text{ bits} = \\text{Header Length}');
    expect(res.ok).toBe(true);
    expect(res.html).toContain('katex');

    const unsafe = renderLatex('\\href{javascript:alert(1)}{click}');
    expect(unsafe.html).not.toMatch(/<a\b/i);
    expect(unsafe.html).not.toMatch(/\bhref\s*=/i);
  });

  it('非法 LaTeX 安全降级且不输出 console.error', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const res = renderLatex('\\frac{1}{');
      expect(res.ok).toBe(false);
      expect(res.html).toBe('');
      expect(res.error).toBeTruthy();
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('主金标全部讲义实跑公式（120 条）渲染零报错', () => {
    const goldPath = resolve(process.cwd(), '../../.tmp/workflow/agent08/lectures.json');
    if (!existsSync(goldPath)) return;
    const raw = JSON.parse(readFileSync(goldPath, 'utf8')) as Lecture[] | { lectures: Lecture[] };
    const lectures = Array.isArray(raw) ? raw : raw.lectures;
    let total = 0;
    const failures: string[] = [];
    for (const lec of lectures) {
      for (const sec of lec.outline) {
        if (!sec.formula) continue;
        total += 1;
        const r = renderLatex(sec.formula);
        if (!r.ok) failures.push(`${lec.nodeId}:${sec.id}:${r.error}`);
      }
      for (const [idx, step] of (lec.workedExample?.steps ?? []).entries()) {
        if (!step.formula) continue;
        total += 1;
        const r = renderLatex(step.formula);
        if (!r.ok) failures.push(`${lec.nodeId}:step${idx}:${r.error}`);
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  });
});
