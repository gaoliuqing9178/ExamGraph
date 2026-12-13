import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import type { Plan } from '@examgraph/schema';

export const usePlanStore = defineStore('plan', () => {
  const plan = ref<Plan | null>(null);
  const feasible = computed(() => plan.value?.expected.feasible ?? false);

  function setPlan(next: Plan | null): void {
    plan.value = next;
  }

  return { plan, feasible, setPlan };
});
