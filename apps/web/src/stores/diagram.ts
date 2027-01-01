import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { DiagramSpec } from '@examgraph/schema';

export interface StoredDiagramEntry {
  spec: DiagramSpec;
  seq: number;
  svgUrl: string | null;
  anchorHits: number | null;
  anchorTotal: number | null;
}

function diagramKey(courseId: string, nodeId: string): string {
  return `${courseId}::${nodeId}`;
}

export const useDiagramStore = defineStore('diagram', () => {
  const entries = ref<Record<string, StoredDiagramEntry>>({});
  const specs = ref<Record<string, DiagramSpec>>({});
  const variantSeq = ref<Record<string, number>>({});

  function setEntry(courseId: string, nodeId: string, entry: StoredDiagramEntry): void {
    const key = diagramKey(courseId, nodeId);
    entries.value = { ...entries.value, [key]: entry };
    specs.value = { ...specs.value, [key]: entry.spec };
    variantSeq.value = { ...variantSeq.value, [key]: entry.seq };
  }

  function getEntry(courseId: string, nodeId: string): StoredDiagramEntry | null {
    return entries.value[diagramKey(courseId, nodeId)] ?? null;
  }

  function setSpec(courseId: string, nodeId: string, spec: DiagramSpec): void {
    const key = diagramKey(courseId, nodeId);
    setEntry(courseId, nodeId, {
      spec,
      seq: variantSeq.value[key] ?? 0,
      svgUrl: entries.value[key]?.svgUrl ?? null,
      anchorHits: entries.value[key]?.anchorHits ?? null,
      anchorTotal: entries.value[key]?.anchorTotal ?? null,
    });
  }

  function getSpec(courseId: string, nodeId: string): DiagramSpec | null {
    return specs.value[diagramKey(courseId, nodeId)] ?? null;
  }

  function nextVariant(courseId: string, nodeId: string): number {
    const key = diagramKey(courseId, nodeId);
    const next = (variantSeq.value[key] ?? 0) + 1;
    variantSeq.value = { ...variantSeq.value, [key]: next };
    return next;
  }

  return { entries, specs, variantSeq, setEntry, getEntry, setSpec, getSpec, nextVariant };
});
