<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

import Settings from './Settings.vue';

const route = useRoute();
const routeParamsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);
</script>

<template>
  <div data-testid="route-view" data-route="settings">
    <pre hidden data-testid="route-params">{{ routeParamsText }}</pre>
    <Settings />
  </div>
</template>
