import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import type { Plan } from '@examgraph/schema';

import type { PlanDiff } from '../lib/plan.js';

export const usePlanStore = defineStore('plan', () => {
  const plan = ref<Plan | null>(null);
  const lastDiff = ref<{ courseId: string; diff: PlanDiff } | null>(null);
  const feasible = computed(() => plan.value?.expected.feasible ?? false);

  function setPlan(next: Plan | null): void {
    plan.value = next;
  }

  function setLastDiff(courseId: string, diff: PlanDiff | null): void {
    lastDiff.value = diff === null ? null : { courseId, diff };
  }

  function consumeLastDiff(courseId: string): PlanDiff | null {
    const entry = lastDiff.value;
    if (entry === null || entry.courseId !== courseId) return null;
    lastDiff.value = null;
    return entry.diff;
  }

  return { plan, lastDiff, feasible, setPlan, setLastDiff, consumeLastDiff };
});
