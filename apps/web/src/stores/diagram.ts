import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { DiagramSpec } from '@examgraph/schema';

export const useDiagramStore = defineStore('diagram', () => {
  const specs = ref<Record<string, DiagramSpec>>({});
  const variantSeq = ref<Record<string, number>>({});

  function setSpec(nodeId: string, spec: DiagramSpec): void {
    specs.value = { ...specs.value, [nodeId]: spec };
  }

  function getSpec(nodeId: string): DiagramSpec | null {
    return specs.value[nodeId] ?? null;
  }

  function nextVariant(nodeId: string): number {
    const next = (variantSeq.value[nodeId] ?? 0) + 1;
    variantSeq.value = { ...variantSeq.value, [nodeId]: next };
    return next;
  }

  return { specs, variantSeq, setSpec, getSpec, nextVariant };
});
