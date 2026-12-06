import { cva, type VariantProps } from 'class-variance-authority';

export { default as Badge } from './Badge.vue';

/**
 * 状态签（docs/design.md §5，UI-TW-03 升级）：pill 为纸面洗底中性签；
 * pill-sage / pill-ochre / pill-red 为语义淡底签，审核等状态一眼可辨；
 * 在途 / 抵达的图形表达仍由 DeliveryRoute 与邮戳承担。
 */
export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap text-[11.5px] leading-[1.5] tracking-[0.12em]',
  {
    variants: {
      variant: {
        neutral: 'text-muted',
        indigo: 'text-indigo',
        sage: 'text-sage-ink',
        red: 'text-red',
        pill: 'inline-block rounded-xs border border-line bg-surface px-[7px] py-px text-ink-soft tracking-[0.06em]',
        'pill-sage': 'inline-block rounded-xs border border-sage/40 bg-sage-soft px-[7px] py-px text-sage-ink tracking-[0.06em]',
        'pill-ochre': 'inline-block rounded-xs border border-ochre/40 bg-ochre/10 px-[7px] py-px text-ochre-ink tracking-[0.06em]',
        'pill-red': 'inline-block rounded-xs border border-red/40 bg-red-soft px-[7px] py-px text-red tracking-[0.06em]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export type BadgeVariants = VariantProps<typeof badgeVariants>;