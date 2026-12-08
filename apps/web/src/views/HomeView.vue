<script setup lang="ts">
import { SCHEMA_VERSION } from '@examgraph/schema';

const title = '考图急救站';
const subtitle = '考前 24–72 小时：先学什么、怎么串起来学、可以暂缓什么';
</script>

<template>
  <main class="home">
    <h1>{{ title }}</h1>
    <p>{{ subtitle }}</p>
    <p class="meta">共享契约版本：v{{ SCHEMA_VERSION }}</p>
  </main>
</template>

<style scoped>
.home {
  max-width: 42rem;
  margin: 4rem auto;
  padding: 0 1.5rem;
  font-family:
    system-ui,
    -apple-system,
    'PingFang SC',
    'Microsoft YaHei',
    sans-serif;
}
.meta {
  opacity: 0.6;
  font-size: 0.875rem;
}
</style>
