import { readonly, ref } from 'vue';

/**
 * 全局致命错误状态：只保留一个布尔值。
 * 不保存错误对象，避免把堆栈、请求细节或用户数据带到界面上。
 */
const fatalError = ref(false);

export const hasFatalError = readonly(fatalError);

export function reportFatalError(): void {
  fatalError.value = true;
}

export function resetFatalError(): void {
  fatalError.value = false;
}
