/** 与服务端一致的 Unicode 码点计数，用于写信页提示，不参与权限或送达判断。 */
export function countPostcardCharacters(value: string): number {
  return Array.from(value).length;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) {
    return '尚未确定';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '时间不可用';
  }
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * 邮局卡片的状态文案。服务端明信片只有 IN_TRANSIT / DELIVERED / RESTRICTED；
 * DRAFT 是未寄出的草稿，只在邮局列表里作为卡片状态出现。
 */
export function letterStatusLabel(status: string): string {
  switch (status) {
    case 'IN_TRANSIT':
      return '正在路上';
    case 'DELIVERED':
      return '已抵达';
    case 'DRAFT':
      return '草稿';
    case 'RESTRICTED':
      return '暂时受限';
    default:
      return '未知状态';
  }
}

export function postcardStatusLabel(status: string): string {
  return letterStatusLabel(status);
}

/** 邮路时间只做展示，不参与状态或送达判断。 */
function formatRouteTimestamp(iso: string | null | undefined, withYear: boolean): string {
  if (!iso) {
    return '尚未确定';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '时间不可用';
  }
  const pad = (value: number) => String(value).padStart(2, '0');
  const datePart = withYear
    ? `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
    : `${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
  return `${datePart} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 紧凑卡片用的短时间：11.09 20:00 */
export function formatRouteTime(iso: string | null | undefined): string {
  return formatRouteTimestamp(iso, false);
}

/** 完整详情用的时间：2026.11.09 20:00 */
export function formatRouteDateTime(iso: string | null | undefined): string {
  return formatRouteTimestamp(iso, true);
}

/**
 * 邮戳只印年月日。没有真实时间或时间非法时返回空串，
 * 由组件决定不盖章 —— 不用占位日期冒充送达。
 */
export function formatPostmarkDate(iso: string | null | undefined): string {
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}.${month}.${day}`;
}
