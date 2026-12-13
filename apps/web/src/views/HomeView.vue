<script setup lang="ts">
import { SCHEMA_VERSION } from '@examgraph/schema';
</script>

<template>
  <main class="home" data-testid="route-view" data-route="home">
    <h1>考图急救站</h1>
    <p>考前 24–72 小时：先学什么、怎么串起来学、可以暂缓什么</p>
    <p class="meta">共享契约版本：v{{ SCHEMA_VERSION }}</p>
  </main>
</template>

<style scoped>
.home {
  max-width: 42rem;
  margin: 0 auto;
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
