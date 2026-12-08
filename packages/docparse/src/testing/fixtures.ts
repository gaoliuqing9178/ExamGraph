/**
 * 合成夹具的预设规格。真实课程样本（TRACK-01）到位前，单测与验收全靠这些。
 *
 * 覆盖矩阵（对应 examgraph.md §5.2 的解析难点）：
 * - minimal        基线：标题 + 正文 + 备注
 * - out-of-order   slide10 排在 slide2 前面（文件名字典序 ≠ 演示顺序）
 * - mixed-shapes   表格 / 图片 / 组合形状 / 普通文本框
 * - notes-heavy    每页备注（备注 100% 收录是 FR-02 的验收项）
 * - empty-slide    无形状页（边界：解析器不能崩）
 * - cjk-fonts      中文字形压力（给 LibreOffice 豆腐块检查用）
 */
import type { PptxSpec, SlideSpec } from './pptx-builder.js';
import { shapes } from './pptx-builder.js';

export const minimalSpec: PptxSpec = {
  title: '最小夹具',
  order: [1],
  slides: [
    {
      fileIndex: 1,
      shapes: [
        shapes.title(2, '计算机网络：子网划分'),
        shapes.body(3, ['CIDR 表示法', '前缀长度决定网络位数']),
      ],
      notes: '这一页要强调前缀长度与主机数的关系。',
    },
  ],
};

/**
 * 乱序夹具：presentation 的 sldIdLst 顺序是 [10, 2, 1]，
 * 但文件名是 slide1/slide2/slide10。按文件名字典序排会得到 1,10,2 —— 错误顺序。
 */
export const outOfOrderSpec: PptxSpec = {
  title: '乱序夹具',
  order: [10, 2, 1],
  slides: [
    { fileIndex: 1, shapes: [shapes.title(2, '第一章 概述')] },
    { fileIndex: 2, shapes: [shapes.title(2, '第二章 数据链路层')] },
    { fileIndex: 10, shapes: [shapes.title(2, '第十章 复习重点')] },
  ],
};

/** 演示顺序正确时的预期标题序列（用于断言"解析器读的是 sldIdLst 而不是文件名"） */
export const outOfOrderExpectedTitles = [
  '第十章 复习重点',
  '第二章 数据链路层',
  '第一章 概述',
] as const;

export const mixedShapesSpec: PptxSpec = {
  title: '混合形状夹具',
  order: [1, 2],
  slides: [
    {
      fileIndex: 1,
      shapes: [
        shapes.title(2, '协议分层与封装'),
        shapes.body(3, ['应用层 → 传输层 → 网络层 → 链路层']),
        shapes.table(4, [
          ['层次', '典型协议', '数据单元'],
          ['应用层', 'HTTP / DNS', '报文'],
          ['传输层', 'TCP / UDP', '报文段'],
          ['网络层', 'IP / ICMP', '分组'],
        ]),
      ],
      notes: '表格里的"数据单元"是常考点。',
    },
    {
      fileIndex: 2,
      shapes: [
        shapes.title(2, '三次握手时序'),
        shapes.group(5, [
          shapes.textBox(6, '客户端', 1200000, 2200000),
          shapes.textBox(7, '服务端', 7000000, 2200000),
        ]),
        shapes.image(8, 2000000, 3600000),
        shapes.textBox(9, 'SYN → SYN+ACK → ACK', 838200, 6100000),
      ],
    },
  ],
};

export const notesHeavySpec: PptxSpec = {
  title: '备注密集夹具',
  order: [1, 2, 3],
  slides: [
    {
      fileIndex: 1,
      shapes: [shapes.title(2, '滑动窗口'), shapes.body(3, ['发送窗口与接收窗口'])],
      notes: '注意窗口大小的单位是字节，不是报文段个数。',
    },
    {
      fileIndex: 2,
      shapes: [
        shapes.title(2, '拥塞控制'),
        shapes.body(3, ['慢启动', '拥塞避免', '快重传', '快恢复']),
      ],
      notes: '慢启动阈值 ssthresh 减半是快恢复的核心。',
    },
    {
      fileIndex: 3,
      shapes: [shapes.title(2, '超时重传'), shapes.body(3, ['RTO 的计算'])],
      notes: 'RTO = SRTT + 4 × RTTVAR。',
    },
  ],
};

/** 无形状页：解析器必须产出 blocks: [] 而不是抛错 */
export const emptySlideSpec: PptxSpec = {
  title: '空页夹具',
  order: [1],
  slides: [{ fileIndex: 1, shapes: [] }],
};

/**
 * 中文字形压力夹具：覆盖 CJK 统一表意文字、标点、全角符号、希腊字母、数学符号。
 * LibreOffice 若缺字体，这些字符在 PDF 里会变成豆腐块或问号。
 */
export const cjkFontsSpec: PptxSpec = {
  title: '中文字形压力夹具',
  order: [1],
  slides: [
    {
      fileIndex: 1,
      shapes: [
        shapes.title(2, '考图急救站 · 中文字形检查', 40),
        {
          ...shapes.body(3, []),
          // 6 段文字需要更高文本框；默认 body 高度会让行与标题区重叠
          y: 1500000,
          cy: 5000000,
          paragraphs: [
            '常用汉字：学习计划、知识点、先修关系、掌握度、置信度、证据链、覆盖率',
            '拉丁与术语：ExamGraph CIDR subnet mask prefix length',
            '标点全角：，。、；：？！“”（）《》【】——……',
            '希腊字母与数学：α β γ δ θ λ μ π σ ω，∑ ∏ ∫ √ ∞ ≈ ≠ ≤ ≥ ± × ÷',
            '上标下标与箭头：x² y₃ → ← ↔ ⇒ ⇔ ∀ ∃ ∈ ∉ ⊆ ∪ ∩',
            '繁体与日文汉字：學習 計劃 知識 ネットワーク 試験 対策',
          ],
          fontSizePt: 16,
        },
        shapes.table(
          4,
          [
            ['术语', '英文', '读法'],
            ['子网掩码', 'subnet mask', 'zǐ wǎng yǎn mǎ'],
            ['无分类域间路由', 'CIDR', 'sī dé ěr'],
          ],
          // 表格下移：默认 y=2000000 会与 6 段正文重叠（渲染已验证）
          838200,
          5200000,
        ),
      ],
      notes: '备注页也含中文：这一页用于验证字体回退链路。',
    },
  ],
};

export const ALL_SPECS: readonly { name: string; spec: PptxSpec }[] = [
  { name: 'minimal', spec: minimalSpec },
  { name: 'out-of-order', spec: outOfOrderSpec },
  { name: 'mixed-shapes', spec: mixedShapesSpec },
  { name: 'notes-heavy', spec: notesHeavySpec },
  { name: 'empty-slide', spec: emptySlideSpec },
  { name: 'cjk-fonts', spec: cjkFontsSpec },
];

export type { PptxSpec, SlideSpec };
