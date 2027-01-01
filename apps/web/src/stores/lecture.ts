import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { Lecture } from '@examgraph/schema';

export const useLectureStore = defineStore('lecture', () => {
  const lectures = ref<Record<string, Lecture>>({});
  const generatedAtByNode = ref<Record<string, string>>({});
  const loadingNodeId = ref<string | null>(null);

  function setLecture(nodeId: string, lecture: Lecture, generatedAt?: string): void {
    lectures.value = { ...lectures.value, [nodeId]: lecture };
    if (generatedAt !== undefined && generatedAt.trim() !== '') {
      generatedAtByNode.value = { ...generatedAtByNode.value, [nodeId]: generatedAt.trim() };
    }
  }

  function getLecture(nodeId: string): Lecture | null {
    return lectures.value[nodeId] ?? null;
  }

  function getGeneratedAt(nodeId: string): string | null {
    return generatedAtByNode.value[nodeId] ?? null;
  }

  function setLoadingNodeId(nodeId: string | null): void {
    loadingNodeId.value = nodeId;
  }

  return {
    lectures,
    generatedAtByNode,
    loadingNodeId,
    setLecture,
    getLecture,
    getGeneratedAt,
    setLoadingNodeId,
  };
});
