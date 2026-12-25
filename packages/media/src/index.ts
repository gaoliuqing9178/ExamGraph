/**
 * @examgraph/media —— TTS 适配、时间轴对齐、DiagramSpec 校验与布局、SVG 导出。
 *
 * INFRA-01 阶段仅提供占位导出；TTS 与布局由 MEDIA-01/03 交付，
 * DiagramSpec C1–C4 校验器由 MEDIA-04 交付。
 */
export const MEDIA_PACKAGE = '@examgraph/media' as const;

// ---- MEDIA-02 口播稿生成 ----
export {
  SCRIPT_PAUSE_MS,
  buildNarrationScript,
  estimateTtsBudget,
  hasScriptMarkdown,
  latexToSpeech,
} from './script.js';
export type {
  NarrationScript,
  NarrationScriptOptions,
  ScriptSegment,
  ScriptSegmentKind,
  TtsBudgetEstimate,
} from './script.js';

export {
  ANCHOR_RATE_MIN,
  EXCEPTION_LABELS,
  MAX_LABEL_LENGTH,
  validateDiagramSpec,
} from './diagram/validate.js';
export type {
  DiagramUnresolved,
  DiagramValidationContext,
  DiagramValidationResult,
  DiagramViolation,
  DiagramViolationAxis,
} from './diagram/validate.js';
export {
  adaptiveSpacing,
  estimateNodeBox,
  layoutDiagramSpec,
} from './diagram/layout.js';
export type { DiagramSpacing } from './diagram/layout.js';
export { renderDiagramSvg } from './diagram/svg.js';
export type {
  DiagramSvgAnchorStats,
  RenderDiagramSvgOptions,
} from './diagram/svg.js';

// ---- MEDIA-01 火山引擎 TTS 适配层 ----
export {
  TTSClient,
  TTSClientError,
  TTS_ABORTED_CODE,
  TTS_ALL_PROVIDERS_FAILED_CODE,
  TTS_INVALID_TIMESTAMPS_CODE,
  TTS_TIMEOUT_CODE,
  VOLCENGINE_VOICE_PROFILES,
  VoiceProfileSchema,
  mp3DurationMs,
  withTimeoutSignal,
} from './tts/client.js';
export type {
  TTSClientConfig,
  TTSSynthesisResult,
  TTSProvider,
  TTSProviderAdapter,
  TTSProviderCallOptions,
  TTSProviderResult,
  VoiceProfile,
  VolcengineVoiceProfileId,
  WordBoundary,
} from './tts/client.js';
export {
  DEFAULT_VOLCENGINE_BASE_URL,
  DEFAULT_VOLCENGINE_MODEL,
  DEFAULT_VOLCENGINE_SAMPLE_RATE,
  DEFAULT_VOLCENGINE_TIMEOUT_MS,
  TTSProviderError,
  buildVolcenginePrompt,
  createVolcengineProvider,
  parseVolcengineSubtitles,
} from './tts/volcengine.js';
export type { VolcengineTTSConfig } from './tts/volcengine.js';

// ---- MEDIA-03 TTS 合成管线 ----
export {
  DEFAULT_MAX_TTS_CHARS_PER_COURSE,
  DEFAULT_TTS_CHUNK_MAX_CHARS,
  DEFAULT_TTS_CONCURRENCY,
  alignChunkWordBoundaries,
  chunkNarrationScript,
  computeAudioHash,
  concatMp3Chunks,
  extractMp3AudioFrames,
  selectAudioBudgetPlan,
  synthesizeNarration,
} from './synthesize.js';
export type {
  AudioBudgetCandidate,
  AudioBudgetDecision,
  AudioBudgetPlan,
  ChunkSentence,
  ConcatenatedMp3,
  ExtractedMp3Frames,
  NarrationChunk,
  SynthesizeNarrationOptions,
  SynthesizeNarrationResult,
  SynthesizedChunkInfo,
} from './synthesize.js';
