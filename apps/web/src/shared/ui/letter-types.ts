/**
 * 邮局卡片组件的展示词汇，只描述“怎么显示”，不含业务权限与请求。
 *
 * DELIVERED / IN_TRANSIT / RESTRICTED 与服务端明信片状态一致；
 * DRAFT 表示未寄出的草稿，只存在于邮局列表。
 */
export type LetterStatus = 'DELIVERED' | 'IN_TRANSIT' | 'DRAFT' | 'RESTRICTED';

/** 服务端明信片状态；草稿不参与邮路。 */
export type DeliveryStatus = Exclude<LetterStatus, 'DRAFT'>;

/** 邮票的静态主题；只换图案与配色，不改变尺寸与齿孔。 */
export type StampVariant = 'standard' | 'airmail' | 'night';

/** 卡片下方的一行真实字段，由页面用 API 数据组装。 */
export interface LetterMetaItem {
  label: string;
  value: string;
  /** 日期、编号用等宽字体 */
  mono?: boolean;
}
