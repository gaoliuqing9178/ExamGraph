/**
 * 合法样本构造器：每个 schema 至少一条正向用例（AC1）。
 *
 * 单独成文件，避免测试之间复制粘贴样本导致「一个改错、全线变绿」。
 */
import type {
  AudioAsset,
  AudioSegment,
  Chapter,
  ConfusionFactors,
  CourseGraph,
  DiagramEdge,
  DiagramNode,
  DiagramSpec,
  DocBlock,
  DocPage,
  EdgeEdit,
  Evidence,
  ExamQuestion,
  ExplainCard,
  HomeworkItem,
  KnowledgeEdge,
  KnowledgeNode,
  LearningEvent,
  Lecture,
  LectureSection,
  Plan,
  PlanDesign,
  PlanParams,
  PlanTask,
  QuizItem,
  ScopeSignal,
  UserEdits,
  UserStudyState,
  VoiceProfile,
} from '../index.js';
import { PLAN_PARAM_DEFAULTS } from '../user.js';

export const evidence: Evidence = { docId: 'doc1', page: 3, blocks: ['sp2', 'sp3!r1c1'] };

export const bbox = { x0: 0.1, y0: 0.2, x1: 0.8, y1: 0.4 };

export const docBlock: DocBlock = {
  id: 'sp3',
  kind: 'text',
  text: 'CIDR 用前缀长度表示网络位数',
  bbox,
  order: 0,
  role: 'body',
  fontSize: 0.035,
};

export const docPage: DocPage = {
  docId: 'doc1',
  page: 1,
  kind: 'pptx',
  width: 960,
  height: 540,
  hasTextLayer: true,
  blocks: [docBlock],
};

export const chapter: Chapter = { id: 'ch1', title: '第 1 章 网络层', order: 0 };

export const knowledgeNode: KnowledgeNode = {
  id: 'n_cidr',
  chapterId: 'ch1',
  title: 'CIDR 与子网划分',
  summary: '用前缀长度表示网络位数，替代 A/B/C 分类',
  nodeType: 'calculation',
  difficulty: 3,
  pageSpan: { docId: 'doc1', from: 12, to: 15 },
  minutes: 45,
  weight: {
    value: 4.5,
    confidence: 0.8,
    shares: { scope: 0.4, exam: 0.35, homework: 0.15, outline: 0.1 },
  },
  evidence: [evidence],
  terms: [
    { term: 'CIDR', def: '无分类域间路由' },
    { term: '前缀长度', def: '网络位的位数' },
  ],
};

export const knowledgeEdge: KnowledgeEdge = {
  id: 'e1',
  source: 'n_ip',
  target: 'n_cidr',
  type: 'hard',
  confidence: 0.9,
  why: '理解 CIDR 前必须先掌握 IP 地址的分类表示',
  evidence: [evidence],
  origin: 'llm',
};

export const examQuestion: ExamQuestion = {
  id: 'q1',
  examId: 'exam2024',
  year: 2024,
  questionNo: '3',
  qtype: 'calculation',
  totalScore: 15,
  text: '给定 192.168.1.0/26，求可用主机数',
  allocations: [{ nodeId: 'n_cidr', share: 1, confidence: 0.9 }],
};

export const scopeSignal: ScopeSignal = {
  id: 's1',
  rawText: '重点：CIDR 与子网划分、VLSM',
  matches: [{ nodeId: 'n_cidr', emphasis: 'key', confidence: 0.85 }],
};

export const homeworkItem: HomeworkItem = {
  id: 'h1',
  text: '习题 4-2：划分 4 个等大子网',
  nodeIds: ['n_cidr'],
};

export const courseGraph: CourseGraph = {
  schemaVersion: 2,
  courseId: 'c1',
  name: '计算机网络',
  license: 'CC BY-SA 4.0',
  docs: [
    {
      docId: 'doc1',
      name: 'ch1.pptx',
      kind: 'pptx',
      pages: 40,
      sha256: 'abc123',
      layoutMismatch: false,
    },
  ],
  chapters: [chapter],
  nodes: [knowledgeNode],
  edges: [knowledgeEdge],
  exams: [examQuestion],
  scope: [scopeSignal],
  homework: [homeworkItem],
  signalSummary: { examCount: 12, hasScope: true, hasHomework: true, overallConfidence: 'high' },
  pipeline: {
    promptVersion: 's3@2026-12-07',
    models: { reasoning: 'model-a', fast: 'model-b' },
    generatedAt: '2026-12-07T10:00:00Z',
  },
};

export const lectureSection: LectureSection = {
  id: 'sec1',
  title: '先说结论',
  body: 'CIDR 把网络位与主机位的分界写进地址本身。',
  formula: '2^{32-p} - 2',
  speech: '二的 三十二减 p 次方 减二',
  evidence: [evidence],
};

export const lecture: Lecture = {
  nodeId: 'n_cidr',
  contentHash: 'hash123',
  tldr: '前缀长度 p 决定网络位，剩余为主机位。',
  outline: [
    lectureSection,
    { ...lectureSection, id: 'sec2', title: '怎么算可用主机数' },
    { ...lectureSection, id: 'sec3', title: '常见误区' },
  ],
  workedExample: {
    stem: '192.168.1.0/26 有多少可用主机？',
    steps: [
      { text: '主机位 = 32 − 26 = 6' },
      { text: '地址总数 = 2^6 = 64', formula: '2^6' },
      { text: '减去网络地址与广播地址' },
    ],
    answer: '62 台',
    evidence: [evidence],
  },
  pitfalls: ['忘记减去网络地址与广播地址', '把 /26 误算成 26 位主机位'],
  memoryHook: '主机位 = 32 − 前缀长度',
  selfCheck: ['前缀长度是什么？', '为什么可用主机数要减 2？', '/26 的网络地址是什么？'],
  sourceCoverage: 0.83,
  status: 'verified',
};

