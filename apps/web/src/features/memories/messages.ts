import { ApiError } from '../../shared/api/client';
import { toFriendlyAuthMessage } from '../../shared/api/error-message';

/** 私人手记操作提示；不回显正文，也不把越权细节暴露给用户。 */
export function toFriendlyMemoryMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段记忆不存在，或不属于当前账号。';
      case 'AUTH_REQUIRED':
        return '登录已过期，请重新登录。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

/**
 * 媒体上传提示：只按状态映射，不回显服务端内部细节、文件名或字节数。
 * 413 = 超过显式上传上限；429 = 在途闸门或配额已满。
 */
export function toFriendlyMediaUploadMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 413 || error.code === 'PAYLOAD_TOO_LARGE') {
      return '这个文件太大，请换一张更小的图片或更短的录音。';
    }
    if (error.status === 429) {
      return '已有上传正在处理，请稍后再试。';
    }
    switch (error.code) {
      case 'AUTH_REQUIRED':
        return '登录已过期，请重新登录。';
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这段媒体当前不可访问。';
      default:
        return '上传未完成，请稍后重试或改用其它文件。';
    }
  }
  return '上传未完成，请稍后重试或改用其它文件。';
}

/** 书房与邀请提示；不区分“不存在”和“无权访问”，不回显书房内容。 */
export function toFriendlySharedSpaceMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这间书房不存在，或不属于当前账号。';
      case 'AUTH_REQUIRED':
        return '登录已过期，请重新登录。';
      case 'SHARED_SPACE_CONFLICT':
        return '这封邀请的状态已经变化，请重新读取。';
      case 'ANNUAL_VOLUME_CONFLICT':
        return '这一年已经有一本年册，正在为你重新读取。';
      case 'ANNUAL_VOLUME_LOCKED':
        return '这一年册已经冻结，正文、标题、媒体与封面都不能再修改。';
      case 'ANNUAL_VOLUME_SEALED':
        return '这本书已经合册，不能再修改；历史书页仍可翻阅。';
      case 'SEAL_VERSION_CHANGED':
        return '这一版内容已经变化，请重新读取后再确认。';
      case 'NOTEBOOK_ENTRY_CONFLICT':
        return '这页已经在别处被修改，未提交的文字已保留，请重新读取后再试。';
      case 'SHARED_SPACE_ENDED':
        return '共同书写已经结束：这里只保留只读历史，不能再新增内容或合册。';
      case 'NOTEBOOK_ENTRY_WITHDRAWN':
        return '这一页已被作者撤回，不能再编辑或重新发布。';
      case 'CONTACT_BLOCKED':
        return '当前无法与这位用户建立书房。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

/** 双城日记读取提示；不区分“不存在”和“无权访问”。 */
export function toFriendlyDiaryMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这一页暂时不可访问，可能不属于当前账号或已受限。';
      case 'AUTH_REQUIRED':
        return '登录已过期，请重新登录。';
      default:
        return toFriendlyAuthMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}

/** 阅读器状态文案：安全占位不回显正文；LOCKED 只说明写关闭，未合册不伪造印章。 */
export const NOTEBOOK_READER_NOTICES = {
  tocHint: '目录按服务端固定顺序排列；点击章节或书页标题可定位，返回后仍会回到这里。',
  denied: '这间书房不存在，或不属于当前账号；这里不会显示任何书页内容。',
  empty: '两个人发布的内容会按服务端时间出现在固定位置；草稿只属于作者。',
  locked:
    '这一年册已冻结：正文、标题、媒体、封面与章节名称都不能再修改；历史书页仍可翻阅。',
  sourceUnavailable: '来源书页暂不可读，原文已隐藏。',
  postcardUnavailable: '这封信当前已不可读，正文与日期已隐藏；书页位置仍然保留。',
} as const;

/** 合册文案：印章时间只来自服务端 sealedAt，未合册不显示任何合册时间。 */
export const NOTEBOOK_SEAL_COPY = {
  title: '合册',
  hint: '双方都确认同一版内容后才会合册；合册后这本书只可翻阅，不能再修改。',
  confirm: '确认这一版',
  confirming: '正在确认…',
  mine: '你已确认这一版，等待对方。',
  counterpart: '对方已确认这一版，等待你。',
  stamp: '已合册',
  stale: '内容已经变化，请重新读取后再确认。',
} as const;

