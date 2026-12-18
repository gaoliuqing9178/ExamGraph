<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import type { IngestRequest } from '../api/client.js';
import { getApiClient } from '../api/client.js';
import type { UploadFileItem } from '../components/UploadDropzone.vue';
import UploadDropzone from '../components/UploadDropzone.vue';
import { checkUploadFile } from '../lib/uploads.js';
import {
  PRIVACY_NOTICE_TEXT,
  acknowledgePrivacy,
  hasPrivacyAck,
} from '../settings.js';
import { useUiStore } from '../stores/ui.js';

interface RejectedFile {
  id: number;
  name: string;
  message: string;
}

const router = useRouter();
const ui = useUiStore();

const courseName = ref('');
const examsText = ref('');
const scopeText = ref('');
const homeworkText = ref('');
const licenseAck = ref(false);
const files = ref<UploadFileItem[]>([]);
const rejected = ref<RejectedFile[]>([]);
const formError = ref('');
const submitting = ref(false);
const modalOpen = ref(false);
const privacyChecked = ref(false);
const courseId = ref<string | null>(null);
const ingested = ref(false);

let fileSeq = 0;
let rejectSeq = 0;

const canConfirmPrivacy = computed(() => privacyChecked.value);

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function addFiles(incoming: File[]): void {
  if (submitting.value) return;
  const accepted: UploadFileItem[] = [];
  for (const file of incoming) {
    const check = checkUploadFile({ name: file.name, size: file.size });
    if (!check.ok) {
      rejectSeq += 1;
      rejected.value = [
        ...rejected.value,
        { id: rejectSeq, name: file.name, message: check.message },
      ];
      ui.pushToast(check.message, 'error');
      continue;
    }
    fileSeq += 1;
    accepted.push({
      id: `f_${fileSeq}`,
      file,
      name: file.name,
      size: file.size,
      kind: check.kind,
      status: 'pending',
      progress: 0,
    });
  }
  if (accepted.length > 0) files.value = [...files.value, ...accepted];
}

function removeFile(id: string): void {
  if (submitting.value) return;
  files.value = files.value.filter((item) => item.id !== id);
}

function buildIngestInputs(): IngestRequest {
  const exams = examsText.value.trim();
  const scope = scopeText.value.trim();
  const homework = homeworkText.value.trim();
  return {
    ...(exams === '' ? {} : { examsText: exams }),
    ...(scope === '' ? {} : { scopeText: scope }),
    ...(homework === '' ? {} : { homeworkText: homework }),
  };
}

async function uploadOne(item: UploadFileItem): Promise<boolean> {
  if (courseId.value === null) return false;
  item.status = 'uploading';
  item.progress = 0;
  delete item.error;
  try {
    const result = await getApiClient().uploadDocument(courseId.value, item.file, item.kind, {
      onProgress: (ratio) => {
        item.progress = Math.min(100, Math.max(0, Math.round(ratio * 100)));
      },
    });
    item.status = 'success';
    item.progress = 100;
    item.docId = result.docId;
    return true;
  } catch (error) {
    item.status = 'error';
    item.error = errorMessage(error);
    return false;
  }
}

async function finishIngest(): Promise<void> {
  if (courseId.value === null || ingested.value) return;
  const result = await getApiClient().ingestCourse(courseId.value, buildIngestInputs());
  ingested.value = true;
  await router.push({
    name: 'import',
    params: { id: courseId.value, jobId: result.jobId },
  });
}

async function startUpload(): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  formError.value = '';
  try {
    if (courseId.value === null) {
      const created = await getApiClient().createCourse({
        name: courseName.value.trim(),
        licenseAck: true,
      });
      courseId.value = created.courseId;
    }
    for (const item of files.value) {
      if (item.status === 'success' || item.status === 'uploading') continue;
      await uploadOne(item);
    }
    if (files.value.length > 0 && files.value.every((item) => item.status === 'success')) {
      await finishIngest();
    }
  } catch (error) {
    formError.value = errorMessage(error);
  } finally {
    submitting.value = false;
  }
}

async function retryFile(id: string): Promise<void> {
  if (submitting.value) return;
  const item = files.value.find((entry) => entry.id === id);
  if (item === undefined) return;
  if (courseId.value === null) {
    await startUpload();
    return;
  }
  submitting.value = true;
  formError.value = '';
  try {
    await uploadOne(item);
    if (files.value.length > 0 && files.value.every((entry) => entry.status === 'success')) {
      await finishIngest();
    }
  } catch (error) {
    formError.value = errorMessage(error);
  } finally {
    submitting.value = false;
  }
}

async function handleSubmit(): Promise<void> {
  if (submitting.value) return;
  formError.value = '';
  if (courseName.value.trim() === '') {
    formError.value = '请输入课程名';
    return;
  }
  if (files.value.length === 0) {
    formError.value = '请先选择要上传的 PPTX 或 PDF 文件';
    return;
  }
  if (!licenseAck.value) {
    formError.value = '请勾选许可确认后再上传';
    return;
  }
  if (!hasPrivacyAck()) {
    privacyChecked.value = false;
    modalOpen.value = true;
    return;
  }
  await startUpload();
}

function cancelPrivacy(): void {
  modalOpen.value = false;
  privacyChecked.value = false;
}

