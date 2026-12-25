/**
 * 客户端 settings 持久化（WEB-02/WEB-07/WEB-12/WEB-16）：
 * - 存储于 localStorage `examgraph.settings.v1`；
 * - subject 用于 API-01 的 `Authorization: Bearer <subject>`，首次打开生成并固定；
 * - 隐私授权按账号（subject）隔离，新账号首次上传前仍会弹出告知；
 * - voiceProfileId 仅使用已验证的火山引擎音色（Azure 延后未接入）。
 */
export const SETTINGS_STORAGE_KEY = 'examgraph.settings.v1';
export const PRIVACY_NOTICE_VERSION = 'v1';
export const PRIVACY_NOTICE_TEXT =
  '解析需要把课件中的文字与部分图片发送至 AI 服务（不用于训练）；你的课件仅你可见，可随时删除。';

export interface VoiceOption {
  id: 'zh-female-warm' | 'zh-female-calm';
  label: string;
  provider: 'volcengine';
  providerLabel: string;
  voiceName: string;
  rate: number;
  note: string;
}

export const DEFAULT_VOICE_PROFILE_ID: VoiceOption['id'] = 'zh-female-warm';

/** 与 @examgraph/media VOLCENGINE_VOICE_PROFILES 对齐（Azure 延后未接入） */
export const VOLCENGINE_VOICE_OPTIONS: readonly VoiceOption[] = [
  {
    id: 'zh-female-warm',
    label: '女声·温和（默认）',
    provider: 'volcengine',
    providerLabel: '火山引擎 Seed-Audio 1.5',
    voiceName: '清晰温暖的中文女声',
    rate: 1,
    note: '当前默认音色（已完成真实合成验收）',
  },
  {
    id: 'zh-female-calm',
    label: '女声·沉稳',
    provider: 'volcengine',
    providerLabel: '火山引擎 Seed-Audio 1.5',
    voiceName: '沉稳平和的中文女声',
    rate: 1.05,
    note: '已验证备选音色（多音色自由切换属 L2 能力）',
  },
];

export interface LastDeletedCourse {
  courseId: string;
  name: string;
  deletedAt: string;
}

export interface AppSettings {
  subject: string;
  privacyAck: boolean;
  privacyAckAt?: string;
  privacyAckSubject?: string;
  privacyAckVersion?: string;
  /** §8.3 第 5 条：默认启用 AI 讲解；关闭后学习页仅保留原页与练习 */
  aiExplainEnabled?: boolean;
  /** 当前音色 ID（默认 zh-female-warm） */
  voiceProfileId?: string;
  /** 最近一次软删课程（用于跳回课程列表后一键验证删除） */
  lastDeletedCourse?: LastDeletedCourse;
}

const SUBJECT_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/u;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function generateSubject(): string {
  const randomUuid = globalThis.crypto?.randomUUID;
  if (typeof randomUuid === 'function') {
    return `web_${randomUuid.call(globalThis.crypto).replace(/-/gu, '')}`;
  }
  const random = Math.random().toString(36).slice(2, 14);
  return `web_${Date.now().toString(36)}${random}`;
}

function writeSettings(settings: AppSettings): void {
  storage()?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}

function isKnownVoiceId(value: unknown): value is VoiceOption['id'] {
  return VOLCENGINE_VOICE_OPTIONS.some((option) => option.id === value);
}

export function readSettings(): AppSettings | null {
  const raw = storage()?.getItem(SETTINGS_STORAGE_KEY);
  if (raw === null || raw === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== 'object') return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record['subject'] !== 'string' || !SUBJECT_PATTERN.test(record['subject'])) {
      return null;
    }
    const settings: AppSettings = {
      subject: record['subject'],
      privacyAck: record['privacyAck'] === true,
    };
    if (typeof record['privacyAckAt'] === 'string') settings.privacyAckAt = record['privacyAckAt'];
    if (typeof record['privacyAckSubject'] === 'string') {
      settings.privacyAckSubject = record['privacyAckSubject'];
    }
    if (typeof record['privacyAckVersion'] === 'string') {
      settings.privacyAckVersion = record['privacyAckVersion'];
    }
    if (typeof record['aiExplainEnabled'] === 'boolean') {
      settings.aiExplainEnabled = record['aiExplainEnabled'];
    }
    if (isKnownVoiceId(record['voiceProfileId'])) {
      settings.voiceProfileId = record['voiceProfileId'];
    }
    const deleted = record['lastDeletedCourse'];
    if (deleted !== null && typeof deleted === 'object') {
      const delRec = deleted as Record<string, unknown>;
      if (
        typeof delRec['courseId'] === 'string' &&
        delRec['courseId'] !== '' &&
        typeof delRec['name'] === 'string' &&
        typeof delRec['deletedAt'] === 'string'
      ) {
        settings.lastDeletedCourse = {
          courseId: delRec['courseId'],
          name: delRec['name'],
          deletedAt: delRec['deletedAt'],
        };
      }
    }
    return settings;
  } catch {
    return null;
  }
}

