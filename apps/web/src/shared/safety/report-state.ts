export interface ReportReasonOption {
  value: 'PRIVACY' | 'CONTACT_INFO' | 'HARASSMENT' | 'ILLEGAL' | 'OTHER';
  label: string;
}

export const REPORT_REASON_OPTIONS: ReadonlyArray<ReportReasonOption> = [
  { value: 'PRIVACY', label: '隐私或精确位置' },
  { value: 'CONTACT_INFO', label: '联系方式' },
  { value: 'HARASSMENT', label: '骚扰或攻击' },
  { value: 'ILLEGAL', label: '违法内容' },
  { value: 'OTHER', label: '其他' },
];

export function reportReasonLabel(reason: string): string {
  return REPORT_REASON_OPTIONS.find((option) => option.value === reason)?.label ?? '其他';
}

export function reportStatusLabel(status: string): string {
  switch (status) {
    case 'OPEN':
      return '待处理';
    case 'DISMISSED':
      return '已驳回';
    case 'ACTIONED':
      return '已处理';
    default:
      return '未知状态';
  }
}
