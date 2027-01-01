/**
 * WEB-01/WEB-02/WEB-03/WEB-04/WEB-05 e2e 证据用 mock 服务：
 * - GET /health 返回 200，供 App 启动探活；
 * - GET /api/v1/jobs/:jobId/events：job_1 保持 WEB-01 的 1.5s 断线重连行为；
 *   其余 job 重放 job_web03 脚本事件（stage/node_added/checkpoint/asset/done）；
 * - 课程列表/创建/文档上传/ingest/图/题/判分/state 读写用于各页浏览器级验证；
 * - GET /__state 暴露内存记录（courses/documents/states）供 e2e 断言，POST /__reset 清空。
 */
import { createServer } from 'node:http';

function makeMockPdf(pageCount = 4) {
  const pageIds = [];
  for (let i = 0; i < pageCount; i += 1) pageIds.push(3 + i);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`,
    ...pageIds.map(() => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 360] >>'),
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

const MOCK_PDF_BYTES = makeMockPdf(4);

/** 构造合法 MPEG-2 Layer III 24kHz 64kbps 静音帧（每帧 192B = 24ms），供 Chromium 实测播放/寻址/倍速。 */
function makeMockMp3(frameCount = 1250) {
  const frameSize = 192;
  const buf = Buffer.alloc(frameCount * frameSize, 0);
  for (let i = 0; i < frameCount; i += 1) {
    const off = i * frameSize;
    buf[off] = 0xff;
    buf[off + 1] = 0xf3;
    buf[off + 2] = 0x84;
    buf[off + 3] = 0xc0;
  }
  return buf;
}

const MOCK_MP3_30S = makeMockMp3(1250);
const MOCK_MP3_CHUNK = makeMockMp3(250);

const MOCK_LISTEN_SEGMENTS = [
  { sentenceId: 'tldr-0', startMs: 0, endMs: 5600, text: '一句话结论：路由表按最长前缀匹配选择下一跳。' },
  { sentenceId: 's1-0', startMs: 6000, endMs: 11800, text: '当多条表项同时命中目的地址时，优先选前缀最长的条目。' },
  { sentenceId: 's1-1', startMs: 12200, endMs: 17800, text: '例如斜线二十六比斜线二十四更具体，所以优先级更高。' },
  { sentenceId: 's2-0', startMs: 18200, endMs: 23800, text: '默认路由斜线零匹配所有地址，仅在无更长匹配时生效。' },
  { sentenceId: 's3-0', startMs: 24200, endMs: 29800, text: '常见误区是按表项顺序匹配，真实路由器只比较前缀长度。' },
];

const SSE_CLOSE_AFTER_MS = 1500;

let courseSeq = 0;
let docSeq = 0;
let jobSeq = 0;
/** @type {Array<{id:string,name:string,status:string,createdAt:string}>} */
let courses = [];
/** @type {Array<{id:string,courseId:string,kind:string}>} */
let documents = [];
/** @type {Map<string, Record<string, unknown>>} */
let states = new Map();
/** @type {Map<string, { misunderstood: Set<string>; selfcheckFailed: Set<string> }>} */
let feedbackByCourse = new Map();
/** @type {Map<string, { requestedAt: string; purgeAfter: string; purgedAt: string }>} */
let deletedCourses = new Map();
/** @type {Map<string, { pollCount: number; jobId: string }>} */
let generatedAudio = new Map();

function resetState() {
  courseSeq = 0;
  docSeq = 0;
  jobSeq = 0;
  courses = [];
  documents = [];
  states = new Map();
  feedbackByCourse = new Map();
  deletedCourses = new Map();
  generatedAudio = new Map();
}

function getCourseFeedback(courseId) {
  let fb = feedbackByCourse.get(courseId);
  if (fb === undefined) {
    fb = { misunderstood: new Set(), selfcheckFailed: new Set() };
    feedbackByCourse.set(courseId, fb);
  }
  return fb;
}

function defaultState(courseId) {
  return {
    schemaVersion: 2,
    courseId,
    target: 80,
    dailyBudget: [],
    nodeStates: {},
    done: [],
    edits: { edges: {}, addedEdges: [], nodes: {}, forcedInclude: [], diagramOverride: {} },
    params: {},
    progress: {},
  };
}

function mergeState(prev, patch) {
  const merged = { ...prev };
  if (patch.target !== undefined) merged.target = patch.target;
  if (patch.dailyBudget !== undefined) merged.dailyBudget = patch.dailyBudget;
  if (patch.examDate === null) delete merged.examDate;
  else if (patch.examDate !== undefined) merged.examDate = patch.examDate;
  if (patch.scopeText === null) delete merged.scopeText;
  else if (patch.scopeText !== undefined) merged.scopeText = patch.scopeText;
  if (patch.nodeStates !== undefined) {
    merged.nodeStates = { ...prev.nodeStates, ...patch.nodeStates };
  }
  if (patch.done !== undefined) merged.done = [...new Set([...prev.done, ...patch.done])];
  if (patch.params !== undefined) merged.params = { ...prev.params, ...patch.params };
  if (patch.progress !== undefined) merged.progress = { ...prev.progress, ...patch.progress };
  if (patch.edits !== undefined) {
    const edits = prev.edits ?? {};
    merged.edits = {
      edges: { ...(edits.edges ?? {}), ...(patch.edits.edges ?? {}) },
      addedEdges: [...(edits.addedEdges ?? []), ...(patch.edits.addedEdges ?? [])],
      nodes: { ...(edits.nodes ?? {}), ...(patch.edits.nodes ?? {}) },
      forcedInclude: [
        ...new Set([...(edits.forcedInclude ?? []), ...(patch.edits.forcedInclude ?? [])]),
      ],
      diagramOverride: { ...(edits.diagramOverride ?? {}), ...(patch.edits.diagramOverride ?? {}) },
    };
  }
  return merged;
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function readJson(buffer) {
  try {
    return JSON.parse(buffer.toString('utf8') || '{}');
  } catch {
    return {};
  }
}

function sendJson(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, { 'content-type': 'application/json', ...extraHeaders });
  response.end(JSON.stringify(payload));
}

function sendError(response, status, code, message, details) {
  const error = { code, message, retryable: false };
  if (details !== undefined) error.details = details;
  sendJson(response, status, { error });
}

function applyMockEdits(graphEdges, edits) {
  const edgeEdits = edits?.edges ?? {};
  const added = Array.isArray(edits?.addedEdges) ? edits.addedEdges : [];
  const out = [];
  for (const edge of graphEdges) {
    const action = edgeEdits[edge.id];
    if (action?.action === 'delete') continue;
    if (action?.action === 'reverse') {
      out.push({ ...edge, source: edge.target, target: edge.source });
      continue;
    }
    if (action?.action === 'setType') {
      out.push({ ...edge, type: action.type });
      continue;
    }
    out.push({ ...edge });
  }
  for (const extra of added) {
    const idx = out.findIndex((item) => item.id === extra.id);
    if (idx === -1) out.push({ ...extra });
    else out[idx] = { ...extra };
  }
  return out;
}

function detectMockCycle(edges, softMode) {
  const active = edges.filter((edge) => edge.type === 'hard' || (softMode === 'promote' && edge.type === 'soft'));
  const adj = new Map();
  for (const edge of active) {
    const list = adj.get(edge.source) ?? [];
    list.push(edge.target);
    adj.set(edge.source, list);
  }
  const color = new Map();
  const stack = [];
  const dfs = (node) => {
    color.set(node, 1);
    stack.push(node);
    for (const next of adj.get(node) ?? []) {
      const state = color.get(next) ?? 0;
      if (state === 1) {
        const start = stack.indexOf(next);
        return [...stack.slice(start), next];
      }
      if (state === 0) {
        const found = dfs(next);
        if (found !== null) return found;
      }
    }
    stack.pop();
    color.set(node, 2);
    return null;
  };
  for (const node of adj.keys()) {
    if ((color.get(node) ?? 0) === 0) {
      const found = dfs(node);
      if (found !== null) return found;
    }
  }
  return null;
}

function mockGraph(courseId) {
  const node = (id, chapterId, title, weightValue = 25) => ({
    id,
    chapterId,
    title,
    summary: '',
    nodeType: 'concept',
    difficulty: 1,
    pageSpan: { docId: 'd_1', from: 1, to: 1 },
    minutes: 15,
    weight: {
      value: weightValue,
      confidence: 0.8,
      shares: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
    },
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    terms: [],
  });
  const edge = (id, source, target, type) => ({
    id,
    source,
    target,
    type,
    confidence: 0.9,
    why: '',
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    origin: 'golden',
  });
  if (courseId === 'c_web15') {
    return {
      schemaVersion: 2,
      courseId,
      name: 'e2e WEB-15 证据抽屉课程',
      license: 'test',
      docs: [
        { docId: 'd_1', name: 'normal.pptx', kind: 'pptx', pages: 4, sha256: 'a1', layoutMismatch: false },
        { docId: 'd_mismatch', name: 'mismatch.pptx', kind: 'pptx', pages: 4, sha256: 'a2', layoutMismatch: true },
        { docId: 'd_scanned', name: 'scanned.pdf', kind: 'pdf', pages: 4, sha256: 'a3', layoutMismatch: false },
        { docId: 'd_nopdf', name: 'nopdf.pptx', kind: 'pptx', pages: 4, sha256: 'a4', layoutMismatch: false },
      ],
      chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
      nodes: [
        { ...node('n_bbox', 'ch1', '正常框选', 25), evidence: [{ docId: 'd_1', page: 1, blocks: ['b1', 'b3', 'n_note'] }] },
        { ...node('n_mismatch', 'ch1', '比例失配', 25), evidence: [{ docId: 'd_mismatch', page: 1, blocks: ['b1'] }] },
        { ...node('n_scanned', 'ch1', '扫描无文本层', 25), evidence: [{ docId: 'd_scanned', page: 1, blocks: ['b1'] }] },
        { ...node('n_nopdf', 'ch1', '无渲染件', 25), evidence: [{ docId: 'd_nopdf', page: 1, blocks: ['b1'] }] },
      ],
      edges: [],
      exams: [
        {
          id: 'ex_w15',
          examId: 'mock-2026',
          year: 2025,
          questionNo: 'Q2',
          qtype: 'short_answer',
          totalScore: 8,
          text: '解释最长前缀匹配',
          allocations: [{ nodeId: 'n_bbox', share: 0.75, confidence: 0.9 }],
        },
      ],
      scope: [],
      homework: [],
      signalSummary: { examCount: 1, hasScope: false, hasHomework: false, overallConfidence: 'high' },
    };
  }
  if (courseId === 'c_learn') {
    return {
      schemaVersion: 2,
      courseId,
      name: 'e2e 学习页课程',
      license: 'test',
      docs: [{ docId: 'd_1', name: 'slides.pptx', kind: 'pptx', pages: 4, sha256: 'abc', layoutMismatch: false }],
      chapters: [{ id: 'ch1', title: '第一章 路由基础', order: 0 }],
      nodes: [
        { ...node('n_read', 'ch1', 'CIDR 阅读节点', 25), terms: [{ term: 'CIDR', def: '无类别域间路由' }] },
        { ...node('n_listen', 'ch1', '路由表听讲节点', 25), terms: [{ term: 'LPM', def: '最长前缀匹配' }] },
        { ...node('n_vis', 'ch1', '转发流程图表节点', 25), terms: [{ term: 'FIB', def: '转发信息库' }] },
        { ...node('n_prac', 'ch1', '子网计算练习节点', 25), terms: [{ term: 'VLSM', def: '可变长子网掩码' }] },
      ],
      edges: [edge('e_rl', 'n_read', 'n_listen', 'hard')],
      exams: [
        {
          id: 'ex_1',
          examId: 'mock-2026',
          year: 2026,
          questionNo: 'Q1',
          qtype: 'calculation',
          totalScore: 10,
          text: '计算可用主机数',
          allocations: [{ nodeId: 'n_read', share: 1, confidence: 0.9 }],
        },
      ],
      scope: [],
      homework: [],
      signalSummary: { examCount: 1, hasScope: false, hasHomework: false, overallConfidence: 'high' },
    };
  }
  if (courseId === 'c_graph') {
    return {
      schemaVersion: 2,
      courseId,
      name: 'e2e 画布课程',
      license: 'test',
      docs: [],
      chapters: [
        { id: 'ch1', title: '第一章 基础', order: 0 },
        { id: 'ch2', title: '第二章 进阶', order: 1 },
      ],
      nodes: [
        node('a', 'ch1', '节点 A', 40),
        node('b', 'ch1', '节点 B', 60),
        node('c', 'ch2', '节点 C', 50),
        node('d', 'ch2', '节点 D', 50),
        node('e', 'ch2', '节点 E', 50),
        node('f', 'ch2', '节点 F', 50),
      ],
      edges: [
        edge('e1', 'b', 'a', 'hard'),
        edge('e2', 'a', 'c', 'hard'),
        edge('e3', 'b', 'c', 'soft'),
        edge('e4', 'a', 'd', 'related'),
        edge('e5', 'c', 'e', 'hard'),
        edge('e6', 'e', 'f', 'hard'),
      ],
      exams: [],
      scope: [],
      homework: [],
      signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
    };
  }
  if (courseId === 'c_big') {
    const chapters = [1, 2, 3, 4].map((index) => ({
      id: `ch${index}`,
      title: `第 ${index} 章`,
      order: index - 1,
    }));
    const nodes = [];
    for (let index = 1; index <= 80; index += 1) {
      const chapter = Math.min(4, Math.floor((index - 1) / 20) + 1);
      nodes.push(node(`b${index}`, `ch${chapter}`, `知识点 ${index}`, 1.25));
    }
    const edges = [];
    for (let index = 1; index < 80; index += 1) {
      edges.push(edge(`e${index}`, `b${index}`, `b${index + 1}`, index % 2 === 0 ? 'hard' : 'soft'));
    }
    edges.push(edge('e-related', 'b1', 'b80', 'related'));
    return {
      schemaVersion: 2,
      courseId,
      name: 'e2e 80 节点课程',
      license: 'test',
      docs: [],
      chapters,
      nodes,
      edges,
      exams: [],
      scope: [],
      homework: [],
      signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
    };
  }
  return {
    schemaVersion: 2,
    courseId,
    name: 'e2e 课程',
    license: 'test',
    docs: [],
    chapters: [
      { id: 'ch1', title: '第一章 基础', order: 0 },
      { id: 'ch2', title: '第二章 进阶', order: 1 },
      { id: 'ch3', title: '第三章 综合', order: 2 },
    ],
    nodes: [
      node('n1', 'ch1', 'CIDR 与子网划分'),
      node('n2', 'ch2', '路由表'),
      node('n3', 'ch3', '拥塞控制'),
      node('n_extra', 'ch3', '节点四（未被微测）'),
    ],
    edges: [edge('e1', 'n2', 'n3', 'hard')],
    exams: [],
    scope: [],
    homework: [],
    signalSummary: { examCount: 0, hasScope: false, hasHomework: false, overallConfidence: 'low' },
  };
}

const MOCK_PLAN_NODES = [
  {
    id: 'n1',
    kind: 'core',
    minutes: 15,
    modes: ['listen', 'read'],
    confusion: 0.4,
    diagram: 'none',
    lectureStatus: 'pending',
    audioStatus: 'pending',
    stability: 'robust',
    floor: false,
    gain: 4.2,
  },
  {
    id: 'n2',
    kind: 'core',
    minutes: 20,
    modes: ['practice', 'visual', 'read'],
    confusion: 0.5,
    diagram: 'optional',
    lectureStatus: 'pending',
    audioStatus: 'none',
    stability: 'borderline',
    floor: false,
    gain: 5,
  },
  {
    id: 'n3',
    kind: 'core',
    minutes: 25,
    modes: ['visual', 'practice', 'read'],
    confusion: 0.7,
    diagram: 'required',
    lectureStatus: 'degraded',
    audioStatus: 'none',
    stability: 'robust',
    floor: false,
    gain: 6,
  },
  {
    id: 'n_extra',
    kind: 'core',
    minutes: 15,
    modes: ['read', 'practice'],
    confusion: 0.3,
    diagram: 'none',
    lectureStatus: 'ready',
    audioStatus: 'ready',
    floor: true,
    gain: 2.5,
  },
];

function mockLearnLecture(nodeId) {
  const longPara = (label) =>
    `${label}：围绕 CIDR 前缀长度、网络号与广播地址的计算过程展开说明，并结合最长前缀匹配说明数据包如何从多个重叠表项中选定唯一出接口。`.repeat(3);
  const degraded = nodeId === 'n_vis';
  return {
    nodeId,
    contentHash: `hash_${nodeId}`,
    tldr: `${nodeId} 一句话核心结论。`,
    outline: [
      {
        id: 's1',
        title: '核心定义',
        body: longPara('核心定义'),
        formula: '2^{32-p} - 2',
        speech: '二的 32 减 p 次方减二',
        evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
      },
      { id: 's2', title: '分步推导', body: longPara('分步推导'), evidence: [{ docId: 'd_1', page: 1, blocks: ['b2'] }] },
      { id: 's3', title: '边界条件', body: longPara('边界条件'), evidence: [{ docId: 'd_1', page: 2, blocks: ['b3'] }] },
      { id: 's4', title: '实战对比', body: longPara('实战对比'), evidence: [{ docId: 'd_1', page: 2, blocks: ['b3'] }] },
    ],
    workedExample: {
      stem: '给定 192.168.10.0/26，求可用主机数。',
      steps: [
        { text: '主机位为 32 - 26 = 6 位。', formula: '32 - 26 = 6' },
        { text: '总地址数为 2^6 = 64 个。', formula: '2^6 = 64' },
        { text: '减去网络地址和广播地址得 62 个可用主机。', formula: '64 - 2 = 62' },
      ],
      answer: '62',
      evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    },
    pitfalls: ['混淆子网掩码与主机位数', '忽略 /31 和 /32 边界'],
    memoryHook: '前缀越长，子网越小。',
    selfCheck: ['前缀长度表示什么？', '为什么减 2？', 'LPM 如何处理重叠前缀？'],
    sourceCoverage: degraded ? 0.42 : 0.92,
    status: degraded ? 'degraded' : 'verified',
  };
}

function mockLearnQuiz(nodeId) {
  return [
    {
      id: 'li1',
      courseId: 'c_learn',
      chapterId: 'ch1',
      nodeId,
      qtype: 'single_choice',
      stem: 'CIDR 前缀 /24 的主机位有多少位？',
      options: [
        { key: 'A', text: '6 位' },
        { key: 'B', text: '8 位' },
        { key: 'C', text: '16 位' },
        { key: 'D', text: '24 位' },
      ],
      evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
      trustTier: 'human_verified',
      usage: 'inline',
    },
    {
      id: 'li2',
      courseId: 'c_learn',
      chapterId: 'ch1',
      nodeId,
      qtype: 'true_false',
      stem: '最长前缀匹配总是优先匹配前缀更长的路由表项。',
      evidence: [{ docId: 'd_1', page: 1, blocks: ['b2'] }],
      trustTier: 'template_generated',
      usage: 'inline',
    },
    {
      id: 'li3',
      courseId: 'c_learn',
      chapterId: 'ch1',
      nodeId,
      qtype: 'numeric_fill',
      stem: '192.168.10.0/26 有多少个可用主机地址？',
      evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
      trustTier: 'ai_dual_verified',
      usage: 'inline',
    },
    {
      id: 'ls1',
      courseId: 'c_learn',
      chapterId: 'ch1',
      nodeId,
      qtype: 'true_false',
      stem: '自检：/32 表示单个主机路由。',
      evidence: [{ docId: 'd_1', page: 2, blocks: ['b3'] }],
      trustTier: 'human_verified',
      usage: 'selfcheck',
    },
  ];
}

function mockPlan(courseId, state, params) {
  if (courseId === 'c_web15') {
    const ids = ['n_bbox', 'n_mismatch', 'n_scanned', 'n_nopdf'];
    const nodeEdits = state?.edits?.nodes ?? {};
    const tasks = ids.map((nodeId) => {
      const minutes = typeof nodeEdits[nodeId]?.minutes === 'number' ? nodeEdits[nodeId].minutes : 15;
      return {
        id: `t_${nodeId}`,
        nodeId,
        day: 1,
        minutes,
        kind: 'core',
        gain: 10,
        floor: false,
        explain: {
          gain: 10,
          minutes,
          prereqs: [],
          signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
          confidence: 0.85,
        },
        modes: ['read'],
        confusion: 0.5,
        diagram: 'none',
        lectureStatus: 'pending',
        audioStatus: 'none',
      };
    });
    return {
      tasks,
      sprint: [],
      defer: [],
      expected: { before: 20, after: 60, target: 80, threshold: 80, feasible: false },
      warnings: [],
      design: {
        judgments: [],
        diagramQueue: [],
        audioQueue: [],
        summary: { totalNodes: tasks.length, diagramRequired: 0, listenFirst: 0 },
      },
    };
  }
  if (courseId === 'c_learn') {
    const fb = getCourseFeedback(courseId);
    const modeMap = [
      { id: 't_read', nodeId: 'n_read', modes: ['read', 'practice'] },
      { id: 't_listen', nodeId: 'n_listen', modes: ['listen', 'read'] },
      { id: 't_vis', nodeId: 'n_vis', modes: ['visual', 'read'] },
      { id: 't_prac', nodeId: 'n_prac', modes: ['practice', 'read'] },
    ];
    return {
      tasks: modeMap.map((item, idx) => ({
        id: item.id,
        nodeId: item.nodeId,
        day: 1,
        minutes: 20,
        kind: idx === 3 ? 'practice' : 'core',
        gain: 10,
        floor: false,
        explain: { gain: 10, minutes: 20, prereqs: [], signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 }, confidence: 0.85 },
        modes: item.modes,
        confusion: Math.min(
          1,
          (item.nodeId === 'n_vis' ? 0.8 : 0.4) +
            (fb.misunderstood.has(item.nodeId) ? 0.25 : 0) +
            (fb.selfcheckFailed.has(item.nodeId) ? 0.25 : 0),
        ),
        diagram: item.nodeId === 'n_vis' ? 'required' : 'none',
        lectureStatus: item.nodeId === 'n_vis' ? 'degraded' : 'ready',
        audioStatus: 'pending',
      })),
      sprint: [],
      defer: [],
      expected: { before: 20, after: 80, target: params?.target ?? state?.target ?? 80, threshold: 80, feasible: true },
      warnings: [],
      design: {
        judgments: modeMap.map((item) => {
          const penalty =
            (fb.misunderstood.has(item.nodeId) ? 0.25 : 0) +
            (fb.selfcheckFailed.has(item.nodeId) ? 0.25 : 0);
          return {
            nodeId: item.nodeId,
            confusion: Math.min(1, (item.nodeId === 'n_vis' ? 0.8 : 0.4) + penalty),
            factors: { difficulty: 0.5, chainDepth: 0.2, timeCost: 0.3, unmastered: 0.85, relationLoad: 0.4, penalty },
            diagram: item.nodeId === 'n_vis' ? 'required' : 'none',
            modes: item.modes,
          };
        }),
        diagramQueue: ['n_vis'],
        audioQueue: ['n_listen'],
        summary: { totalNodes: 4, diagramRequired: 1, listenFirst: 1 },
      },
    };
  }
  const done = new Set(Array.isArray(state.done) ? state.done : []);
  const forced = Array.isArray(state.edits?.forcedInclude) ? state.edits.forcedInclude : [];
  const forcedSet = new Set(forced);
  const budgets = Array.isArray(state.dailyBudget)
    ? [...state.dailyBudget].sort((a, b) => String(a.date).localeCompare(String(b.date)))
    : [];
  const bufferRatio = typeof params.bufferRatio === 'number' ? params.bufferRatio : 0.1;
  const capacities = budgets.map((entry) => Math.max(0, Math.floor(entry.minutes * (1 - bufferRatio))));
  const remaining = [...capacities];
  const profiles = MOCK_PLAN_NODES.filter((profile) => !done.has(profile.id));
  const ordered = [
    ...forced
      .map((nodeId) => profiles.find((profile) => profile.id === nodeId))
      .filter((profile) => profile !== undefined),
    ...profiles.filter((profile) => !forcedSet.has(profile.id)),
  ];
  const tasks = [];
  const placedIds = new Set();
  for (const profile of ordered) {
    if (placedIds.has(profile.id)) continue;
    let placed = false;
    for (let day = 0; day < remaining.length; day += 1) {
      if ((remaining[day] ?? 0) >= profile.minutes) {
        remaining[day] -= profile.minutes;
        tasks.push({
          id: `${profile.id}:${profile.kind}`,
          nodeId: profile.id,
          day: day + 1,
          minutes: profile.minutes,
          kind: profile.kind,
          gain: profile.gain,
          floor: profile.floor,
          ...(profile.stability === undefined ? {} : { stability: profile.stability }),
          explain: {
            gain: profile.gain,
            minutes: profile.minutes,
            prereqs: [],
            signals: { scope: 0.25, exam: 0.25, homework: 0.25, outline: 0.25 },
            confidence: 0.8,
          },
          modes: profile.modes,
          confusion: profile.confusion,
          diagram: profile.diagram,
          lectureStatus: profile.lectureStatus,
          audioStatus: profile.audioStatus,
        });
        placedIds.add(profile.id);
        placed = true;
        break;
      }
    }
    if (!placed) {
      // 保持既有模拟排期语义：首个放不下的节点及其后节点不再排入，进入冲刺/暂缓档位。
      break;
    }
  }
  const unplaced = profiles.filter((profile) => !placedIds.has(profile.id));
  const reasons = ['low_ratio', 'long_chain', 'low_signal'];
  const sprint = unplaced.slice(0, 1).map((profile) => profile.id);
  const defer = unplaced.slice(1).map((profile, index) => ({
    nodeId: profile.id,
    reason: reasons[index % reasons.length] ?? 'low_ratio',
    explain: {
      gain: profile.gain,
      minutes: profile.minutes,
      prereqs: index === 1 && tasks[0] !== undefined
        ? [{ nodeId: tasks[0].nodeId, minutes: tasks[0].minutes }]
        : [],
      signals: { scope: 0.4, exam: 0.3, homework: 0.2, outline: 0.1 },
      confidence: profile.id === 'n_extra' ? 0.4 : 0.7,
      risk: '仅基于现有样本估算，如老师口头强调请一键纳入',
    },
  }));
  const doneCount = [...done].filter((id) => MOCK_PLAN_NODES.some((node) => node.id === id)).length;
  const before = 40 + doneCount * 15;
  const after = before + tasks.length * 15;
  const target = params.target;
  const margin = typeof params.margin === 'number' ? params.margin : 0;
  const threshold = target + margin;
  return {
    tasks,
    sprint,
    defer,
    expected: { before, after, target, threshold, feasible: after >= threshold },
    warnings: budgets.length === 0 ? ['请先在考前设置中填写每日预算'] : [],
    design: {
      judgments: tasks.map((task) => {
        return {
          nodeId: task.nodeId,
          confusion: task.confusion,
          factors: {
            difficulty: 0.5,
            chainDepth: 0.25,
            timeCost: 0.4,
            unmastered: 0.65,
            relationLoad: 0.3,
            penalty: 0,
          },
          diagram: task.diagram,
          modes: task.modes,
        };
      }),
      diagramQueue: tasks.filter((task) => task.diagram === 'required').map((task) => task.nodeId),
      audioQueue: tasks.filter((task) => task.modes.includes('listen')).map((task) => task.nodeId),
      summary: {
        totalNodes: tasks.length,
        diagramRequired: tasks.filter((task) => task.diagram === 'required').length,
        listenFirst: tasks.filter((task) => task.modes[0] === 'listen').length,
      },
    },
  };
}

function mockQuiz() {
  const item = (id, chapterId, nodeId, qtype) => ({
    id,
    courseId: 'c_1',
    chapterId,
    nodeId,
    qtype,
    stem: `题干 ${id}`,
    ...(qtype === 'single_choice'
      ? {
          options: [
            { key: 'A', text: '选项 A' },
            { key: 'B', text: '选项 B' },
          ],
        }
      : {}),
    evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
    trustTier: 'human_verified',
    usage: 'diagnostic',
  });
  return [
    item('q1', 'ch1', 'n1', 'single_choice'),
    item('q2', 'ch1', 'n1', 'true_false'),
    item('q3', 'ch1', 'n1', 'numeric_fill'),
    item('q4', 'ch2', 'n2', 'single_choice'),
    item('q5', 'ch2', 'n2', 'single_choice'),
    item('q6', 'ch2', 'n2', 'single_choice'),
    item('q7', 'ch3', 'n3', 'single_choice'),
    item('q8', 'ch3', 'n3', 'single_choice'),
    item('q9', 'ch3', 'n3', 'single_choice'),
  ];
}

const SCRIPTED_EVENTS = [
  { seq: 1, type: 'stage', payload: { stage: 'S3', status: 'running', progress: 0.45, message: '正在抽取第 3 章知识点…' } },
  { seq: 2, type: 'node_added', payload: { node: { id: 'n1', chapterId: 'ch1', title: '旧标题' } } },
  { seq: 3, type: 'node_added', payload: { node: { id: 'n1', chapterId: 'ch1', title: 'CIDR 与子网划分' } } },
  { seq: 4, type: 'node_added', payload: { node: { id: 'n1_dup', chapterId: 'ch1', title: 'CIDR 与子网划分' } } },
  { seq: 5, type: 'node_added', payload: { node: { id: 'n2', chapterId: 'ch2', title: '路由表' } } },
  { seq: 6, type: 'checkpoint', payload: { stage: 'S5', payload: { ok: true }, usage: { prompt: 182000, completion: 24000 } } },
  { seq: 7, type: 'asset_ready', payload: { kind: 'audio', nodeId: 'n1', url: '/a.mp3', durationMs: 1000 } },
  { seq: 8, type: 'asset_failed', payload: { kind: 'diagram', nodeId: 'n2', reason: 'anchor_validation_failed', degraded: true } },
  { seq: 9, type: 'done', payload: { courseId: 'c_1', stats: { steps: 12 }, cost: { tokens: 412000, chars: 88000 } } },
];

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1:4274');
  const method = request.method ?? 'GET';

  if (url.pathname === '/health') {
    sendJson(response, 200, { status: 'ok', version: 'e2e' });
    return;
  }

  if (url.pathname === '/__state' && method === 'GET') {
    sendJson(response, 200, {
      courses,
      documents,
      states: Object.fromEntries(states),
    });
    return;
  }

  if (url.pathname === '/__reset' && method === 'POST') {
    resetState();
    sendJson(response, 200, { ok: true });
    return;
  }

  const stateMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/state$/u);
  if (stateMatch !== null) {
    const courseId = decodeURIComponent(stateMatch[1] ?? '');
    if (method === 'GET') {
      sendJson(response, 200, states.get(courseId) ?? defaultState(courseId));
      return;
    }
    if (method === 'POST') {
      const prev = states.get(courseId) ?? defaultState(courseId);
      const patch = readJson(await readBody(request));
      const next = mergeState(prev, patch);
      states.set(courseId, next);
      sendJson(response, 200, next);
      return;
    }
  }

  const dryRunMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/plan\/dry-run$/u);
  if (dryRunMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(dryRunMatch[1] ?? '');
    const body = readJson(await readBody(request));
    const base = body.state ?? states.get(courseId) ?? defaultState(courseId);
    const merged = mergeState(base, { edits: body.edit ?? {} });
    const params = body.params ?? {
      target: merged.target ?? 80,
      margin: 0,
      bufferRatio: 0.1,
      pPost: 0.85,
      softMode: 'discount',
    };
    const graph = mockGraph(courseId);
    const effective = applyMockEdits(graph.edges, merged.edits);
    const cycle = detectMockCycle(effective, params.softMode ?? 'discount');
    if (cycle !== null) {
      sendError(response, 400, 'INVALID_PAYLOAD', '编辑存在循环依赖', { reason: 'cycle', cycle });
      return;
    }
    sendJson(response, 200, { ...mockPlan(courseId, merged, params), dryRun: true });
    return;
  }

  const planMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/plan$/u);
  if (planMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(planMatch[1] ?? '');
    const body = readJson(await readBody(request));
    if (body.state === undefined || body.params === undefined) {
      sendError(response, 400, 'INVALID_PAYLOAD', '缺少 state 或 params');
      return;
    }
    if (body.state.courseId !== courseId) {
      sendError(response, 400, 'INVALID_PAYLOAD', 'state.courseId 与路径不一致');
      return;
    }
    if (Array.isArray(body.addMisunderstood)) {
      const fb = getCourseFeedback(courseId);
      for (const id of body.addMisunderstood) fb.misunderstood.add(id);
    }
    if (Array.isArray(body.addSelfcheckFailed)) {
      const fb = getCourseFeedback(courseId);
      for (const id of body.addSelfcheckFailed) fb.selfcheckFailed.add(id);
    }
    states.set(courseId, body.state);
    sendJson(response, 200, mockPlan(courseId, body.state, body.params));
    return;
  }

  const lecturesBatchMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/lectures$/u);
  if (lecturesBatchMatch !== null && method === 'GET') {
    sendJson(response, 200, { lectures: [], generatedAtByNode: {} });
    return;
  }

  const lectureMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/lectures\/([^/]+)$/u);
  if (lectureMatch !== null && method === 'GET') {
    const courseId = decodeURIComponent(lectureMatch[1] ?? '');
    const nodeId = decodeURIComponent(lectureMatch[2] ?? '');
    if (courseId === 'c_learn') {
      sendJson(response, 200, mockLearnLecture(nodeId), {
        'last-modified': 'Mon, 22 Dec 2026 08:00:00 GMT',
      });
      return;
    }
    sendJson(response, 202, { status: 'pending' });
    return;
  }

  const audioStreamMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/audio\/([^/]+)\/stream$/u);
  if (audioStreamMatch !== null && method === 'GET') {
    const total = MOCK_MP3_30S.byteLength;
    const range = request.headers.range;
    if (typeof range === 'string' && range.startsWith('bytes=')) {
      const m = /^bytes=(\d*)-(\d*)$/u.exec(range.trim());
      if (m !== null) {
        const start = m[1] === '' ? 0 : Number(m[1]);
        const end = m[2] === '' ? total - 1 : Math.min(total - 1, Number(m[2]));
        const slice = MOCK_MP3_30S.subarray(start, end + 1);
        response.writeHead(206, {
          'content-type': 'audio/mpeg',
          'accept-ranges': 'bytes',
          'content-range': `bytes ${start}-${end}/${total}`,
          'content-length': String(slice.byteLength),
        });
        response.end(slice);
        return;
      }
    }
    response.writeHead(200, {
      'content-type': 'audio/mpeg',
      'accept-ranges': 'bytes',
      'content-length': String(total),
    });
    response.end(MOCK_MP3_30S);
    return;
  }

  const audioChunkMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/audio\/([^/]+)\/chunks\/(\d+)$/u);
  if (audioChunkMatch !== null && method === 'GET') {
    response.writeHead(200, {
      'content-type': 'audio/mpeg',
      'content-length': String(MOCK_MP3_CHUNK.byteLength),
    });
    response.end(MOCK_MP3_CHUNK);
    return;
  }

  const audioMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/audio\/([^/]+)$/u);
  if (audioMatch !== null && method === 'GET') {
    const courseId = decodeURIComponent(audioMatch[1] ?? '');
    const nodeId = decodeURIComponent(audioMatch[2] ?? '');
    if (courseId === 'c_learn' && nodeId === 'n_listen') {
      sendJson(response, 200, {
        hash: 'h_mock_listen',
        nodeId,
        voiceProfileId: 'zh-female-warm',
        storageKey: 'audio/h_mock_listen.mp3',
        format: 'mp3',
        durationMs: 30_000,
        segments: MOCK_LISTEN_SEGMENTS,
        status: 'ready',
      });
      return;
    }
    if (courseId === 'c_learn' && nodeId === 'n_prac') {
      const genKey = `${courseId}::${nodeId}`;
      const gen = generatedAudio.get(genKey);
      if (gen === undefined) {
        sendJson(response, 202, {
          status: 'none',
          reason: 'TTS_BUDGET_EXCEEDED',
          scriptText: '子网划分示例口播稿。'.repeat(32),
        });
        return;
      }
      gen.pollCount += 1;
      if (gen.pollCount <= 1) {
        sendJson(response, 202, {
          status: 'running',
          jobId: gen.jobId,
          readyChunks: 1,
          firstChunkUrl: `/api/v1/courses/${courseId}/audio/${nodeId}/chunks/0`,
          readyChunkUrls: [`/api/v1/courses/${courseId}/audio/${nodeId}/chunks/0`],
        });
        return;
      }
      sendJson(response, 200, {
        hash: 'h_mock_gen',
        nodeId,
        voiceProfileId: 'zh-female-warm',
        storageKey: 'audio/h_mock_gen.mp3',
        format: 'mp3',
        durationMs: 30_000,
        segments: MOCK_LISTEN_SEGMENTS,
        status: 'ready',
      });
      return;
    }
    sendJson(response, 202, { status: 'pending' });
    return;
  }

  if (audioMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(audioMatch[1] ?? '');
    const nodeId = decodeURIComponent(audioMatch[2] ?? '');
    await readBody(request);
    if (courseId === 'c_learn' && nodeId === 'n_read') {
      sendError(response, 422, 'TTS_BUDGET_EXCEEDED', '本月语音字符额度不足', {
        kind: 'chars',
        used: 200000,
        needed: 320,
        limit: 200000,
        resetsAt: '2027-01-01T00:00:00.000Z',
      });
      return;
    }
    const jobId = `j_audio_${nodeId}`;
    generatedAudio.set(`${courseId}::${nodeId}`, { pollCount: 0, jobId });
    sendJson(response, 202, { jobId });
    return;
  }

  if (url.pathname === '/api/v1/export' && method === 'GET') {
    const fakeZip = Buffer.from('PK\x05\x06' + '\x00'.repeat(18), 'binary');
    response.writeHead(200, {
      'content-type': 'application/zip',
      'content-disposition': 'attachment; filename="examgraph-export-2026-12-25.zip"',
      'cache-control': 'private, no-store',
    });
    response.end(fakeZip);
    return;
  }

  const deletionVerifyMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/deletion-verify$/u);
  if (deletionVerifyMatch !== null && method === 'GET') {
    const courseId = decodeURIComponent(deletionVerifyMatch[1] ?? '');
    const tomb = deletedCourses.get(courseId);
    if (tomb !== undefined) {
      sendJson(response, 200, {
        courseId,
        status: 'purged',
        requestedAt: tomb.requestedAt,
        purgeAfter: tomb.purgeAfter,
        purgedAt: tomb.purgedAt,
        allClear: true,
        residuals: { courses: 0, documents: 0, lectures: 0, objects: 0 },
        sharedAudioPreserved: 0,
      });
      return;
    }
    sendJson(response, 200, {
      courseId,
      status: 'active',
      allClear: false,
      residuals: { courses: 1, documents: 0, lectures: 0, objects: 0 },
      sharedAudioPreserved: 0,
    });
    return;
  }

  const deleteCourseMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)$/u);
  if (deleteCourseMatch !== null && method === 'DELETE') {
    const courseId = decodeURIComponent(deleteCourseMatch[1] ?? '');
    courses = courses.filter((course) => course.id !== courseId);
    const nowIso = new Date().toISOString();
    deletedCourses.set(courseId, {
      requestedAt: nowIso,
      purgeAfter: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      purgedAt: nowIso,
    });
    response.writeHead(204);
    response.end();
    return;
  }

  const diagramMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/diagrams\/([^/]+)$/u);
  if (diagramMatch !== null && method === 'GET') {
    const courseId = decodeURIComponent(diagramMatch[1] ?? '');
    const nodeId = decodeURIComponent(diagramMatch[2] ?? '');
    if (courseId === 'c_learn' && nodeId === 'n_vis') {
      sendJson(response, 200, {
        nodeId: 'n_vis',
        kind: 'compare',
        title: '转发流程（降级版）',
        caption: '部分节点未通过原文锚定校验，已降级为分步与原文依据对比表。',
        groups: [
          { id: 'step', label: '步骤' },
          { id: 'evidence', label: '原文依据' },
        ],
        nodes: [
          { id: 'step-01', label: '接收分组', shape: 'rect', group: 'step' },
          { id: 'ev-01', label: '第 1 页 b1', shape: 'note', group: 'evidence' },
          { id: 'step-02', label: '查表转发', shape: 'rect', group: 'step' },
          { id: 'ev-02', label: '第 1 页 b2', shape: 'note', group: 'evidence' },
        ],
        edges: [],
        evidence: [{ docId: 'd_1', page: 1, blocks: ['b1'] }],
        status: 'degraded',
      });
      return;
    }
    sendJson(response, 202, { status: 'pending' });
    return;
  }

  if (url.pathname === '/api/v1/files/mock-pdf' && method === 'GET') {
    response.writeHead(200, {
      'content-type': 'application/pdf',
      'cache-control': 'private, max-age=300',
    });
    response.end(MOCK_PDF_BYTES);
    return;
  }

  const pdfInfoMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/documents\/([^/]+)\/pdf-info$/u);
  if (pdfInfoMatch !== null && method === 'GET') {
    const docId = decodeURIComponent(pdfInfoMatch[2] ?? 'd_1');
    if (docId === 'd_mismatch') {
      sendJson(response, 200, {
        docId,
        kind: 'pptx',
        pages: 4,
        pdfUrl: '/api/v1/files/mock-pdf',
        hasBitmaps: false,
        layoutMismatch: true,
        scanned: false,
        diagnostics: [{ code: 'ratio_mismatch', message: 'ratio > 1%' }],
        pageMap: { kind: 'identity', visiblePages: 4, pdfPages: 4 },
      });
      return;
    }
    if (docId === 'd_scanned') {
      sendJson(response, 200, {
        docId,
        kind: 'pdf',
        pages: 4,
        pdfUrl: '/api/v1/files/mock-pdf',
        hasBitmaps: false,
        layoutMismatch: false,
        scanned: true,
        diagnostics: [{ code: 'ocr_degraded', message: 'no text layer' }],
        pageMap: { kind: 'identity', visiblePages: 4, pdfPages: 4 },
      });
      return;
    }
    if (docId === 'd_nopdf') {
      sendJson(response, 200, {
        docId,
        kind: 'pptx',
        pages: 4,
        pdfUrl: null,
        hasBitmaps: false,
        layoutMismatch: false,
        scanned: false,
        diagnostics: [{ code: 'render_failed', message: 'timeout' }],
        pageMap: { kind: 'unknown', visiblePages: 4, pdfPages: 0, reason: '渲染超时' },
      });
      return;
    }
    sendJson(response, 200, {
      docId,
      kind: 'pptx',
      pages: 4,
      pdfUrl: '/api/v1/files/mock-pdf',
      hasBitmaps: false,
      layoutMismatch: false,
      scanned: false,
      diagnostics: [],
      pageMap: { kind: 'identity', visiblePages: 4, pdfPages: 4 },
    });
    return;
  }

  const docPageMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/doc-pages$/u);
  if (docPageMatch !== null && method === 'GET') {
    const docId = url.searchParams.get('docId') ?? 'd_1';
    const buildDocPage = (pageNum) => ({
      docId,
      page: pageNum,
      kind: docId === 'd_scanned' ? 'pdf' : 'pptx',
      width: 640,
      height: 360,
      hasTextLayer: docId !== 'd_scanned',
      blocks: [
        { id: 'b1', kind: 'text', role: 'body', text: `第 ${pageNum} 页：CIDR 使用前缀长度表示网络号。`, bbox: { x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.25 }, order: 1 },
        { id: 'b2', kind: 'text', role: 'body', text: `第 ${pageNum} 页：最长前缀匹配决定转发下一跳。`, bbox: { x0: 0.1, y0: 0.3, x1: 0.9, y1: 0.45 }, order: 2 },
        { id: 'b3', kind: 'text', role: 'body', text: `第 ${pageNum} 页：主机数量计算需注意边界。`, bbox: { x0: 0.1, y0: 0.5, x1: 0.9, y1: 0.65 }, order: 3 },
        { id: 'n_note', kind: 'note', role: 'note', text: `第 ${pageNum} 页演讲者备注：重点考边界`, order: -1 },
      ],
    });
    const pagesParam = url.searchParams.get('pages');
    if (pagesParam !== null) {
      const pageNums = pagesParam
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1);
      sendJson(response, 200, { pages: [...new Set(pageNums)].sort((a, b) => a - b).map(buildDocPage) });
      return;
    }
    const page = Number(url.searchParams.get('page') ?? '1');
    sendJson(response, 200, buildDocPage(page));
    return;
  }

  const eventsMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/events$/u);
  if (eventsMatch !== null && method === 'POST') {
    await readBody(request);
    response.writeHead(204);
    response.end();
    return;
  }

  const graphMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/graph$/u);
  if (graphMatch !== null && method === 'GET') {
    sendJson(response, 200, mockGraph(decodeURIComponent(graphMatch[1] ?? '')));
    return;
  }

  const quizMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/quiz$/u);
  if (quizMatch !== null && method === 'GET') {
    const courseId = decodeURIComponent(quizMatch[1] ?? '');
    const usage = url.searchParams.get('usage');
    const nodeId = url.searchParams.get('nodeId');
    if (courseId === 'c_learn' && nodeId === 'n_prac') {
      const items = mockLearnQuiz(nodeId);
      sendJson(response, 200, usage === null ? items : items.filter((item) => item.usage === usage));
      return;
    }
    sendJson(response, 200, usage === 'diagnostic' || usage === null ? mockQuiz() : []);
    return;
  }

  if (url.pathname === '/api/v1/grade' && method === 'POST') {
    const body = readJson(await readBody(request));
    const itemId = typeof body.itemId === 'string' ? body.itemId : '';
    const answer = typeof body.answer === 'string' ? body.answer.trim() : '';
    let correct = ['q1', 'q2', 'q7', 'q8', 'q9'].includes(itemId);
    if (itemId === 'li1') correct = answer === 'B';
    else if (itemId === 'li2') correct = answer === 'true';
    else if (itemId === 'li3') correct = Number.isFinite(Number(answer)) && Math.abs(Number(answer) - 62) <= 0.62;
    else if (itemId === 'ls1') correct = answer === 'true';
    sendJson(response, 200, {
      correct,
      explanation: `解析-${itemId}`,
    });
    return;
  }

  if (url.pathname === '/api/v1/courses' && method === 'GET') {
    sendJson(response, 200, { courses });
    return;
  }

  if (url.pathname === '/api/v1/courses' && method === 'POST') {
    const body = readJson(await readBody(request));
    if (typeof body.name !== 'string' || body.name.trim() === '') {
      sendError(response, 400, 'INVALID_PAYLOAD', '课程名不能为空');
      return;
    }
    if (body.licenseAck !== true) {
      sendError(response, 400, 'INVALID_PAYLOAD', '缺少许可确认');
      return;
    }
    courseSeq += 1;
    const course = {
      id: `c_${courseSeq}`,
      name: body.name.trim(),
      status: 'parsing',
      createdAt: new Date().toISOString(),
    };
    courses.unshift(course);
    sendJson(response, 201, { courseId: course.id });
    return;
  }

  const uploadMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/documents$/u);
  if (uploadMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(uploadMatch[1] ?? '');
    if (!courses.some((course) => course.id === courseId)) {
      sendError(response, 404, 'NOT_FOUND', '资源不存在');
      return;
    }
    const raw = await readBody(request);
    const text = raw.toString('latin1');
    const kindMatch = /name="kind"\r?\n\r?\n([^\r\n]+)/u.exec(text);
    const kind = kindMatch?.[1]?.trim() ?? 'unknown';
    docSeq += 1;
    const doc = { id: `d_${docSeq}`, courseId, kind };
    documents.push(doc);
    sendJson(response, 202, { docId: doc.id });
    return;
  }

  const ingestMatch = url.pathname.match(/^\/api\/v1\/courses\/([^/]+)\/ingest$/u);
  if (ingestMatch !== null && method === 'POST') {
    const courseId = decodeURIComponent(ingestMatch[1] ?? '');
    if (!courses.some((course) => course.id === courseId)) {
      sendError(response, 404, 'NOT_FOUND', '资源不存在');
      return;
    }
    await readBody(request);
    jobSeq += 1;
    sendJson(response, 202, { jobId: `j_${jobSeq}` });
    return;
  }

  const jobMatch = url.pathname.match(/^\/api\/v1\/jobs\/([^/]+)\/events$/u);
  if (jobMatch !== null) {
    const jobId = decodeURIComponent(jobMatch[1] ?? '');
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    const last = Number(request.headers['last-event-id'] ?? '0');
    const lastSeq = Number.isFinite(last) ? last : 0;

    if (jobId === 'job_1') {
      const next = lastSeq + 1;
      response.write(`event: stage\nid: ${next}\ndata: {"stage":"S3","progress":0.5}\n\n`);
      const timer = setTimeout(() => response.end(), SSE_CLOSE_AFTER_MS);
      request.on('close', () => clearTimeout(timer));
      return;
    }

    for (const entry of SCRIPTED_EVENTS) {
      if (entry.seq <= lastSeq) continue;
      response.write(
        `event: ${entry.type}\nid: ${entry.seq}\ndata: ${JSON.stringify(entry.payload)}\n\n`,
      );
    }
    const timer = setTimeout(() => response.end(), 300);
    request.on('close', () => clearTimeout(timer));
    return;
  }

  sendError(response, 404, 'NOT_FOUND', 'not found');
});

server.listen(4274, '127.0.0.1');
