import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { clearChunkRetryFlag } from './app/chunk-recovery';
import { router } from './app/router';
import { reportFatalError } from './shared/state/app-health';
import './shared/styles/tailwind.css';
import './shared/styles/index.css';

const app = createApp(App);

app.config.errorHandler = (error, _instance, info) => {
  // 只写控制台，不把错误对象、堆栈或请求细节渲染到界面上。
  console.error(`[sw] unhandled_error info=${info}`, error);
  reportFatalError();
};

// 取消请求等可忽略的 rejection 不应该把整页打红，只留日志。
window.addEventListener('unhandledrejection', (event) => {
  console.error('[sw] unhandled_rejection', event.reason);
});

app.use(createPinia());
app.use(router);

void router.isReady().then(() => {
  app.mount('#app');
  clearChunkRetryFlag();
});