export const diagramNode: DiagramNode = { id: 'd1', label: '收到数据包', shape: 'rect' };

export const diagramEdge: DiagramEdge = {
  from: 'd1',
  to: 'd2',
  label: '是',
  style: 'solid',
  arrow: 'normal',
};

export const diagramSpec: DiagramSpec = {
  nodeId: 'n_cidr',
  kind: 'flow',
  title: '子网划分流程',
  caption: '这张图解释了从地址到子网掩码的判断顺序',
  nodes: [diagramNode, { id: 'd2', label: '查前缀长度', shape: 'diamond' }],
  edges: [diagramEdge],
  evidence: [evidence],
  status: 'verified',
};

export const audioSegment: AudioSegment = {
  sentenceId: 'sec1',
  startMs: 0,
  endMs: 3200,
  text: 'CIDR 把网络位与主机位的分界写进地址本身。',
};

export const audioAsset: AudioAsset = {
  hash: 'sha256abc',
  nodeId: 'n_cidr',
  voiceProfileId: 'zh-female-warm',
  storageKey: 'audio/sha256abc.mp3',
  format: 'mp3',
  durationMs: 278000,
  segments: [audioSegment],
  status: 'ready',
};

export const voiceProfile: VoiceProfile = {
  id: 'zh-female-warm',
  provider: 'azure',
  voiceName: 'zh-CN-XiaoxiaoNeural',
  rate: 1.0,
  pitch: 0,
  style: 'newscast-calm',
};

export const edgeEdit: EdgeEdit = { action: 'setType', type: 'soft' };

export const userEdits: UserEdits = {
  edges: { e1: { action: 'confirm' }, e2: { action: 'delete' } },
  addedEdges: [knowledgeEdge],
  nodes: { n_cidr: { minutes: 60, weight: 5 } },
  forcedInclude: ['n_vlsm'],
  diagramOverride: { n_cidr: 'force_on' },
};

export const planParams: PlanParams = { ...PLAN_PARAM_DEFAULTS, target: 80 };

export const userStudyState: UserStudyState = {
  schemaVersion: 2,
  courseId: 'c1',
  target: 80,
  dailyBudget: [{ date: '2026-12-08', minutes: 120 }],
  nodeStates: {
    n_cidr: { p: 0.35, source: 'quiz', updatedAt: '2026-12-08T09:00:00Z' },
  },
  done: ['n_ip'],
  edits: userEdits,
  params: { confusionThreshold: 0.7 },
  progress: { n_cidr: { mode: 'visual', sectionId: 'sec1', scrollY: 320, audioMs: 12000 } },
};

export const learningEvent: LearningEvent = {
  id: 'ev1',
  userId: 'u1',
  courseId: 'c1',
  nodeId: 'n_cidr',
  mode: 'visual',
  action: 'diagram_view',
  seconds: 42,
  at: '2026-12-08T09:05:00Z',
};

export const explainCard: ExplainCard = {
  gain: 3.2,
  minutes: 45,
  prereqs: [{ nodeId: 'n_ip', minutes: 20 }],
  signals: { scope: 0.4, exam: 0.35, homework: 0.15, outline: 0.1 },
  confidence: 0.8,
  risk: '样本仅覆盖 2024 年真题',
};

export const planTask: PlanTask = {
  id: 't1',
  nodeId: 'n_cidr',
  day: 1,
  minutes: 45,
  kind: 'core',
  gain: 3.2,
  floor: true,
  stability: 'robust',
  explain: explainCard,
  modes: ['visual', 'practice', 'read'],
  confusion: 0.71,
  diagram: 'required',
  lectureStatus: 'ready',
  audioStatus: 'pending',
};

export const confusionFactors: ConfusionFactors = {
  difficulty: 0.5,
  chainDepth: 0.25,
  timeCost: 0.4,
  unmastered: 0.65,
  relationLoad: 0.3,
  penalty: 0.25,
};

export const planDesign: PlanDesign = {
  judgments: [
    {
      nodeId: 'n_cidr',
      confusion: 0.71,
      factors: confusionFactors,
      diagram: 'required',
      modes: ['visual', 'practice', 'read'],
    },
  ],
  diagramQueue: ['n_cidr'],
  audioQueue: ['n_cidr'],
  summary: { totalNodes: 30, diagramRequired: 8, listenFirst: 12 },
};

export const plan: Plan = {
  tasks: [planTask],
  sprint: ['n_cidr'],
  defer: [{ nodeId: 'n_vlsm', reason: 'low_ratio', explain: explainCard }],
  expected: { before: 42, after: 78, target: 80, threshold: 80, feasible: false },
  changes: { moved: 2, added: 1, removed: 0 },
  warnings: ['时间极紧，保底考点已占去超过 60% 预算'],
  design: planDesign,
};

export const quizItem: QuizItem = {
  id: 'quiz1',
  courseId: 'c1',
  chapterId: 'ch1',
  nodeId: 'n_cidr',
  qtype: 'single_choice',
  stem: '/26 的可用主机数是？',
  options: [
    { key: 'A', text: '62' },
    { key: 'B', text: '64' },
    { key: 'C', text: '30' },
    { key: 'D', text: '126' },
  ],
  answerKey: 'A',
  explanation: '主机位 6 位，2^6 − 2 = 62',
  evidence: [evidence],
  trustTier: 'template_generated',
  usage: 'inline',
};
