import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { buildContext, overview, specSections } from './workflow-context.js';
import { parseFeatureIds, readFeatureManifest, selectFeatures } from './workflow-manifest.js';

const { features } = readFeatureManifest();

describe('workflow context', () => {
  it('只输出选中 feature 的执行上下文和固定门禁', () => {
    const context = buildContext(['ENGINE-06']);
    expect(context).toContain('## ENGINE-06');
    expect(context).toContain('pnpm verify');
    expect(context).not.toContain('## PARSE-01');
  });

  it('只列 todo 且所有前置已完成的候选；另列进行、阻塞和送验项，按数字排日', () => {
    const sample = (id: string, status: string, day: string, dependsOn: string[] = []) => ({
      ...features[0]!,
      id,
      status,
      day,
      dependsOn,
    });
    const text = overview([
      sample('A-01', 'done', 'T1'),
      sample('A-02', 'review', 'T1'),
      sample('A-03', 'todo', 'T10', ['A-01']),
      sample('A-04', 'todo', 'T2'),
      sample('A-05', 'todo', 'T2', ['A-02']),
      sample('A-06', 'blocked', 'T3'),
      sample('A-07', 'in_progress', 'T2'),
    ]);
    expect(text).toContain('done=1/7');
    expect(text).toMatch(/A-04[\s\S]+A-03/);
    expect(text).not.toContain('A-05');
    for (const id of ['A-02', 'A-06', 'A-07']) expect(text).toContain(id);
  });

  it('保留每项工时、风险、例外、任务及逐条验收原文，依赖附状态', () => {
    const ids = ['PARSE-01', 'PARSE-05', 'WEB-05', 'ENGINE-11'];
    const text = buildContext(ids);
    for (const f of selectFeatures(ids)) {
      expect(text).toContain(`${f.hours}h`);
      for (const value of [
        f.statusNote,
        f.risks,
        f.fallback,
        ...f.tasks,
        ...f.artifacts,
        ...f.acceptance.flatMap((a) => [a.criterion, a.check, a.evidence]),
      ]) {
        if (value) expect(text).toContain(value);
      }
    }
    expect(text).toContain(`TRACK-02:${selectFeatures(['TRACK-02'])[0]!.status}`);
  });

  it('相似章节精确定位；共享章节只读一次，保留子标题，引用失效时显式报错', () => {
    const md = '### 5.1 甲\r\n#### 细则\r\n内容\r\n### 5.10 乙\r\n正文\r\n## 6. 下一章';
    expect(specSections(md, ['§5.1', '§5.1'], true)).toBe('### 5.1 甲\n#### 细则\n内容');
    expect(specSections(md, ['§5.10'], false)).toContain('examgraph.md:4-5');
    expect(() => specSections(md, ['§5.2'], false)).toThrow('§5.2');
  });

  it('真实清单中每个 specRef 都能定位到唯一章节，候选与详情远小于原清单', () => {
    const refs = new Set(features.flatMap((f) => f.specRefs));
    const spec = readFileSync('examgraph.md', 'utf8');
    const text = specSections(spec, [...refs], false);
    expect(text.match(/examgraph\.md:/g)).toHaveLength(refs.size);
    expect(overview(features).length + buildContext(['AGENT-01', 'AGENT-02']).length).toBeLessThan(
      readFileSync('feature_list.json', 'utf8').length / 5,
    );
  });

  it('识别手册中的缩写、整组和具体 ID，不把选中 ID 当作已批准', () => {
    const handoff = [
      '### 仍需负责人裁决',
      '| D4 · API-01/03 |',
      '| D5 · API-03 |',
      '| D7 · AGENT-01/07 |',
      '| D11 · GATE、OPS |',
      '## 十二、归档',
      '| D99 · AGENT-02 |',
    ].join('\n');
    const detail = (id: string) => buildContext([id], false, handoff);
    expect(detail('API-03')).toMatch(/D4:L2 D5:L3/);
    expect(detail('GATE-01')).toContain('D11:L5');
    expect(detail('AGENT-01')).toContain('D7:L4');
    expect(detail('AGENT-02')).not.toMatch(/D(7|99):L/);
    expect(overview(features)).toContain('非批准');
  });

  it('只用待裁决表生成提醒，已裁决的 D1 不回流；历史按 ID 标行号', () => {
    const text = buildContext(['PARSE-04']);
    expect(text).not.toMatch(/待核：.*D1:L/);
    expect(text).toMatch(/PARSE-04:L\d+/);
  });

  it('兼容 PowerShell 合并参数，大小写和重复项；未知 ID 直接报错', () => {
    expect(parseFeatureIds('agent-01 AGENT-02,agent-01')).toEqual(['AGENT-01', 'AGENT-02']);
    expect(() => buildContext(['AGENT-01', 'NO-99'])).toThrow('NO-99');
    expect(() => parseFeatureIds('')).toThrow();
  });

  it('CLI 无参仅返回概览；错误参数不生成内容', () => {
    const cli = (...args: string[]) =>
      spawnSync(
        process.execPath,
        ['node_modules/tsx/dist/cli.mjs', 'scripts/workflow-context.ts', ...args],
        { encoding: 'utf8' },
      );
    const result = cli();
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toEqual(overview(features).trim());
    expect(result.stdout).not.toContain('evidence:');
    expect(cli('--spec').status).not.toBe(0);
    expect(cli('--features', 'AGENT-01', '--typo').status).not.toBe(0);
  });
});