export function getOrCreateSubject(): string {
  const existing = readSettings();
  if (existing !== null) return existing.subject;
  const subject = generateSubject();
  writeSettings({ subject, privacyAck: false });
  return subject;
}

export function setSubject(subject: string): AppSettings {
  if (!SUBJECT_PATTERN.test(subject)) {
    throw new Error('subject 必须匹配 [A-Za-z0-9._:-]{1,128}');
  }
  const prev = readSettings();
  const next: AppSettings = { ...(prev ?? { subject, privacyAck: false }), subject };
  writeSettings(next);
  return next;
}

export function hasPrivacyAck(subject: string = getOrCreateSubject()): boolean {
  const settings = readSettings();
  return (
    settings !== null &&
    settings.privacyAck &&
    settings.privacyAckSubject === subject &&
    settings.privacyAckVersion === PRIVACY_NOTICE_VERSION
  );
}

export function acknowledgePrivacy(now: Date = new Date()): AppSettings {
  const prev = readSettings();
  const subject = prev?.subject ?? getOrCreateSubject();
  const settings: AppSettings = {
    subject,
    privacyAck: true,
    privacyAckAt: now.toISOString(),
    privacyAckSubject: subject,
    privacyAckVersion: PRIVACY_NOTICE_VERSION,
    ...(prev?.aiExplainEnabled === undefined ? {} : { aiExplainEnabled: prev.aiExplainEnabled }),
    ...(prev?.voiceProfileId === undefined ? {} : { voiceProfileId: prev.voiceProfileId }),
    ...(prev?.lastDeletedCourse === undefined ? {} : { lastDeletedCourse: prev.lastDeletedCourse }),
  };
  writeSettings(settings);
  return settings;
}

export function isAiExplainEnabled(): boolean {
  return readSettings()?.aiExplainEnabled !== false;
}

export function setAiExplainEnabled(enabled: boolean): AppSettings {
  const prev = readSettings();
  const next: AppSettings = {
    ...(prev ?? { subject: getOrCreateSubject(), privacyAck: false }),
    aiExplainEnabled: enabled,
  };
  writeSettings(next);
  return next;
}

export function getVoiceProfileId(): VoiceOption['id'] {
  const raw = readSettings()?.voiceProfileId;
  return isKnownVoiceId(raw) ? raw : DEFAULT_VOICE_PROFILE_ID;
}

export function setVoiceProfileId(voiceProfileId: string): AppSettings {
  if (!isKnownVoiceId(voiceProfileId)) {
    throw new Error(`不支持的音色：${voiceProfileId}`);
  }
  const prev = readSettings();
  const next: AppSettings = {
    ...(prev ?? { subject: getOrCreateSubject(), privacyAck: false }),
    voiceProfileId,
  };
  writeSettings(next);
  return next;
}

export function recordDeletedCourse(entry: LastDeletedCourse): AppSettings {
  const prev = readSettings();
  const next: AppSettings = {
    ...(prev ?? { subject: getOrCreateSubject(), privacyAck: false }),
    lastDeletedCourse: entry,
  };
  writeSettings(next);
  return next;
}

export function getLastDeletedCourse(): LastDeletedCourse | null {
  return readSettings()?.lastDeletedCourse ?? null;
}

export function clearLastDeletedCourse(): void {
  const prev = readSettings();
  if (prev === null || prev.lastDeletedCourse === undefined) return;
  const next = { ...prev };
  delete next.lastDeletedCourse;
  writeSettings(next);
}