async function confirmPrivacy(): Promise<void> {
  if (!canConfirmPrivacy.value) return;
  acknowledgePrivacy();
  modalOpen.value = false;
  privacyChecked.value = false;
  await startUpload();
}
</script>

<template>
  <section class="course-new" data-testid="route-view" data-route="new-course">
    <h1>创建课程</h1>
    <p class="lead">
      上传你的课件（PPTX / PDF 可混合多选），可选粘贴真题、范围与作业，我们会据此生成学习图谱与计划。
    </p>

    <form class="upload-form" novalidate @submit.prevent="handleSubmit">
      <label class="field">
        <span>课程名</span>
        <input
          v-model="courseName"
          type="text"
          maxlength="200"
          placeholder="例如：计算机网络期末复习"
          data-testid="course-name"
        />
      </label>

      <UploadDropzone
        :files="files"
        :disabled="submitting"
        @add="addFiles"
        @remove="removeFile"
        @retry="retryFile"
      />

      <ul v-if="rejected.length > 0" class="rejected" data-testid="file-errors">
        <li v-for="item in rejected" :key="item.id">{{ item.message }}</li>
      </ul>

      <div class="optional-texts">
        <label class="field">
          <span>真题文本（可选）</span>
          <textarea
            v-model="examsText"
            rows="2"
            placeholder="可粘贴历年真题题干或考点"
            data-testid="exams-text"
          />
        </label>
        <label class="field">
          <span>考试范围（可选）</span>
          <textarea
            v-model="scopeText"
            rows="2"
            placeholder="例如：第 1–4 章全部；重点：CIDR 子网划分；不考：第 7 章"
            data-testid="scope-text"
          />
        </label>
        <label class="field">
          <span>作业 / 习题（可选）</span>
          <textarea
            v-model="homeworkText"
            rows="2"
            placeholder="可粘贴作业题或习题清单"
            data-testid="homework-text"
          />
        </label>
      </div>

      <label class="license-ack">
        <input v-model="licenseAck" type="checkbox" data-testid="license-ack" />
        <span>我确认拥有这些课件的使用权，并同意上传后仅用于本人学习（许可确认）</span>
      </label>

      <p v-if="formError !== ''" class="form-error" role="alert" data-testid="form-error">
        {{ formError }}
      </p>

      <div class="form-actions">
        <button type="submit" :disabled="submitting" data-testid="submit-upload">
          {{ submitting ? '上传中…' : '开始上传并导入' }}
        </button>
        <span v-if="submitting" class="submit-status" data-testid="submit-status">
          正在上传并创建课程，请稍候…
        </span>
      </div>
    </form>

    <div
      v-if="modalOpen"
      class="modal-backdrop"
      data-testid="privacy-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-modal-title"
    >
      <div class="modal-card">
        <h2 id="privacy-modal-title">上传前隐私告知</h2>
        <p class="notice-text" data-testid="privacy-notice-text">{{ PRIVACY_NOTICE_TEXT }}</p>
        <ul class="notice-list">
          <li>会发送到 AI 服务的只有抽取出的文字与部分图片；原始文件不出服务端存储。</li>
          <li>课件仅你可见，不进入公共索引、不用于训练、不做跨用户推荐。</li>
          <li>你可以随时在设置页删除课程，24 小时内物理清除。</li>
        </ul>
        <label class="privacy-check">
          <input v-model="privacyChecked" type="checkbox" data-testid="privacy-ack-checkbox" />
          <span>我已阅读并同意上述告知</span>
        </label>
        <div class="modal-actions">
          <button type="button" data-testid="privacy-cancel" @click="cancelPrivacy">取消</button>
          <button
            type="button"
            class="primary"
            :disabled="!canConfirmPrivacy"
            data-testid="privacy-confirm"
            @click="confirmPrivacy"
          >
            确认并上传
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.course-new {
  max-width: 44rem;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.lead {
  color: #475467;
  margin-top: 0;
}
.upload-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-weight: 600;
}
.field input,
.field textarea {
  font: inherit;
  font-weight: 400;
  padding: 8px 10px;
  border: 1px solid #d0d5dd;
  border-radius: 8px;
  resize: vertical;
}
.optional-texts {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.license-ack,
.privacy-check {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  font-size: 14px;
}
.rejected {
  margin: 0;
  padding-left: 20px;
  color: #d92d20;
  font-size: 13px;
}
.form-error {
  color: #d92d20;
  margin: 0;
}
.form-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.form-actions button,
.modal-actions button {
  font: inherit;
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid #d0d5dd;
  background: #fff;
  cursor: pointer;
}
.form-actions button:disabled,
.modal-actions button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.modal-actions .primary {
  background: #2f6fed;
  border-color: #2f6fed;
  color: #fff;
}
.submit-status {
  color: #475467;
  font-size: 13px;
}
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgb(16 24 40 / 45%);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 100;
}
.modal-card {
  width: min(32rem, 100%);
  background: #fff;
  border-radius: 12px;
  padding: 20px 24px;
  box-shadow: 0 12px 32px rgb(16 24 40 / 24%);
}
.modal-card h2 {
  margin-top: 0;
  font-size: 18px;
}
.notice-text {
  font-weight: 600;
  line-height: 1.6;
}
.notice-list {
  color: #475467;
  font-size: 13px;
  line-height: 1.6;
  padding-left: 20px;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 16px;
}
</style>
