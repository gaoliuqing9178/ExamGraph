import { describe, expect, it } from 'vitest';

import type { DocPage, Lecture } from '@examgraph/schema';

import {
  SCRIPT_PAUSE_MS,
  buildNarrationScript,
  estimateTtsBudget,
  hasScriptMarkdown,
  latexToSpeech,
} from './script.js';

function sampleLecture(overrides: Partial<Lecture> = {}): Lecture {
  return {
    nodeId: 'n-cidr',
    contentHash: 'hash-1',
    tldr: 'CIDR 用**前缀长度**表示网络范围。',
    outline: [
      {
        id: 's1',
        title: '## 定义',
        body: '- 使用前缀 /24 表示掩码。\n- 网络地址与广播地址保留。',
        formula: '\\frac{w}{p}',
        speech: 'w 除以 p',
        evidence: [{ docId: 'd1', page: 1, blocks: ['b1'] }],
      },
      {
        id: 's2',
        title: '计算',
        body: '主机数按 `2^(32-prefix)` 计算，注意 a*b 与 x_1。',
        formula: '2^{32-p} - 2',
        evidence: [{ docId: 'd1', page: 2, blocks: ['b2'] }],
      },
      {
        id: 's3',
        title: '应用',
        body: '看看 [RFC 文档](https://example.com) 与 ![拓扑图](x.png)。',
        evidence: [{ docId: 'd1', page: 1, blocks: ['note-1'] }],
      },
    ],
    workedExample: {
      stem: '求 /26 的可用主机数',
      steps: [
        { text: '确定前缀长度', formula: '32 - 26 = 6' },
        { text: '计算 2 的幂', formula: '2^6' },
        { text: '减去首尾地址', formula: '64 - 2 = 62' },
      ],
      answer: '62',
      evidence: [{ docId: 'd1', page: 2, blocks: ['b3'] }],
    },
    pitfalls: ['> **不要把网络地址**分配给主机。', '* 不要忽略广播地址。'],
    memoryHook: '前缀越长，主机越少。',
    selfCheck: ['为什么减去 2？', '掩码如何表示？', 'CIDR 前缀是什么？'],
    sourceCoverage: 0.9,
    status: 'verified',
    ...overrides,
  };
}

function samplePages(): DocPage[] {
  return [
    {
      docId: 'd1',
      page: 1,
      kind: 'pptx',
      width: 1280,
      height: 720,
      hasTextLayer: true,
      blocks: [
        { id: 'b1', kind: 'text', order: 0, text: '讲义正文' },
        {
          id: 'note-1',
          kind: 'note',
          role: 'note',
          order: -1,
          text: '老师独有备注绝不能拼入口播稿',
        },
      ],
    },
    {
      docId: 'd1',
      page: 2,
      kind: 'pptx',
      width: 1280,
      height: 720,
      hasTextLayer: true,
      blocks: [
        {
          id: 'b3',
          kind: 'formula',
          order: 0,
          text: '2^6',
          latex: '2^6',
          speech: '二的六次方',
        },
      ],
    },
  ];
}