/** O-06 装帧定制：仅开放期与整理期可编辑；整理期改动会刷新合册版次。 */
export const NOTEBOOK_BINDING_COPY = {
  toggle: '装帧定制',
  close: '收起定制',
  graceNotice: '整理期内保存装帧改动会刷新合册版次，既有单方确认需按新版重新确认。',
  conflict: '装帧刚刚在别处被更新，未保存的修改已保留在表单里；请先重新读取最新装帧。',
  reload: '重新读取最新装帧',
  save: '保存装帧',
  saving: '正在保存…',
  cancel: '取消',
  saved: '装帧已保存。',
} as const;

/**
 * 结束书房：任一方即可结束双方共同书写，不需要对方批准，也不可自动恢复。
 * 未合册不补造合册时间；已合册保留真实印章。
 */
export const NOTEBOOK_END_COPY = {
  action: '结束共同书写',
  confirm: '确认结束',
  cancel: '再想想',
  ending: '正在结束…',
  warning:
    '任一方操作都会结束两个人的共同书写：之后只能翻阅历史，不能新增书页、珍藏或合册，也不能自动恢复。已合册的印章会保留；未合册不会补造合册时间。',
  endedUnsealed: '共同书写已结束 · 未合册 · 历史只读',
  endedSealed: '共同书写已结束 · 已合册 · 历史只读',
  failure: '没能结束这间书房，请稍后再试。',
} as const;

/** 作者撤回：对方立即看到安全占位；作者仍可读原文，但不能编辑或重新发布。 */
export const NOTEBOOK_WITHDRAW_COPY = {
  action: '撤回这一页',
  confirm: '确认撤回',
  cancel: '再想想',
  warning:
    '撤回后对方立即看不到正文、标题、日期与媒体，目录只留安全占位；你仍可查看自己的原文。撤回不删除记录，也不能重新发布。',
  done: '这一页已撤回。',
  failure: '没能撤回这一页，请稍后再试。',
  placeholderOther: '作者已撤回这一页：正文、标题、媒体与日期都不再显示。',
  placeholderSelf: '你已撤回这一页：仍可查看原文，但不能再编辑或重新发布。',
  tocLabel: '已撤回的一页',
} as const;

/**
 * 隐藏附页：到期前只有通用封印卡片，没有正文 / 媒体封面 / 定时通知。
 * 到期后只在用户主动打开书册时给中性提示，不构成催促或已读回执。
 */
export const NOTEBOOK_SURPRISE_COPY = {
  hint: '秘密独立保存，到期才拆封。',
  draftHint: '先保存草稿。',
  labelPlaceholder: '一份留给未来的心意',
  unlockAt: '拆封时间',
  timezone: '时区（IANA）',
  secretText: '秘密正文',
  secretTextPlaceholder: '想留给对方的话',
  save: '保存附页',
  saving: '正在保存…',
  saved: '附页已保存。',
  failure: '保存失败，请检查时间与正文。',
  remove: '移除附页',
  removed: '附页已移除。',
  sealed: '尚未到期。',
  authorPreview: '预览附页',
  unseal: '拆封',
  unsealing: '拆封中…',
  payloadUnavailable: '当前不可读。',
  readyHint: '有一页附页已可拆封。',
} as const;

/** 珍藏邮局明信片：单方动作，不需要对方确认；列表只显示当前仍可读的来信。 */
export const NOTEBOOK_TREASURE_COPY = {
  open: '珍藏来信',
  title: '把邮局明信片收进这本书',
  hint: '只能选两个人之间已送达且当前仍可读的信；珍藏只保存引用，原信权限变化时这里会显示占位。',
  empty: '这本书里还没有可珍藏的来信；等对方的信送达后再来。',
  action: '收进这本书',
  done: '这封信已经收进书册，位置由服务端确定。',
  failure: '没能收进这本书，请稍后再试。',
} as const;

/** U-18 年度书册终态导出提示；单独处理 409 ANNUAL_VOLUME_CONFLICT，避免复用建册文案。 */
export function toFriendlyVolumeExportMessage(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'ANNUAL_VOLUME_CONFLICT':
        return '书册尚未进入只读终态，仅已合册、期满冻结或已结束归档的书册支持导出。';
      case 'RESOURCE_NOT_ACCESSIBLE':
        return '这本年度书册不存在，或不属于当前账号。';
      default:
        return toFriendlySharedSpaceMessage(error);
    }
  }
  return '网络暂时不可用，请稍后再试。';
}
