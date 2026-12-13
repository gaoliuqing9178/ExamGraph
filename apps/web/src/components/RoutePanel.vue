<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';

const props = defineProps<{
  routeName: string;
  title: string;
  description: string;
}>();

const route = useRoute();

const paramsText = computed(() =>
  JSON.stringify({
    id: route.params.id ?? null,
    jobId: route.params.jobId ?? null,
    nodeId: route.params.nodeId ?? null,
  }),
);
</script>

<template>
  <section data-testid="route-view" :data-route="props.routeName">
    <h1>{{ props.title }}</h1>
    <p>{{ props.description }}</p>
    <pre data-testid="route-params">{{ paramsText }}</pre>
  </section>
</template>
