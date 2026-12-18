/**
 * 城市故事投稿前纯本地隐私风险预检规则（U-09 / A-02）。
 *
 * 严格约束：
 * - 100% 纯确定性本地规则（正则表达式 + 词典/上下文规则），零网络请求、零外部 LLM/Embedding 调用。
 * - 只返回脱敏后的风险类别、后台分诊标签、字段、Unicode 字符区间与静态修改建议，绝不回显或持久化原文。
 * - 准确排除纯城市名、普通年份/日期（如 2026、5月18号）、公交/地铁线路与日常叙事，避免无意义误报。
 */

export const PRIVACY_RISK_CATEGORIES = [
  'PHONE_MOBILE',
  'PHONE_LANDLINE',
  'SOCIAL_CONTACT',
  'EMAIL',
  'ID_CARD',
  'FINE_ADDRESS',
] as const;

export type PrivacyRiskCategory = (typeof PRIVACY_RISK_CATEGORIES)[number];

export const PRIVACY_FLAGS = ['CONTACT_INFO', 'PRIVACY'] as const;

export type PrivacyFlag = (typeof PRIVACY_FLAGS)[number];

export const PRIVACY_CHECK_FIELDS = ['title', 'body', 'topicTags'] as const;

export type PrivacyCheckField = (typeof PRIVACY_CHECK_FIELDS)[number];

export interface PrivacyRiskFinding {
  category: PrivacyRiskCategory;
  flag: PrivacyFlag;
  field: PrivacyCheckField;
  start: number;
  end: number;
  suggestion: string;
}

export interface PrivacyPrecheckInput {
  title: string;
  body: string;
  topicTags?: readonly string[];
}

export interface PrivacyPrecheckResult {
  hasRisk: boolean;
  privacyFlags: PrivacyFlag[];
  findings: PrivacyRiskFinding[];
}

const MAX_FINDINGS = 20;

const CATEGORY_TO_FLAG: Record<PrivacyRiskCategory, PrivacyFlag> = {
  PHONE_MOBILE: 'CONTACT_INFO',
  PHONE_LANDLINE: 'CONTACT_INFO',
  SOCIAL_CONTACT: 'CONTACT_INFO',
  EMAIL: 'CONTACT_INFO',
  ID_CARD: 'PRIVACY',
  FINE_ADDRESS: 'PRIVACY',
};

const CATEGORY_SUGGESTIONS: Record<PrivacyRiskCategory, string> = {
  PHONE_MOBILE: '疑似包含手机号码，建议删除或改写为不带号码的表述，以免公开后被骚扰。',
  PHONE_LANDLINE: '疑似包含固定电话或热线号码，建议删除具体号码后再提交。',
  SOCIAL_CONTACT: '疑似包含微信号或 QQ 等即时社交账号，建议移除账号标识以保护隐私。',
  EMAIL: '疑似包含电子邮箱地址，公开故事不应暴露个人联系邮箱。',
  ID_CARD: '疑似包含身份证号等敏感证件编号，请务必删除后再提交。',
  FINE_ADDRESS: '疑似包含门牌号、小区楼栋或房间号等精确住址，建议仅保留城市或街区意象。',
};

const FULLWIDTH_MAP: Record<string, string> = {
  '＠': '@',
  '．': '.',
  '－': '-',
  '\u2013': '-',
  '：': ':',
  '＿': '_',
  '＋': '+',
  '（': '(',
  '）': ')',
  '　': ' ',
  '\u00a0': ' ',
};

const VALID_ID_PROVINCES = new Set([
  11, 12, 13, 14, 15, 21, 22, 23, 31, 32, 33, 34, 35, 36, 37, 41, 42, 43, 44, 45, 46, 50, 51, 52,
  53, 54, 61, 62, 63, 64, 65, 71, 81, 82, 83,
]);

