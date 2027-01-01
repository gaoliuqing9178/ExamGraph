<script setup lang="ts">
import { SCHEMA_VERSION } from '@examgraph/schema';
import { onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';

import type { CourseDeletionVerifyResponse, CourseSummary } from '../api/client.js';
import { getApiClient } from '../api/client.js';
import {
  clearLastDeletedCourse,
  getLastDeletedCourse,
  type LastDeletedCourse,
} from '../settings.js';

const courses = ref<CourseSummary[]>([]);
const loading = ref(false);
const loadError = ref('');
const lastDeleted = ref<LastDeletedCourse | null>(null);
const verifyingDeleted = ref(false);
const deletedVerifyResult = ref<CourseDeletionVerifyResponse | null>(null);
const deletedVerifyError = ref('');

const STATUS_LABELS: Record<string, string> = {
  parsing: '解析中',
  ready: '已就绪',
  failed: '失败',
};

/** API-01 列表契约只返回课程状态；进度环按状态映射（解析中 50%，就绪 100%，失败 0%）。 */
const STATUS_PROGRESS: Record<string, number> = {
  parsing: 50,
  ready: 100,
  failed: 0,
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function statusProgress(status: string): number {
  return STATUS_PROGRESS[status] ?? 0;
}

async function loadCourses(): Promise<void> {
  let client;
  try {
    client = getApiClient();
  } catch {
    return;
  }
  loading.value = true;
  loadError.value = '';
  try {
    const response = await client.listCourses();
    courses.value = response.courses;
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : String(error);
  } finally {
    loading.value = false;
  }
}

async function handleVerifyLastDeleted(): Promise<void> {
  if (lastDeleted.value === null || verifyingDeleted.value) return;
  verifyingDeleted.value = true;
  deletedVerifyError.value = '';
  try {
    deletedVerifyResult.value = await getApiClient().verifyCourseDeletion(
      lastDeleted.value.courseId,
    );
  } catch (error) {
    deletedVerifyResult.value = null;
    deletedVerifyError.value = error instanceof Error ? error.message : String(error);
  } finally {
    verifyingDeleted.value = false;
  }
}

function handleDismissDeleted(): void {
  clearLastDeletedCourse();
  lastDeleted.value = null;
  deletedVerifyResult.value = null;
  deletedVerifyError.value = '';
}

onMounted(() => {
  lastDeleted.value = getLastDeletedCourse();
  void loadCourses();
});
</script>

<template>
  <main class="home" data-testid="route-view" data-route="home">
    <header class="home-header">
      <div>
        <h1>考图急救站</h1>
        <p class="lead">考前 24–72 小时：先学什么、怎么串起来学、可以暂缓什么</p>
      </div>
      <RouterLink to="/new" class="new-course" data-testid="new-course-link">
        新建课程
      </RouterLink>
    </header>

    <p class="meta">共享契约版本：v{{ SCHEMA_VERSION }}</p>

    <aside
      v-if="lastDeleted !== null"
      class="deleted-banner"
      role="status"
      data-testid="deleted-course-banner"
    >
      <div class="deleted-banner-head">
        <span>
          已提交删除「<strong>{{ lastDeleted.name }}</strong>」（<code>{{ lastDeleted.courseId }}</code>），24 小时内物理清除。
        </span>
        <div class="deleted-banner-actions">
          <button
            type="button"
            class="banner-btn"
            :disabled="verifyingDeleted"
            data-testid="home-verify-deletion"
            @click="handleVerifyLastDeleted"
          >
            {{ verifyingDeleted ? '核验中…' : '验证删除' }}
          </button>
          <button
            type="button"
            class="banner-btn ghost"
            data-testid="home-dismiss-deleted"
            @click="handleDismissDeleted"
          >
            关闭
          </button>
        </div>
      </div>
      <p v-if="deletedVerifyError !== ''" class="deleted-error">{{ deletedVerifyError }}</p>
      <p v-if="deletedVerifyResult !== null" class="deleted-result" data-testid="home-verify-result">
        状态：{{ deletedVerifyResult.status }} ·
        {{
          deletedVerifyResult.allClear
            ? '全部清除（残留计数全为 0）'
            : `存在待清理项（剩余对象 ${deletedVerifyResult.residuals['objects'] ?? 0}）`
        }}
        · 保留共享音频：{{ deletedVerifyResult.sharedAudioPreserved }}
      </p>
    </aside>

    <p v-if="loading" class="state-line" data-testid="course-loading">正在加载课程…</p>
    <p v-else-if="loadError !== ''" class="state-line error" data-testid="course-error">
      {{ loadError }}
    </p>
    <p v-else-if="courses.length === 0" class="state-line" data-testid="course-empty">
      还没有课程，点击「新建课程」上传 PPTX / PDF 开始。
    </p>
    <ul v-else class="course-list">
      <li v-for="course in courses" :key="course.id" class="course-card" data-testid="course-card">
        <div class="course-info">
          <RouterLink class="course-name" :to="{ name: 'plan', params: { id: course.id } }">
            {{ course.name }}
          </RouterLink>
          <span
            class="course-status"
            :class="course.status"
            data-testid="course-status"
            :data-status="course.status"
          >
            {{ statusLabel(course.status) }}
          </span>
          <span class="course-created">
            创建于 {{ new Date(course.createdAt).toLocaleString() }}
          </span>
        </div>
        <div
          class="progress-ring"
          data-testid="course-progress-ring"
          :data-status="course.status"
          :data-progress="statusProgress(course.status)"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuenow="statusProgress(course.status)"
          :aria-label="`${course.name} 进度 ${statusProgress(course.status)}%`"
        >
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle class="ring-bg" cx="18" cy="18" r="15.9155" />
            <circle
              class="ring-fg"
              :class="course.status"
              cx="18"
              cy="18"
              r="15.9155"
              pathLength="100"
              :stroke-dasharray="`${statusProgress(course.status)} 100`"
            />
          </svg>
          <span class="ring-text">{{ statusProgress(course.status) }}%</span>
        </div>
      </li>
    </ul>
  </main>
</template>

<style scoped>
.home {
  max-width: 52rem;
  margin: 0 auto;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.home-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
}
.lead {
  color: #475467;
  margin: 4px 0 0;
}
.new-course {
  display: inline-block;
  padding: 8px 16px;
  border-radius: 8px;
  background: #2f6fed;
  color: #fff;
  text-decoration: none;
  white-space: nowrap;
}
.meta {
  opacity: 0.6;
  font-size: 0.875rem;
}
.state-line {
  color: #475467;
}
.state-line.error {
  color: #d92d20;
}
.course-list {
  list-style: none;
  margin: 16px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.course-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  border: 1px solid #e4e7ec;
  border-radius: 12px;
  padding: 14px 16px;
  background: #fff;
}
.course-info {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px 12px;
  min-width: 0;
}
.course-name {
  font-size: 17px;
  font-weight: 700;
  color: #101828;
  text-decoration: none;
}
.course-status {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eef2f7;
  color: #475467;
}
.course-status.ready {
  background: #e7f6ec;
  color: #067647;
}
.course-status.failed {
  background: #fdecec;
  color: #b42318;
}
.course-created {
  font-size: 12px;
  color: #667085;
}
.progress-ring {
  position: relative;
  width: 56px;
  height: 56px;
  flex: 0 0 auto;
}
.progress-ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.ring-bg {
  fill: none;
  stroke: #eef2f7;
  stroke-width: 3.5;
}
.ring-fg {
  fill: none;
  stroke: #2f6fed;
  stroke-width: 3.5;
  stroke-linecap: round;
  transition: stroke-dasharray 0.2s ease;
}
.ring-fg.ready {
  stroke: #12b76a;
}
.ring-fg.failed {
  stroke: #d92d20;
}
.ring-text {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 600;
  color: #344054;
}
.deleted-banner {
  margin: 12px 0;
  border: 1px solid #cbd5e1;
  border-radius: 10px;
  padding: 12px 14px;
  background: #f8fafc;
  color: #1e293b;
  font-size: 13px;
}
.deleted-banner-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.deleted-banner-actions {
  display: flex;
  gap: 8px;
}
.banner-btn {
  border: 1px solid #1d4ed8;
  border-radius: 6px;
  background: #1d4ed8;
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  padding: 4px 10px;
  cursor: pointer;
}
.banner-btn.ghost {
  border-color: #94a3b8;
  background: #ffffff;
  color: #1e293b;
}
.deleted-result {
  margin: 8px 0 0;
  color: #166534;
  font-weight: 500;
}
.deleted-error {
  margin: 8px 0 0;
  color: #991b1b;
}
</style>
