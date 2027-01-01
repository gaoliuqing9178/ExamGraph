import { createPinia } from 'pinia';
import { createApp } from 'vue';

import App from './App.vue';
import { createApiClient, setApiClient } from './api/client.js';
import { createAppRouter } from './router/index.js';
import { useUiStore } from './stores/ui.js';

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);
app.use(createAppRouter());

setApiClient(
  createApiClient({
    onError: (error) => {
      useUiStore(pinia).pushToast(error.message, 'error');
    },
  }),
);

app.mount('#app');
