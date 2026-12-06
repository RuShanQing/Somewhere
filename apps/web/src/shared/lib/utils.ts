import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** shadcn-vue 类名合并：条件类先拼接，再按 Tailwind 冲突规则去重。 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}