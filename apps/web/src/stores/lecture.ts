import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { Lecture } from '@examgraph/schema';

export const useLectureStore = defineStore('lecture', () => {
  const lectures = ref<Record<string, Lecture>>({});
  const loadingNodeId = ref<string | null>(null);

  function setLecture(nodeId: string, lecture: Lecture): void {
    lectures.value = { ...lectures.value, [nodeId]: lecture };
  }

  function getLecture(nodeId: string): Lecture | null {
    return lectures.value[nodeId] ?? null;
  }

  function setLoadingNodeId(nodeId: string | null): void {
    loadingNodeId.value = nodeId;
  }

  return { lectures, loadingNodeId, setLecture, getLecture, setLoadingNodeId };
});