const NON_STREET_LI_SUFFIXES = new Set([
  '这里',
  '那里',
  '哪里',
  '店里',
  '屋里',
  '房里',
  '车里',
  '夜里',
  '心里',
  '梦里',
  '手里',
  '眼里',
  '怀里',
  '嘴里',
  '城里',
  '村里',
  '镇里',
  '山里',
  '水里',
  '海里',
  '风里',
  '雨里',
  '雾里',
  '雪里',
  '光里',
  '暗里',
  '信里',
  '书里',
  '画里',
  '馆里',
  '园里',
  '忆里',
  '片里',
  '校里',
  '院里',
  '厅里',
  '室里',
  '场里',
  '站里',
  '街里',
  '楼里',
  '箱里',
  '包里',
  '袋里',
  '池里',
  '湖里',
  '河里',
  '江里',
  '林里',
  '树里',
  '花里',
  '草里',
  '地里',
  '洞里',
  '桥里',
  '家里',
  '班里',
  '群里',
  '圈里',
  '队里',
  '组里',
  '话里',
  '字里',
  '歌里',
  '诗里',
  '声里',
  '影里',
  '日里',
  '在村',
  '进村',
  '回村',
  '出村',
]);

const NON_STREET_LI_CONTAINERS =
  /(?:图书馆|博物馆|咖啡馆|美术馆|电影院|体育馆|公园|校园|回忆|记忆|照片|故事|日记|信件|梦境|脑海|心底|空气|岁月|时光|冬天|夏天|秋天|春天)$/;

const RESIDENCE_TIME_CONNECTORS =
  /(?:已经|直到|刚好|正好|那天|那时|时候|前后|左右|大约|大概|才|了|是|过)/;

const POSTAL_ADDRESS_SUFFIX = /(?:路|街|大道|巷|弄|胡同|里|村|庄|小区|花园|公寓|家园|大厦|苑|新村|公馆|社区)$/;

const LEADING_ADDRESS_NOISE =
  /^(?:(?:我们|我|他|她|当时|现在|曾经|后来|刚好|正好|每天|有时)?(?:门口就是|我住在|住在|家住|位于|就在|靠近|来到|走到|经过|路过|我在|就是|在|去|到|从|往))+/;

const ENGLISH_NON_STREET_WORDS = new Set([
  'the',
  'a',
  'an',
  'on',
  'in',
  'at',
  'to',
  'of',
  'for',
  'from',
  'down',
  'up',
  'across',
  'along',
  'near',
  'by',
  'off',
  'out',
  'over',
  'under',
  'into',
  'onto',
  'minutes',
  'minute',
  'mins',
  'hours',
  'hour',
  'days',
  'day',
  'blocks',
  'block',
  'meters',
  'metres',
  'miles',
  'mile',
  'steps',
  'step',
  'years',
  'year',
  'times',
  'people',
  'cars',
  'stops',
  'stop',
  'more',
  'away',
  'past',
  'before',
  'after',
  'around',
  'through',
  'towards',
  'toward',
]);

interface RawSpan {
  category: PrivacyRiskCategory;
  startUtf16: number;
  endUtf16: number;
}

/**
 * 1:1 字符归一化：保留完全一致的 UTF-16 长度，确保正则命中区间可直接映射回原字符串索引。
 */
