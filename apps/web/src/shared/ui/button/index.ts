import { cva, type VariantProps } from 'class-variance-authority';

export { default as Button } from './Button.vue';

/**
 * 邮局按钮（docs/design.md §5，UI-TW-03 升级）：靛底暖纸字、高 36、圆角 2px；
 * hover 抬起 1px 模拟拿起纸片，按下归位；quiet 变体 hover 加 5% 墨色洗底。
 */
export const buttonVariants = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xs text-[13px] tracking-[0.08em] transition-[background-color,border-color,transform] duration-120 hover:-translate-y-px active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-56 disabled:hover:translate-y-0',
  {
    variants: {
      variant: {
        default: 'border border-indigo bg-indigo text-[#f8f2e4] hover:border-indigo-deep hover:bg-indigo-deep',
        quiet: 'border border-line-strong bg-transparent text-ink hover:border-ink hover:bg-ink/5',
      },
      size: {
        default: 'h-9 px-[18px]',
        sm: 'h-8 px-3',
        block: 'h-9 w-full px-[18px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;