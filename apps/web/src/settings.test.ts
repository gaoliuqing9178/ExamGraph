import { beforeEach, describe, expect, it } from 'vitest';

import {
  DEFAULT_VOICE_PROFILE_ID,
  PRIVACY_NOTICE_TEXT,
  PRIVACY_NOTICE_VERSION,
  SETTINGS_STORAGE_KEY,
  acknowledgePrivacy,
  clearLastDeletedCourse,
  getLastDeletedCourse,
  getOrCreateSubject,
  getVoiceProfileId,
  hasPrivacyAck,
  readSettings,
  recordDeletedCourse,
  setAiExplainEnabled,
  setSubject,
  setVoiceProfileId,
} from './settings.js';

beforeEach(() => {
  window.localStorage.clear();
});

describe('客户端 settings（隐私告知授权与账号 subject）', () => {
  it('首次读取生成稳定 subject 并写入 localStorage', () => {
    const first = getOrCreateSubject();
    expect(first).toMatch(/^[A-Za-z0-9._:-]{1,128}$/u);
    expect(getOrCreateSubject()).toBe(first);
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw ?? '{}')).toMatchObject({ subject: first });
  });

  it('可切换账号 subject；隐私授权按账号隔离', () => {
    setSubject('qa_user_a');
    expect(hasPrivacyAck()).toBe(false);
    acknowledgePrivacy(new Date('2026-12-18T10:00:00.000Z'));
    expect(hasPrivacyAck()).toBe(true);
    expect(readSettings()).toMatchObject({
      subject: 'qa_user_a',
      privacyAck: true,
      privacyAckSubject: 'qa_user_a',
      privacyAckAt: '2026-12-18T10:00:00.000Z',
      privacyAckVersion: PRIVACY_NOTICE_VERSION,
    });

    // 新账号（新 subject）首次上传前仍须重新告知
    setSubject('qa_user_b');
    expect(hasPrivacyAck()).toBe(false);
  });

  it('告知文本包含文字/部分图片外发、私有与可删除说明', () => {
    expect(PRIVACY_NOTICE_TEXT).toContain('文字与部分图片');
    expect(PRIVACY_NOTICE_TEXT).toContain('不用于训练');
    expect(PRIVACY_NOTICE_TEXT).toContain('仅你可见');
    expect(PRIVACY_NOTICE_TEXT).toContain('可随时删除');
  });

  it('损坏的 localStorage JSON 不导致崩溃', () => {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, '{bad json');
    expect(() => readSettings()).not.toThrow();
    expect(getOrCreateSubject()).toMatch(/^[A-Za-z0-9._:-]{1,128}$/u);
  });

  it('WEB-12/WEB-16：音色偏好与最近删除课程可持久化并在隐私确认/AI 开关更新时保留', () => {
    expect(getVoiceProfileId()).toBe(DEFAULT_VOICE_PROFILE_ID);
    setVoiceProfileId('zh-female-calm');
    recordDeletedCourse({
      courseId: 'c_del_1',
      name: '已删课程',
      deletedAt: '2026-12-25T10:00:00.000Z',
    });
    acknowledgePrivacy(new Date('2026-12-25T10:01:00.000Z'));
    setAiExplainEnabled(false);

    expect(getVoiceProfileId()).toBe('zh-female-calm');
    expect(getLastDeletedCourse()).toEqual({
      courseId: 'c_del_1',
      name: '已删课程',
      deletedAt: '2026-12-25T10:00:00.000Z',
    });
    expect(() => setVoiceProfileId('azure-not-supported')).toThrow(/不支持的音色/u);

    clearLastDeletedCourse();
    expect(getLastDeletedCourse()).toBeNull();
  });
});