function normalizeOneToOne(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    const code = ch.charCodeAt(0);
    if (code >= 0xff10 && code <= 0xff19) {
      out += String.fromCharCode(code - 0xfee0);
    } else if (code >= 0xff21 && code <= 0xff3a) {
      out += String.fromCharCode(code - 0xfee0);
    } else if (code >= 0xff41 && code <= 0xff5a) {
      out += String.fromCharCode(code - 0xfee0);
    } else if (FULLWIDTH_MAP[ch] !== undefined) {
      out += FULLWIDTH_MAP[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isPlausibleChineseIdCard(candidate: string): boolean {
  if (!/^\d{17}[\dXx]$/.test(candidate)) {
    return false;
  }
  const province = Number(candidate.slice(0, 2));
  if (!VALID_ID_PROVINCES.has(province)) {
    return false;
  }
  const year = Number(candidate.slice(6, 10));
  const month = Number(candidate.slice(10, 12));
  const day = Number(candidate.slice(12, 14));
  return isValidCalendarDate(year, month, day);
}

function trimAddressLeadingNoise(prefix: string, minKeep: number): number {
  const match = LEADING_ADDRESS_NOISE.exec(prefix);
  if (!match) {
    return 0;
  }
  const trimmedLen = match[0].length;
  return prefix.length - trimmedLen >= minKeep ? trimmedLen : 0;
}

function overlaps(occupied: Array<[number, number]>, start: number, end: number): boolean {
  return occupied.some(([s, e]) => start < e && end > s);
}

function collectPatternMatches(
  text: string,
  regex: RegExp,
  category: PrivacyRiskCategory,
  occupied: Array<[number, number]>,
  spans: RawSpan[],
  options?: {
    predicate?: (match: RegExpExecArray) => boolean;
    trimStart?: (match: RegExpExecArray) => number;
  },
): void {
  const flags = regex.flags.includes('g') ? regex.flags : `${regex.flags}g`;
  const scanner = new RegExp(regex.source, flags);
  let match: RegExpExecArray | null;
  while ((match = scanner.exec(text)) !== null) {
    if (match[0].length === 0) {
      scanner.lastIndex += 1;
      continue;
    }
    if (options?.predicate && !options.predicate(match)) {
      continue;
    }
    const shift = options?.trimStart ? options.trimStart(match) : 0;
    const startUtf16 = match.index + shift;
    const endUtf16 = match.index + match[0].length;
    if (startUtf16 >= endUtf16 || overlaps(occupied, startUtf16, endUtf16)) {
      continue;
    }
    occupied.push([startUtf16, endUtf16]);
    spans.push({ category, startUtf16, endUtf16 });
  }
}

function buildUtf16ToCodePointMap(raw: string): number[] {
  const map = new Array<number>(raw.length + 1);
  let cp = 0;
  let i = 0;
  while (i < raw.length) {
    map[i] = cp;
    const code = raw.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < raw.length) {
      const low = raw.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        map[i + 1] = cp;
        i += 2;
        cp += 1;
        continue;
      }
    }
    i += 1;
    cp += 1;
  }
  map[raw.length] = cp;
  return map;
}

function scanField(field: PrivacyCheckField, rawText: string): {
  spans: RawSpan[];
  findings: PrivacyRiskFinding[];
} {
  if (rawText.trim().length === 0) {
    return { spans: [], findings: [] };
  }

  const normalized = normalizeOneToOne(rawText);
  const occupied: Array<[number, number]> = [];
  const spans: RawSpan[] = [];

  // 1. 身份证号最先匹配，防止尾段数字被拆分成手机号或固话。
  collectPatternMatches(
    normalized,
    /(?<![0-9A-Za-z])(\d{17}[\dXx])(?![0-9A-Za-z])/,
    'ID_CARD',
    occupied,
    spans,
    { predicate: (m) => isPlausibleChineseIdCard(m[1]!) },
  );

  // 2. 电子邮箱（TLD 须为 2-24 位字母，后边界允许句末句点与连字符断开）
  collectPatternMatches(
    normalized,
    /(?<![A-Za-z0-9._%+-])[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}(?![A-Za-z0-9_@])/,
    'EMAIL',
    occupied,
    spans,
  );

  // 3. 中国大陆手机号（含可选 +86 / 86 与单行空格或短横线分隔，不跨行，不吞 8 位日期）
  collectPatternMatches(
    normalized,
    /(?<!\d)(?:\+?86[ \t-]?)?1[3-9]\d(?:[ \t-]?\d{4}){2}(?!\d)/,
    'PHONE_MOBILE',
    occupied,
    spans,
  );

  // 4. 固定电话与热线号码（支持括号零分隔、本地号段分隔符及多字语境前缀）
  collectPatternMatches(
    normalized,
    /(?<!\d)(?:\(0(?:10|2\d|[3-9]\d{2})\)[-\u2014 \t]*|0(?:10|2\d|[3-9]\d{2})[-\u2014 \t]+)(?:\d{3,4}[ \t-]?\d{4}|\d{7,8})(?:[-\u2014转]\d{1,5})?(?!\d)/,
    'PHONE_LANDLINE',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?<!\d)(?:0(?:10|2\d)\d{8}|0[3-9]\d{2}\d{7,8})(?!\d)/,
    'PHONE_LANDLINE',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?<!\d)(?:400|800)[ \t-]?\d{3}[ \t-]?\d{4}(?!\d)/,
    'PHONE_LANDLINE',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?:座机|固话|电话|致电|分机|(?<![A-Za-z])(?:tel|phone))(?:号码?|号)?[ \t]*(?:是|为)?[ \t]*:?[ \t]*(?:\d{3,4}[ \t-]?\d{4}|\d{7,8})(?!\d)/i,
    'PHONE_LANDLINE',
    occupied,
    spans,
  );

  // 5. 微信号 / QQ 等即时社交账号（含 wx 简写与多字连接词，不误报普通中英文“微信/WeChat”词句）
  collectPatternMatches(
    normalized,
    /(?<![A-Za-z0-9_-])wxid_[A-Za-z0-9_-]{6,24}(?![A-Za-z0-9_-])/,
    'SOCIAL_CONTACT',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?:微信号(?:码)?(?:[ \t]*(?:是|为)?[ \t]*:?[ \t]*|[ \t]+)|(?:加我微信|加微信|联系微信|微信联系|微信)[ \t]*(?:(?:是|为)[ \t]*:?|:)[ \t]*)(?:[A-Za-z][A-Za-z0-9_-]{4,24}|\d{6,15})(?![A-Za-z0-9_-])/,
    'SOCIAL_CONTACT',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?:(?:加我微信|加微信|加[vV]|(?<![A-Za-z])(?:vx|wx))(?:[ \t]*(?:是|为)?[ \t]*:?[ \t]*|[ \t]+)|(?<![A-Za-z])(?:add[ \t]+)?wechat[ \t]*:[ \t]*)(?:[A-Za-z][A-Za-z0-9_-]{4,24}|\d{6,15})(?![A-Za-z0-9_-])/i,
    'SOCIAL_CONTACT',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?<![A-Za-z])wechat[ \t]+(?=[A-Za-z0-9_-]*[\d_-])[A-Za-z][A-Za-z0-9_-]{4,24}(?![A-Za-z0-9_-])/i,
    'SOCIAL_CONTACT',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?:(?<![A-Za-z])qq(?:号码?|号|群)?|扣扣|企鹅号码?|企鹅号?)[ \t]*(?:是|为)?[ \t]*:?[ \t]*[1-9]\d{4,11}(?!\d)/i,
    'SOCIAL_CONTACT',
    occupied,
    spans,
  );

  // 6. 细粒度地址（精确排除纯城市名、日期、泛化“X城一座/二楼”、课本单元及英文介词短语）
  collectPatternMatches(
    normalized,
    /([\u4e00-\u9fa5]{2,12})(路|街|大道|巷|弄|胡同)[ \t]*\d{1,5}[ \t]*号(?!线|桌|选手|出口|站台|车厢|那天)(?:院|楼|附\d+号?)?/,
    'FINE_ADDRESS',
    occupied,
    spans,
    { trimStart: (m) => trimAddressLeadingNoise(m[1]!, 2) },
  );
  collectPatternMatches(
    normalized,
    /([\u4e00-\u9fa5]{2,10})(里|村|庄)[ \t]*\d{1,5}[ \t]*号(?!线|桌|选手|出口|站台|门(?!前|口)|车厢|那天|楼层)(?:院|楼|附\d+号?)?/,
    'FINE_ADDRESS',
    occupied,
    spans,
    {
      predicate: (m) => {
        const prefix = m[1]!;
        const suffix = m[2]!;
        const tail2 = `${prefix.slice(-1)}${suffix}`;
        if (NON_STREET_LI_SUFFIXES.has(tail2)) {
          return false;
        }
        const trimmedPrefix = prefix.slice(trimAddressLeadingNoise(prefix, 2));
        return !NON_STREET_LI_CONTAINERS.test(trimmedPrefix);
      },
      trimStart: (m) => trimAddressLeadingNoise(m[1]!, 2),
    },
  );
  // 明确住宅/写字楼词允许数字、字母或中文数字楼栋，且支持多层/单元/室组合
  collectPatternMatches(
    normalized,
    /([\u4e00-\u9fa5A-Za-z0-9]{1,12})(小区|公寓|家园|大厦|苑|新村|公馆|府|社区)[ \t]*(?:\d{1,3}|[A-Za-z]|[一二三四五六七八九十]{1,4})[ \t]*(?:栋|幢|座|号楼|单元|楼)(?:[ \t]*(?:\d{1,4}|[A-Za-z])[ \t]*(?:单元|层|楼|室|户|房)){0,3}(?:[ \t]*\d{3,4}(?!\d))?/,
    'FINE_ADDRESS',
    occupied,
    spans,
    { trimStart: (m) => trimAddressLeadingNoise(m[1]!, 1) },
  );
  // 泛化词（花园/广场/城/中心）仅在出现数字或字母 + 栋/幢/座/号楼/单元 时认定为地址，排除“古城一座/书城二楼”
  collectPatternMatches(
    normalized,
    /([\u4e00-\u9fa5A-Za-z0-9]{1,12})(花园|广场|城|中心)[ \t]*(?:\d{1,3}|[A-Za-z])[ \t]*(?:栋|幢|座|号楼|单元)(?:[ \t]*(?:\d{1,4}|[A-Za-z])[ \t]*(?:单元|层|楼|室|户|房)){0,3}(?:[ \t]*\d{3,4}(?!\d))?/,
    'FINE_ADDRESS',
    occupied,
    spans,
    { trimStart: (m) => trimAddressLeadingNoise(m[1]!, 1) },
  );
  collectPatternMatches(
    normalized,
    /(?:\d{1,3}|[A-Za-z])[ \t]*(?:栋|幢|号楼)[ \t]*(?:\d{1,2}[ \t]*单元[ \t]*)?\d{2,4}[ \t]*(?:室|户|房)/,
    'FINE_ADDRESS',
    occupied,
    spans,
  );
  collectPatternMatches(
    normalized,
    /(?<!\d)\d{1,2}[ \t]*单元[ \t]*(\d{2,4})[ \t]*(室|户|房)?(?!\d|[年月日天页题章])/,
    'FINE_ADDRESS',
    occupied,
    spans,
    {
      predicate: (m) => {
        if (m[2]) {
          return true;
        }
        const num = Number(m[1]);
        return num < 1900 || num > 2099;
      },
    },
  );
  collectPatternMatches(
    normalized,
    /(?:\d{1,3}|[A-Za-z])[ \t]*(?:栋|幢|号楼)[ \t]*\d{1,2}[ \t]*单元/,
    'FINE_ADDRESS',
    occupied,
    spans,
  );
  // 显式门牌/收件地址前缀（支持带冒号如“门牌号：401室”“收件地址：12号楼”）
  collectPatternMatches(
    normalized,
    /(?:地址(?:是|在|为)?|门牌号码?(?:是|为)?|门牌(?:是|为)?|收件地址)[ \t]*:?[ \t]*[\u4e00-\u9fa5A-Za-z0-9-]{0,16}?(?<!\d)(?<!月)\d{1,5}[ \t]*(?:号(?!线|桌|选手|出口|站台|门(?!前|口)|车厢|那天)|栋|幢|单元|室|户|房|楼|弄|巷)(?:[ \t]*\d{1,5}[ \t]*(?:号|栋|幢|单元|室|户|房|楼))?/,
    'FINE_ADDRESS',
    occupied,
    spans,
  );
  // 居住/寄达语境（排除“寄到北京已经是18号了”“住在上海直到15号”等时间语境）
  collectPatternMatches(
    normalized,
    /(住在|家住|寄到)[ \t]*:?[ \t]*([\u4e00-\u9fa5A-Za-z0-9-]{0,16}?)(?<!\d)(?<!月)\d{1,5}[ \t]*(号(?!线|桌|选手|出口|站台|门(?!前|口)|车厢|那天)|栋|幢|单元|室|户|房|楼|弄|巷)(?:[ \t]*\d{1,5}[ \t]*(?:号|栋|幢|单元|室|户|房|楼))?/,
    'FINE_ADDRESS',
    occupied,
    spans,
    {
      predicate: (m) => {
        const verb = m[1]!;
        const middle = m[2]!;
        const unit = m[3]!;
        if (RESIDENCE_TIME_CONNECTORS.test(middle)) {
          return false;
        }
        if (verb === '寄到' && unit === '号' && !POSTAL_ADDRESS_SUFFIX.test(middle)) {
          return false;
        }
        return true;
      },
    },
  );
  collectPatternMatches(
    normalized,
    /\b\d{1,5}[A-Za-z]?[ \t]+((?:[A-Za-z][A-Za-z0-9.'-]*[ \t]+){1,4})(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Lane|Ln\.?|Drive|Dr\.?|Alley|Plaza)(?![A-Za-z0-9])(?:[ \t]*(?:#|Apt\.?|Unit|Suite|Room)[ \t]*[A-Za-z0-9-]+)?/i,
    'FINE_ADDRESS',
    occupied,
    spans,
    {
      predicate: (m) => {
        const words = m[1]!.trim().split(/[ \t]+/);
        return words.every((w) => !ENGLISH_NON_STREET_WORDS.has(w.toLowerCase()));
      },
    },
  );

  spans.sort((a, b) => a.startUtf16 - b.startUtf16 || a.endUtf16 - b.endUtf16);
  const cpMap = buildUtf16ToCodePointMap(rawText);

  const findings: PrivacyRiskFinding[] = spans.map((span) => ({
    category: span.category,
    flag: CATEGORY_TO_FLAG[span.category],
    field,
    start: cpMap[span.startUtf16] ?? 0,
    end: cpMap[span.endUtf16] ?? 0,
    suggestion: CATEGORY_SUGGESTIONS[span.category],
  }));

  return { spans, findings };
}

/**
 * 对城市故事草稿执行纯本地隐私风险预检。
 * 返回仅含脱敏类别、分诊标签与字符区间的结果对象。
 */
export function checkStoryPrivacy(input: PrivacyPrecheckInput): PrivacyPrecheckResult {
  const fields: Array<[PrivacyCheckField, string]> = [
    ['title', input.title],
    ['body', input.body],
    ['topicTags', (input.topicTags ?? []).join('，')],
  ];

  const allFindings: PrivacyRiskFinding[] = [];
  const flagSet = new Set<PrivacyFlag>();

  for (const [field, text] of fields) {
    const { findings } = scanField(field, text);
    for (const finding of findings) {
      flagSet.add(finding.flag);
      if (allFindings.length < MAX_FINDINGS) {
        allFindings.push(finding);
      }
    }
  }

  return {
    hasRisk: allFindings.length > 0,
    privacyFlags: Array.from(flagSet),
    findings: allFindings,
  };
}
