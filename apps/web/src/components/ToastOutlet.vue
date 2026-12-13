<script setup lang="ts">
import { useMessage } from 'naive-ui';
import { watch } from 'vue';

import { useUiStore } from '../stores/ui.js';

const message = useMessage();
const ui = useUiStore();

watch(
  () => ui.toasts.map((toast) => toast.id),
  (ids) => {
    for (const id of ids) {
      const toast = ui.toasts.find((item) => item.id === id);
      if (toast === undefined) continue;
      if (toast.type === 'error') message.error(toast.message);
      else if (toast.type === 'success') message.success(toast.message);
      else message.info(toast.message);
      ui.dismissToast(id);
    }
  },
  { immediate: true },
);
</script>

<template>
  <span aria-hidden="true" hidden />
</template>