describe('MEDIA-02 口播稿生成', () => {
  it('按 引导语 → tldr → outline → workedExample.steps → pitfalls → memoryHook 排序且无序号词', () => {
    const script = buildNarrationScript(sampleLecture(), { title: 'CIDR 与子网划分' });
    expect(script.segments.map((segment) => segment.kind)).toEqual([
      'intro',
      'tldr',
      'outline',
      'outline',
      'outline',
      'workedExample',
      'workedExample',
      'workedExample',
      'pitfall',
      'pitfall',
      'memoryHook',
    ]);
    expect(script.segments[0]?.text).toContain('这一节我们讲 CIDR 与子网划分');
    expect(script.segments[1]?.text).toContain('先说结论');
    expect(script.text).not.toMatch(/第一点|第二点|第1点|首先|其次|最后/u);
    expect(script.ssml.match(/<break time="400ms"\/>/g)).toHaveLength(script.segments.length - 1);
    expect(SCRIPT_PAUSE_MS).toBe(400);
  });

  it('AC1 清除 Markdown 结构并保留正文与有意义的数学符号（20 份讲义）', () => {
    for (let index = 0; index < 20; index += 1) {
      const lecture = sampleLecture({
        contentHash: `hash-${index}`,
        tldr: `## 结论 ${index}\n**核心**：CIDR 与 \`/24\`。`,
        pitfalls: [`- **第 ${index} 个误区**`, `1. 看 [文档](https://x.test) 再判断`],
      });
      const script = buildNarrationScript(lecture, { title: `第${index}讲 CIDR` });
      expect(hasScriptMarkdown(script.text)).toBe(false);
      expect(script.text).not.toMatch(/^\s{0,3}(#{1,6}|>|[-+*]|\d+[.)])\s+/m);
      expect(script.text).not.toContain('**');
      expect(script.text).not.toContain('`');
      expect(script.text).not.toContain('](');
      expect(script.text).toContain('CIDR');
      expect(script.text).toContain('a*b');
      expect(script.text).toContain('x_1');
    }
  });

  it('AC2 优先取 LectureSection.speech 与 DocBlock.speech，其余 LaTeX 转口语且无命令残留', () => {
    const script = buildNarrationScript(sampleLecture(), { pages: samplePages() });
    expect(script.text).toContain('w 除以 p');
    expect(script.text).toContain('二的六次方');
    expect(script.text).not.toContain('\\');
    expect(latexToSpeech('\\frac{a+b}{c}')).toBe('a 加 b 除以 c');
    expect(latexToSpeech('x^{2}')).toBe('x 的平方');
    expect(latexToSpeech('\\sqrt{x} \\leq 1')).toBe('根号 x 小于等于 1');
    expect(latexToSpeech('A \\times B \\neq C')).toBe('A 乘以 B 不等于 C');
    expect(latexToSpeech('192.168.0.0/12')).toContain('斜杠');
    const converted = buildNarrationScript(
      sampleLecture({
        workedExample: {
          ...sampleLecture().workedExample!,
          steps: [
            { text: '步骤', formula: '\\frac{1}{2}' },
            { text: '步骤', formula: 'x^2 + y^2 \\le r^2' },
            { text: '步骤', formula: '\\alpha \\to \\beta' },
          ],
        },
      }),
    );
    expect(converted.text).not.toContain('\\');
    expect(converted.text).toContain('1 除以 2');
    expect(converted.text).toContain('x 的平方 加 y 的平方 小于等于 r 的平方');
    expect(converted.text).toContain('阿尔法 得到 贝塔');
  });

  it('AC2 例题公式 ASCII 运算符、标识符连字符、CIDR/端口斜杠与转义下划线回归', () => {
    expect(latexToSpeech('Wi-Fi 6 != Ethernet')).toBe('Wi-Fi 6 不等于 Ethernet');
    expect(latexToSpeech('Path R1->R3->R4 cost = 10 + 10 = 20')).toBe(
      'Path R1 得到 R3 得到 R4 cost 等于 10 加 10 等于 20',
    );
    expect(latexToSpeech('/25')).toBe('斜杠 25');
    expect(latexToSpeech('RA <- Router')).toBe('RA 来自 Router');
    expect(latexToSpeech('access-list 1 permit 172.16.0.0 0.0.255.255')).toBe(
      'access-list 1 permit 172.16.0.0 0.0.255.255',
    );
    expect(latexToSpeech('Tx -> R1 -> R2 -> {Rx1, Rx2} (PATH)')).toBe(
      'Tx 得到 R1 得到 R2 得到 Rx1, Rx2 (PATH)',
    );
    expect(latexToSpeech('TCP/443 \\rightarrow HTTPS')).toBe('TCP 斜杠 443 得到 HTTPS');
    expect(latexToSpeech('\\text{min\\_bandwidth} = 1,000,000 \\text{ kbps}')).toBe(
      'min bandwidth 等于 1,000,000 kbps',
    );
    expect(latexToSpeech('32 - 26 = 6')).toBe('32 减 26 等于 6');
    expect(latexToSpeech('192.168.0.0/12')).toBe('192.168.0.0 斜杠 12');
    expect(latexToSpeech('1/2')).toBe('1 除以 2');
    expect(latexToSpeech('01-00-5E-7F-00-01')).toBe('01-00-5E-7F-00-01');
  });

  it('AC2 标识符下划线、截断 MAC 前缀与范围/十六进制回归（真实金标公式）', () => {
    expect(latexToSpeech('Frame: dst_MAC=X, IP_dst=B, TTL=64')).toBe(
      'Frame: dst MAC 等于 X, IP dst 等于 B, TTL 等于 64',
    );
    expect(latexToSpeech('Merge at R2: RESV_1 + RESV_2 -> RESV_merged')).toBe(
      'Merge at R2: RESV 下标 1 加 RESV 下标 2 得到 RESV merged',
    );
    expect(latexToSpeech('R2 -> R1 -> Tx (RESV_merged)')).toBe(
      'R2 得到 R1 得到 Tx (RESV merged)',
    );
    expect(latexToSpeech('Prefix = 01-00-5E-0...')).toBe('Prefix 等于 01-00-5E-0...');
    expect(latexToSpeech('Data Field Range: 46 - 1500 bytes')).toBe(
      'Data Field Range: 46 到 1500 bytes',
    );
    expect(latexToSpeech('172.16.20.1 - 172.16.20.126')).toBe(
      '172.16.20.1 到 172.16.20.126',
    );
    expect(latexToSpeech('\\text{EtherType} = 0\\text{x}0800')).toBe(
      'EtherType 等于 0x0800',
    );
    expect(latexToSpeech('Reference BW = 10^8, Interface BW = 10^{10}')).toBe(
      'Reference BW 等于 10 的 8 次方, Interface BW 等于 10 的 10 次方',
    );
  });

  it('AC3 口播稿字符数与 TTS 预算估算误差 < 10%', () => {
    for (let index = 0; index < 10; index += 1) {
      const lecture = sampleLecture({ contentHash: `budget-${index}` });
      const script = buildNarrationScript(lecture, { title: `第${index}讲` });
      const budget = estimateTtsBudget(script);
      const directCount = [...script.segments.map((segment) => segment.text).join('')].length;
      expect(script.charCount).toBe(directCount);
      expect(budget.chars).toBe(directCount);
      expect(Math.abs(budget.chars - script.charCount) / script.charCount).toBeLessThan(0.1);
    }
  });

  it('AC4 同一 Lecture 两次生成完全一致', () => {
    const lecture = sampleLecture();
    const first = buildNarrationScript(lecture, { pages: samplePages() });
    const second = buildNarrationScript(lecture, { pages: samplePages() });
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it('AC5 朗读正文不拼入原页备注，引用备注为证据的讲义段仍可朗读', () => {
    const lecture = sampleLecture();
    const script = buildNarrationScript(lecture, { pages: samplePages() });
    expect(script.text).not.toContain('老师独有备注绝不能拼入口播稿');
    expect(script.text).toContain('看看 RFC 文档 与 拓扑图');
    const noteOnly = sampleLecture({
      outline: sampleLecture().outline.map((section) => ({
        ...section,
        evidence: [{ docId: 'd1', page: 1, blocks: ['note-1'] }],
      })),
    });
    const noteScript = buildNarrationScript(noteOnly, { pages: samplePages() });
    expect(noteScript.text).toContain('使用前缀 /24 表示掩码');
    expect(noteScript.text).not.toContain('老师独有备注');
    expect(noteScript.segments.filter((segment) => segment.kind === 'outline')).toHaveLength(3);
  });

  it('降级讲义无 workedExample / memoryHook 时仍可生成稳定稿件', () => {
    const base = sampleLecture();
    const degraded: Lecture = {
      ...base,
      workedExample: undefined,
      memoryHook: undefined,
      status: 'degraded',
    };
    const script = buildNarrationScript(degraded);
    expect(script.text).not.toContain('\\');
    expect(script.segments.some((segment) => segment.kind === 'workedExample')).toBe(false);
    expect(script.segments.some((segment) => segment.kind === 'memoryHook')).toBe(false);
  });
});
