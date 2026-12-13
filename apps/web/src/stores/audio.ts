import { defineStore } from 'pinia';
import { ref } from 'vue';

import type { AudioAsset } from '@examgraph/schema';

export type AudioReadiness = 'idle' | 'loading' | 'ready' | 'failed';

export const useAudioStore = defineStore('audio', () => {
  const assets = ref<Record<string, AudioAsset>>({});
  const readiness = ref<Record<string, AudioReadiness>>({});

  function setAsset(nodeId: string, asset: AudioAsset): void {
    assets.value = { ...assets.value, [nodeId]: asset };
    readiness.value = { ...readiness.value, [nodeId]: 'ready' };
  }

  function setReadiness(nodeId: string, state: AudioReadiness): void {
    readiness.value = { ...readiness.value, [nodeId]: state };
  }

  function getAsset(nodeId: string): AudioAsset | null {
    return assets.value[nodeId] ?? null;
  }

  return { assets, readiness, setAsset, setReadiness, getAsset };
});
