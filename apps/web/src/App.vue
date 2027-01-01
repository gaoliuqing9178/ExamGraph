<script setup lang="ts">
import {
  NConfigProvider,
  NDialogProvider,
  NLayout,
  NLayoutContent,
  NLayoutHeader,
  NLayoutSider,
  NMessageProvider,
  NNotificationProvider,
} from 'naive-ui';
import { onMounted } from 'vue';
import { RouterLink, RouterView } from 'vue-router';

import { getApiClient } from './api/client.js';
import ToastOutlet from './components/ToastOutlet.vue';
import { navItems } from './router/index.js';
import { themeOverrides } from './theme.js';

onMounted(() => {
  try {
    void getApiClient().health().catch(() => undefined);
  } catch {
    // 未注入客户端（如组件单测）时跳过启动探活
  }
});
</script>

<template>
  <NConfigProvider :theme-overrides="themeOverrides">
    <NMessageProvider>
      <NDialogProvider>
        <NNotificationProvider>
          <NLayout class="app-shell">
            <NLayoutHeader bordered class="app-header">
              <strong>考图急救站</strong>
              <nav class="app-nav" aria-label="顶部导航">
                <RouterLink v-for="item in navItems" :key="item.name" :to="item.to">
                  {{ item.label }}
                </RouterLink>
              </nav>
            </NLayoutHeader>
            <NLayout has-sider>
              <NLayoutSider bordered width="200" content-style="padding: 16px;">
                <nav class="side-nav" aria-label="侧边导航">
                  <RouterLink v-for="item in navItems" :key="item.name" :to="item.to">
                    {{ item.label }}
                  </RouterLink>
                </nav>
              </NLayoutSider>
              <NLayoutContent content-style="padding: 24px;">
                <RouterView />
              </NLayoutContent>
            </NLayout>
          </NLayout>
          <ToastOutlet />
        </NNotificationProvider>
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>

<style scoped>
.app-shell {
  min-height: 100vh;
}
.app-header {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 12px 24px;
}
.app-nav,
.side-nav {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}
.side-nav {
  flex-direction: column;
}
.app-nav a,
.side-nav a {
  color: #2f6fed;
  text-decoration: none;
}
</style>
