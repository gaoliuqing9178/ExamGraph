/**
 * §3.6 音频（AudioAsset）+ §5.8 VoiceProfile。
 *
 * TTS 结果按内容哈希全局缓存（ADR-7）：
 * hash = sha256(voiceProfileId + 口播稿)，同一段讲义只合成一次。
 */
import { z } from 'zod';

export const AudioFormatSchema = z.literal('mp3');
export type AudioFormat = z.infer<typeof AudioFormatSchema>;

export const AudioStatusSchema = z.enum(['pending', 'ready', 'failed']);
export type AudioStatus = z.infer<typeof AudioStatusSchema>;

export const AudioSegmentSchema = z.object({
  /** 对应 LectureSection.id 或 tldr/selfCheck 的序号 */
  sentenceId: z.string().min(1),
  startMs: z.number().nonnegative(),
  endMs: z.number().nonnegative(),
  /** 该句口播文本，供字幕显示 */
  text: z.string(),
});
export type AudioSegment = z.infer<typeof AudioSegmentSchema>;

export const AudioAssetSchema = z.object({
  /** sha256(voiceProfile + 口播稿)，全局缓存键；DB 层唯一约束（DB-01 AC4） */
  hash: z.string().min(1),
  nodeId: z.string().min(1),
  voiceProfileId: z.string().min(1),
  /** 对象存储路径，如 audio/<hash>.mp3 */
  storageKey: z.string().min(1),
  format: AudioFormatSchema,
  durationMs: z.number().nonnegative(),
  /** 逐句时间轴，驱动高亮（FR-13：误差 < 300 ms） */
  segments: z.array(AudioSegmentSchema),
  status: AudioStatusSchema,
});
export type AudioAsset = z.infer<typeof AudioAssetSchema>;

export const TTSProviderSchema = z.enum(['azure', 'volcengine']);
export type TTSProvider = z.infer<typeof TTSProviderSchema>;

/** §5.8：主 Azure 神经语音（带 WordBoundary），备 火山引擎 */
export const VoiceProfileSchema = z.object({
  /** 如 'zh-female-warm' */
  id: z.string().min(1),
  provider: TTSProviderSchema,
  /** 具体音色 */
  voiceName: z.string().min(1),
  /** 规格写死 0.9–1.2 */
  rate: z.number().min(0.9).max(1.2),
  pitch: z.number().optional(),
  /** provider 支持的语气，如 'newscast-calm' */
  style: z.string().optional(),
});
export type VoiceProfile = z.infer<typeof VoiceProfileSchema>;
