<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';

import {
  getApiClient,
  type CourseDeletionVerifyResponse,
} from '../api/client.js';
import { buildAudioStreamUrl } from '../lib/listen.js';
import {
  PRIVACY_NOTICE_TEXT,
  VOLCENGINE_VOICE_OPTIONS,
  getLastDeletedCourse,
  getVoiceProfileId,
  isAiExplainEnabled,
  recordDeletedCourse,
  setAiExplainEnabled,
} from '../settings.js';
import { useUiStore } from '../stores/ui.js';

const route = useRoute();
const router = useRouter();
const ui = useUiStore();

const courseId = computed(() => String(route.params.id ?? ''));
const courseName = ref('');
const firstNodeId = ref<string | null>(null);
const courseNodeIds = ref<string[]>([]);

const aiExplainEnabled = ref(isAiExplainEnabled());
const savedMessage = ref('');
const currentVoiceId = ref(getVoiceProfileId());

const previewing = ref(false);
const previewStatus = ref('');
const previewObjectUrl = ref<string | null>(null);
const previewAudioEl = ref<HTMLAudioElement | null>(null);
const previewLearnLink = computed(() =>
  firstNodeId.value !== null && courseId.value !== ''
    ? `/c/${encodeURIComponent(courseId.value)}/learn/${encodeURIComponent(firstNodeId.value)}`
    : null,
);

const exporting = ref(false);
const exportStatus = ref('');
const exportError = ref('');

const deleteDialogOpen = ref(false);
const deleting = ref(false);
const deleteError = ref('');

const verifying = ref(false);
const verifyError = ref('');
const verifyResult = ref<CourseDeletionVerifyResponse | null>(null);

const privacyPanelOpen = ref(false);

const currentVoice = computed(
  () =>
    VOLCENGINE_VOICE_OPTIONS.find((item) => item.id === currentVoiceId.value) ??
    VOLCENGINE_VOICE_OPTIONS[0]!,
);

const verifyTargetCourseId = computed(() => {
  if (courseId.value !== '') return courseId.value;
  return getLastDeletedCourse()?.courseId ?? '';
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function revokePreviewUrl(): void {
  if (previewObjectUrl.value !== null) {
    URL.revokeObjectURL(previewObjectUrl.value);
    previewObjectUrl.value = null;
  }
}

function handleToggleAiExplain(event: Event): void {
  const checked = (event.target as HTMLInputElement).checked;
  aiExplainEnabled.value = checked;
  setAiExplainEnabled(checked);
  savedMessage.value = checked ? '已启用 AI 讲解' : '已关闭 AI 讲解（学习页仅保留原页与练习）';
}

async function loadCourseContext(): Promise<void> {
  if (courseId.value === '') return;
  let client;
  try {
    client = getApiClient();
  } catch {
    return;
  }
  try {
    const [listRes, graphRes] = await Promise.all([
      client.listCourses().catch(() => ({ courses: [] })),
      client.getGraph(courseId.value).catch(() => null),
    ]);
    const matched = listRes.courses.find((item) => item.id === courseId.value);
    courseName.value = matched?.name ?? graphRes?.name ?? courseId.value;
    if (graphRes !== null && graphRes.nodes.length > 0) {
      courseNodeIds.value = graphRes.nodes.map((node) => node.id);
      firstNodeId.value = graphRes.nodes[0]?.id ?? null;
    }
  } catch {
    // 非阻塞：上下文读取失败不影响设置页其余功能
  }
}

async function handleVoicePreview(): Promise<void> {
  if (previewing.value) {
    previewAudioEl.value?.pause();
    previewing.value = false;
    previewStatus.value = '已停止试听。';
    return;
  }
  previewStatus.value = '';
  revokePreviewUrl();

  if (courseId.value === '' || courseNodeIds.value.length === 0) {
    previewStatus.value =
      '当前课程暂无已就绪的语音样本，可前往听讲页按需生成后再试听。';
    return;
  }

  let client;
  try {
    client = getApiClient();
  } catch {
    previewStatus.value = 'API 客户端未初始化，暂无法试听。';
    return;
  }

  previewing.value = true;
  previewStatus.value = '正在查找本课程已就绪音频…';
  try {
    let readyNodeId: string | null = null;
    // 最多探查前 5 个节点，避免触发限流
    for (const candidateNodeId of courseNodeIds.value.slice(0, 5)) {
      const res = await client.getAudio(courseId.value, candidateNodeId);
      if (res.status === 'ready') {
        readyNodeId = candidateNodeId;
        break;
      }
    }
    if (readyNodeId === null) {
      previewing.value = false;
      previewStatus.value =
        '当前课程暂无已就绪的语音样本，可前往听讲页按需生成后再试听。';
      return;
    }
    const fetched = await client.fetchAuthenticatedBlob(
      buildAudioStreamUrl(courseId.value, readyNodeId),
      { silentError: true },
    );
    const url = URL.createObjectURL(fetched.blob);
    previewObjectUrl.value = url;
    const el = previewAudioEl.value;
    if (el !== null) {
      el.src = url;
      const playPromise = el.play();
      if (playPromise !== undefined && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          previewing.value = false;
          previewStatus.value = '浏览器阻止了自动播放，请再次点击试听。';
        });
      }
    }
    previewStatus.value = `正在试听本课程已就绪音频（节点 ${readyNodeId}，音色：${currentVoice.value.label}）。`;
  } catch (error) {
    previewing.value = false;
    previewStatus.value = `试听失败：${errorMessage(error)}`;
  }
}

