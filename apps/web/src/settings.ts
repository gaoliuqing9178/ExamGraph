/**
 * 客户端 settings 持久化（WEB-02）：隐私告知授权与本地账号 subject。
 *
 * - 存储于 localStorage `examgraph.settings.v1`；
 * - subject 用于 API-01 的 `Authorization: Bearer <subject>`，首次打开生成并固定；
 * - 隐私授权按账号（subject）隔离，新账号首次上传前仍会弹出告知。
 */
export const SETTINGS_STORAGE_KEY = 'examgraph.settings.v1';
export const PRIVACY_NOTICE_VERSION = 'v1';
export const PRIVACY_NOTICE_TEXT =
  '解析需要把课件中的文字与部分图片发送至 AI 服务（不用于训练）；你的课件仅你可见，可随时删除。';

export interface AppSettings {
  subject: string;
  privacyAck: boolean;
  privacyAckAt?: string;
  privacyAckSubject?: string;
  privacyAckVersion?: string;
  /** §8.3 第 5 条：默认启用 AI 讲解；关闭后学习页仅保留原页与练习 */
  aiExplainEnabled?: boolean;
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
