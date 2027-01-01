import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { CourseGraph } from '@examgraph/schema';

export const useCourseStore = defineStore('course', () => {
  const courseId = ref<string | null>(null);
  const graph = ref<CourseGraph | null>(null);
  const loading = ref(false);

  function setCourseId(id: string | null): void {
    courseId.value = id;
  }

  function setGraph(next: CourseGraph | null): void {
    graph.value = next;
  }

  function setLoading(value: boolean): void {
    loading.value = value;
  }

  return { courseId, graph, loading, setCourseId, setGraph, setLoading };
});
