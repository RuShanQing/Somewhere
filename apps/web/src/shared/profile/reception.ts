import type { ReceptionMode } from '../api/client';

export interface ReceptionOption {
  value: ReceptionMode;
  label: string;
  hint: string;
}

/**
 * 接信状态的唯一定义。设置页与邮局情境栏都从这里取文案，
 * 避免同一个状态在两处出现不同说法。
 */
export const RECEPTION_OPTIONS: ReadonlyArray<ReceptionOption> = [
  { value: 'OPEN', label: '愿意接新信', hint: '仍受安全规则与频率限制。' },
  { value: 'RESTING', label: '休息中', hint: '暂不参与新的相遇；已经在途的信照常送达。' },
  { value: 'CLOSED', label: '关闭', hint: '拒绝新的陌生人通信；已有记忆不受影响。' },
];

/** 只做展示；未读取到资料时返回中立占位，不猜测默认值。 */
export function receptionLabel(mode: ReceptionMode | null | undefined): string {
  return RECEPTION_OPTIONS.find((option) => option.value === mode)?.label ?? '尚未读取';
}
