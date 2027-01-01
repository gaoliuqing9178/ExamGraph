import { defineStore } from 'pinia';
import { computed, ref } from 'vue';

import type { SseStatus } from '../api/sse.js';

export interface UiToast {
  id: number;
  message: string;
  type: 'error' | 'success' | 'info';
}

export interface SseConnectionState {
  status: SseStatus;
  attempts: number;
  lastEventId: string | null;
}

export const useUiStore = defineStore('ui', () => {
  const toasts = ref<UiToast[]>([]);
  const connection = ref<SseConnectionState | null>(null);
  const busy = ref(false);
  let nextId = 0;

  const hasError = computed(() => toasts.value.some((toast) => toast.type === 'error'));

  function pushToast(message: string, type: UiToast['type'] = 'error'): void {
    nextId += 1;
    toasts.value = [...toasts.value, { id: nextId, message, type }];
  }

  function dismissToast(id: number): void {
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  function setConnection(state: SseConnectionState | null): void {
    connection.value = state;
  }

  function setBusy(value: boolean): void {
    busy.value = value;
  }

  return { toasts, connection, busy, hasError, pushToast, dismissToast, setConnection, setBusy };
});