async function handleExport(): Promise<void> {
  if (exporting.value) return;
  exporting.value = true;
  exportStatus.value = '';
  exportError.value = '';
  try {
    const client = getApiClient();
    const result = await client.exportAll();
    const filename =
      result.filename ?? `examgraph-export-${new Date().toISOString().slice(0, 10)}.zip`;
    const url = URL.createObjectURL(result.blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    } finally {
      URL.revokeObjectURL(url);
    }
    exportStatus.value = `已开始导出：${filename}`;
    ui.pushToast(`已导出 ${filename}`, 'success');
  } catch (error) {
    exportError.value = `导出失败：${errorMessage(error)}`;
  } finally {
    exporting.value = false;
  }
}

function openDeleteDialog(): void {
  deleteError.value = '';
  deleteDialogOpen.value = true;
}

function closeDeleteDialog(): void {
  if (deleting.value) return;
  deleteDialogOpen.value = false;
}

async function confirmDeleteCourse(): Promise<void> {
  if (deleting.value || courseId.value === '') return;
  deleting.value = true;
  deleteError.value = '';
  try {
    const client = getApiClient();
    const targetId = courseId.value;
    const label = courseName.value !== '' ? courseName.value : targetId;
    await client.deleteCourse(targetId);
    recordDeletedCourse({
      courseId: targetId,
      name: label,
      deletedAt: new Date().toISOString(),
    });
    deleteDialogOpen.value = false;
    ui.pushToast(`已提交删除「${label}」，24 小时内物理清除`, 'info');
    await router.push('/');
  } catch (error) {
    deleteError.value = `删除失败：${errorMessage(error)}`;
  } finally {
    deleting.value = false;
  }
}

async function handleVerifyDeletion(): Promise<void> {
  const targetId = verifyTargetCourseId.value;
  if (verifying.value || targetId === '') return;
  verifying.value = true;
  verifyError.value = '';
  try {
    verifyResult.value = await getApiClient().verifyCourseDeletion(targetId);
  } catch (error) {
    verifyResult.value = null;
    verifyError.value = `验证删除失败：${errorMessage(error)}`;
  } finally {
    verifying.value = false;
  }
}

function handleDialogKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && deleteDialogOpen.value) {
    closeDeleteDialog();
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleDialogKeydown);
  void loadCourseContext();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleDialogKeydown);
  previewAudioEl.value?.pause();
  revokePreviewUrl();
});
</script>

<template>
  <section class="settings-page" :data-course-id="courseId">
    <header>
      <h1>设置</h1>
      <p class="lead">
        隐私、导出、删除、语音音色与界面偏好。
        <span v-if="courseName !== ''">（当前课程：{{ courseName }}）</span>
      </p>
    </header>

    <section class="settings-card" aria-labelledby="ai-explain-title">
      <h2 id="ai-explain-title">AI 讲解</h2>
      <label class="toggle-row">
        <input
          type="checkbox"
          data-testid="toggle-ai-explain"
          :checked="aiExplainEnabled"
          @change="handleToggleAiExplain"
        />
        <span>启用 AI 讲解（关闭后学习页仅保留原页与练习）</span>
      </label>
      <p v-if="savedMessage !== ''" class="saved" role="status" data-testid="settings-saved">
        {{ savedMessage }}
      </p>
    </section>

    <section class="settings-card" aria-labelledby="voice-title">
      <h2 id="voice-title">语音音色与试听</h2>
      <audio
        ref="previewAudioEl"
        class="sr-only"
        @ended="previewing = false"
        @pause="previewing = false"
      />
      <div class="voice-current" data-testid="voice-current">
        <strong>当前音色：</strong>{{ currentVoice.label }}
        <span class="badge">{{ currentVoice.providerLabel }}</span>
        <span class="muted">（{{ currentVoice.voiceName }}，默认语速 {{ currentVoice.rate }}×）</span>
      </div>

      <div class="voice-actions">
        <button
          type="button"
          class="btn"
          data-testid="voice-preview-btn"
          @click="handleVoicePreview"
        >
          {{ previewing ? '停止试听' : '试听当前音色' }}
        </button>
        <RouterLink
          v-if="previewLearnLink !== null"
          :to="previewLearnLink"
          class="inline-link"
          data-testid="voice-preview-learn-link"
        >
          前往听讲页生成或播放
        </RouterLink>
      </div>
      <p
        v-if="previewStatus !== ''"
        class="hint-line"
        role="status"
        data-testid="voice-preview-status"
      >
        {{ previewStatus }}
      </p>

      <ul class="voice-catalog" data-testid="voice-catalog">
        <li v-for="option in VOLCENGINE_VOICE_OPTIONS" :key="option.id">
          <strong>{{ option.label }}</strong>（<code>{{ option.id }}</code>）— {{ option.note }}
        </li>
        <li>
          <strong>Azure 神经语音</strong> — 延后未接入（当前仅展示已验证的火山引擎音色）。
        </li>
      </ul>
    </section>

    <section class="settings-card" aria-labelledby="data-title">
      <h2 id="data-title">数据导出与删除</h2>
      <p class="muted">
        导出仅包含你本人未删除的课程数据（ZIP）。删除课程会立即撤销访问权限，并在 24 小时内物理清除数据库行与对象存储文件（其他课程仍引用的共享音频予以保留）。
      </p>
      <div class="action-row">
        <button
          type="button"
          class="btn primary"
          :disabled="exporting"
          data-testid="btn-export"
          @click="handleExport"
        >
          {{ exporting ? '正在导出…' : '导出全部数据' }}
        </button>
        <button
          type="button"
          class="btn danger"
          :disabled="deleting || courseId === ''"
          data-testid="btn-delete-course"
          @click="openDeleteDialog"
        >
          删除当前课程
        </button>
        <button
          type="button"
          class="btn"
          :disabled="verifying || verifyTargetCourseId === ''"
          data-testid="btn-verify-deletion"
          @click="handleVerifyDeletion"
        >
          {{ verifying ? '核验中…' : '验证删除' }}
        </button>
      </div>

      <p v-if="exportStatus !== ''" class="saved" role="status" data-testid="export-status">
        {{ exportStatus }}
      </p>
      <p v-if="exportError !== ''" class="error-line" role="alert">{{ exportError }}</p>
      <p v-if="verifyError !== ''" class="error-line" role="alert">{{ verifyError }}</p>

      <div
        v-if="verifyResult !== null"
        class="verify-box"
        role="status"
        data-testid="deletion-verify-result"
      >
        <p class="verify-summary">
          <strong>课程：</strong><code>{{ verifyResult.courseId }}</code>
          · <strong>状态：</strong>{{ verifyResult.status }}
          · <strong>allClear：</strong>
          <span :class="verifyResult.allClear ? 'ok-pill' : 'warn-pill'">
            {{ verifyResult.allClear ? 'true（全部清除）' : 'false' }}
          </span>
          · <strong>保留共享音频：</strong>{{ verifyResult.sharedAudioPreserved }}
        </p>
        <p v-if="verifyResult.purgeAfter" class="muted">
          硬删截止时间：{{ verifyResult.purgeAfter }}
          <span v-if="verifyResult.purgedAt"> · 实际清除：{{ verifyResult.purgedAt }}</span>
        </p>
        <dl class="residual-grid">
          <template v-for="(count, key) in verifyResult.residuals" :key="key">
            <dt>{{ key }}</dt>
            <dd :class="{ nonzero: count !== 0 }">{{ count }}</dd>
          </template>
        </dl>
      </div>
    </section>

    <section class="settings-card" aria-labelledby="privacy-title">
      <h2 id="privacy-title">隐私说明与第三方供应商</h2>
      <p class="muted">{{ PRIVACY_NOTICE_TEXT }}</p>
      <button
        type="button"
        class="btn"
        :aria-expanded="privacyPanelOpen"
        data-testid="open-privacy-panel"
        @click="privacyPanelOpen = !privacyPanelOpen"
      >
        {{ privacyPanelOpen ? '收起隐私说明与供应商清单' : '查看隐私说明与第三方供应商清单' }}
      </button>

      <article
        v-if="privacyPanelOpen"
        class="privacy-panel"
        aria-label="隐私说明与第三方供应商清单"
        data-testid="privacy-panel"
      >
        <h3>数据边界（§8.2 / D6）</h3>
        <ul>
          <li>默认私有并启用 Postgres 行级安全（RLS）按账号隔离；原始课件文件永远不出服务端存储。</li>
          <li>软删后立即撤销本人与他方的访问（含签名 URL 与 SSE），24 小时内由周期调度器完成物理硬删。</li>
          <li>删除核验接口（<code>/courses/:id/deletion-verify</code>、<code>/account/deletion-verify</code>）可在墓碑保留期内返回各类资产残留计数。</li>
          <li>服务日志通过 pino <code>redact</code> 脱敏，不打印课件原文、真题文本或用户输入。</li>
        </ul>

        <h3>第三方供应商清单</h3>
        <ul>
          <li>
            <strong>阿里云 DashScope</strong>：抽取文本与部分图片的多模态解析与讲义/关系生成（如 <code>qwen3.8-flash</code>、<code>qwen3-vl-plus</code>）；按零训练/最小化外发原则调用。
          </li>
          <li>
            <strong>火山引擎（火山方舟 Ark）</strong>：语音合成（<code>doubao-seed-audio-1-5-261128</code>，输出 MP3 与逐字时间戳），仅发送派生口播稿文本。
          </li>
          <li>
            <strong>Azure Speech</strong>：延后未接入。
          </li>
        </ul>
        <p class="muted">完整声明与墓碑保留 / 注销核验说明见仓库文档 <code>docs/privacy.md</code>。</p>
      </article>
    </section>

    <div
      v-if="deleteDialogOpen"
      class="dialog-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-dialog-title"
      data-testid="delete-confirm-dialog"
    >
      <div class="dialog-card">
        <h3 id="delete-dialog-title">确认删除当前课程？</h3>
        <p>
          将删除课程「<strong>{{ courseName || courseId }}</strong>」及其文档、讲义、练习与学习记录。
          访问权限会立即撤销，并在 24 小时内物理清除。
        </p>
        <p v-if="deleteError !== ''" class="error-line" role="alert">{{ deleteError }}</p>
        <div class="dialog-actions">
          <button
            type="button"
            class="btn"
            :disabled="deleting"
            data-testid="btn-delete-cancel"
            @click="closeDeleteDialog"
          >
            取消
          </button>
          <button
            type="button"
            class="btn danger"
            :disabled="deleting"
            data-testid="btn-delete-confirm"
            @click="confirmDeleteCourse"
          >
            {{ deleting ? '删除中…' : '确认删除' }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.settings-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  color: #0f172a;
}
.settings-page h1 {
  margin: 0 0 4px;
}
.lead {
  margin: 0;
  color: #475467;
  font-size: 14px;
}
.settings-card {
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 16px;
  background: #ffffff;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.settings-card h2 {
  margin: 0;
  font-size: 16px;
}
.toggle-row {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 14px;
}
.voice-current {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}
.badge {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #dbeafe;
  color: #1e3a8a;
  font-weight: 600;
}
.voice-actions,
.action-row,
.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.btn {
  border: 1px solid #94a3b8;
  border-radius: 8px;
  background: #ffffff;
  color: #1e293b;
  padding: 7px 14px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.btn.primary {
  border-color: #1d4ed8;
  background: #1d4ed8;
  color: #ffffff;
}
.btn.danger {
  border-color: #b91c1c;
  background: #b91c1c;
  color: #ffffff;
}
.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.btn:focus-visible,
.inline-link:focus-visible {
  outline: 2px solid #1d4ed8;
  outline-offset: 2px;
}
.inline-link {
  color: #1d4ed8;
  font-size: 13px;
  text-decoration: none;
}
.voice-catalog {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  color: #334155;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.muted {
  margin: 0;
  color: #475467;
  font-size: 13px;
}
.hint-line {
  margin: 0;
  color: #1e3a8a;
  font-size: 13px;
}
.saved {
  margin: 0;
  color: #166534;
  font-size: 13px;
  font-weight: 500;
}
.error-line {
  margin: 0;
  color: #991b1b;
  font-size: 13px;
}
.verify-box {
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 12px;
  background: #f8fafc;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.verify-summary {
  margin: 0;
  font-size: 13px;
}
.ok-pill {
  border-radius: 999px;
  padding: 1px 8px;
  background: #dcfce7;
  color: #166534;
  font-weight: 600;
}
.warn-pill {
  border-radius: 999px;
  padding: 1px 8px;
  background: #fef3c7;
  color: #92400e;
  font-weight: 600;
}
.residual-grid {
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 4px 12px;
  font-size: 12px;
}
.residual-grid dt {
  color: #475467;
}
.residual-grid dd {
  margin: 0;
  font-weight: 600;
  color: #166534;
}
.residual-grid dd.nonzero {
  color: #991b1b;
}
.privacy-panel {
  border: 1px solid #bfdbfe;
  border-radius: 8px;
  padding: 12px 14px;
  background: #f8fafc;
  font-size: 13px;
  color: #1e293b;
}
.privacy-panel h3 {
  margin: 8px 0 6px;
  font-size: 14px;
}
.privacy-panel h3:first-child {
  margin-top: 0;
}
.privacy-panel ul {
  margin: 0 0 8px;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.dialog-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 1000;
}
.dialog-card {
  width: 100%;
  max-width: 440px;
  background: #ffffff;
  border-radius: 12px;
  border: 1px solid #cbd5e1;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.dialog-card h3 {
  margin: 0;
  font-size: 17px;
}
.dialog-card p {
  margin: 0;
  font-size: 14px;
  color: #334155;
}
.dialog-actions {
  justify-content: flex-end;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
