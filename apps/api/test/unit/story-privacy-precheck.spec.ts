import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { checkStoryPrivacy } from '../../src/modules/story/domain/privacy-precheck';

interface SeedCity {
  name: string;
  countryCode: string;
}

interface PositiveSample {
  name: string;
  input: {
    title: string;
    body: string;
    topicTags?: string[];
  };
  expectedCategories: string[];
  expectedFlags: string[];
  forbiddenEcho: string[];
}

const CITIES_JSON_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../prisma/data/cities.json',
);

const FROZEN_POSITIVES: PositiveSample[] = [
  {
    name: '中国大陆手机号（含连字符与 +86）',
    input: { title: '雨夜来电', body: '当时我在街角电话亭记下了 +86 138-0013-8000 这个号码。' },
    expectedCategories: ['PHONE_MOBILE'],
    expectedFlags: ['CONTACT_INFO'],
    forbiddenEcho: ['138-0013-8000', '138'],
  },
  {
    name: '全角数字手机号、全角邮箱与句末句点邮箱',
    input: {
      title: '全角联络方式',
      body: '有人留了号码 １３９１２３４５６７８，还有邮箱 ｔｅｓｔ＠ｅｘａｍｐｌｅ．ｃｏｍ．谢谢；Contact me at alice@example.com.',
    },
    expectedCategories: ['PHONE_MOBILE', 'EMAIL', 'EMAIL'],
    expectedFlags: ['CONTACT_INFO'],
    forbiddenEcho: ['１３９', '139', 'ｔｅｓｔ', 'test@example.com', 'alice@example.com'],
  },
  {
    name: '固定电话（区号分隔、括号零分隔、分段横线、400热线及多字座机语境）',
    input: {
      title: '老店铺电话',
      body: '店门口牌子写着 (021)62345678 与 021-6234-5678，客服热线 400-800-1234，老店座机号：66554433。',
    },
    expectedCategories: [
      'PHONE_LANDLINE',
      'PHONE_LANDLINE',
      'PHONE_LANDLINE',
      'PHONE_LANDLINE',
    ],
    expectedFlags: ['CONTACT_INFO'],
    forbiddenEcho: ['62345678', '6234-5678', '400-800-1234', '66554433'],
  },
  {
    name: '微信号与 QQ 常见变体（是/冒号/wx/纯数字/wxid_）',
    input: {
      title: '社交联系',
      body: '我的微信是 lin_2026，或者加我 wx：lin_2027，也可以加我微信 12345678、wxid_abc123456，我的QQ号是：987654321。',
    },
    expectedCategories: [
      'SOCIAL_CONTACT',
      'SOCIAL_CONTACT',
      'SOCIAL_CONTACT',
      'SOCIAL_CONTACT',
      'SOCIAL_CONTACT',
    ],
    expectedFlags: ['CONTACT_INFO'],
    forbiddenEcho: ['lin_2026', 'lin_2027', '12345678', 'wxid_abc123456', '987654321'],
  },
  {
    name: '18位身份证号不重复拆分为手机或固话',
    input: {
      title: '证件误抄',
      body: '箱子底部的纸条上抄着 110105199003071380（末段包含1380形似号码前缀）。',
    },
    expectedCategories: ['ID_CARD'],
    expectedFlags: ['PRIVACY'],
    forbiddenEcho: ['110105199003071380'],
  },
  {
    name: '中文街道门牌、小区楼栋单元室、带冒号门牌与英文地址',
    input: {
      title: '长乐路128号',
      body: '我住在阳光小区3栋2单元401室，门口就是平安里12号，我的门牌号：502室，收件地址：12号楼，邮件寄到 221B Baker Street。',
      topicTags: ['散步', '星光大厦B座12楼'],
    },
    expectedCategories: [
      'FINE_ADDRESS',
      'FINE_ADDRESS',
      'FINE_ADDRESS',
      'FINE_ADDRESS',
      'FINE_ADDRESS',
      'FINE_ADDRESS',
      'FINE_ADDRESS',
    ],
    expectedFlags: ['PRIVACY'],
    forbiddenEcho: [
      '长乐路128号',
      '阳光小区3栋2单元401室',
      '平安里12号',
      '502室',
      '12号楼',
      '221B Baker Street',
      '星光大厦B座12楼',
    ],
  },
  {
    name: '标题与正文混合命中联系方式与精确地址并汇总两类后台标签',
    input: {
      title: '联系我 alice.lin@mail.org',
      body: '晚上九点后在建国西路18号院等我，电话 15811223344。',
      topicTags: ['夜风'],
    },
    expectedCategories: ['EMAIL', 'FINE_ADDRESS', 'PHONE_MOBILE'],
    expectedFlags: ['CONTACT_INFO', 'PRIVACY'],
    forbiddenEcho: ['alice.lin@mail.org', '建国西路18号院', '15811223344'],
  },
];

const FROZEN_NEGATIVES = [
  '2026年5月18号，我在北京和上海之间往返，夜里雨落在旧书店的玻璃上。',
  '1998年的冬天，南京梧桐叶铺满了整条林荫道，我在店里2号桌写了一封信。',
  '坐地铁2号线换乘42路公交车，去里斯本海风吹拂的老城广场散步。',
  '我关掉了微信通知，只在日记本里记下今年是 2025 年 10 月 1 日，在成都喝了一杯热茶。',
  '住在海边一栋老房子里，看着伊斯坦布尔的渡轮经过，今年秋天去了旧金山和东京。',
  '江南古城一座老桥下，这座小城三座石桥静静映着水面，周末去市中心书城二楼看书。',
  '明信片寄到北京已经是18号了，我住在上海直到15号才搭火车离开。',
  '那天在图书馆里15号，在回忆里12号，在公园里8号门等了一整晚。',
  '翻开旧课本第1单元 2025年的笔记，点了一杯 coffee@3.5 元一杯的冰美式。',
  'I sent a WeChat message on wechat today, then we walked 5 minutes down the road and just 2 blocks down the street.',
  '🌊雨落在旧书店的玻璃上，雨夜里读书的人都很安静，只有翻页的声音。',
];

describe('U-09 城市故事纯本地隐私风险预检规则（冻结测试集）', () => {
  it('命中全部六类敏感信息且返回脱敏区间与后台分诊标签，绝不回显原文', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      for (const sample of FROZEN_POSITIVES) {
        const result = checkStoryPrivacy(sample.input);
        expect(result.hasRisk, sample.name).toBe(true);
        expect(result.privacyFlags, sample.name).toEqual(sample.expectedFlags);
        expect(
          result.findings.map((item) => item.category),
          sample.name,
        ).toEqual(sample.expectedCategories);

        const serialized = JSON.stringify(result);
        for (const secret of sample.forbiddenEcho) {
          expect(serialized, `${sample.name} 不得回显 ${secret}`).not.toContain(secret);
        }

        for (const finding of result.findings) {
          const sourceText =
            finding.field === 'topicTags'
              ? (sample.input.topicTags ?? []).join('，')
              : sample.input[finding.field];
          const codePoints = Array.from(sourceText);
          expect(finding.start).toBeGreaterThanOrEqual(0);
          expect(finding.end).toBeGreaterThan(finding.start);
          expect(finding.end).toBeLessThanOrEqual(codePoints.length);
        }
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('精确排除全部 49 个种子城市名、普通年份日期、公交地铁、古城叙事与日常中英文词句', () => {
    const cities = JSON.parse(readFileSync(CITIES_JSON_PATH, 'utf8')) as SeedCity[];
    const citySentence = `今年去了${cities.map((c) => c.name).join('、')}旅行，在2024年12月20号回到家里。`;

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    try {
      for (const body of [...FROZEN_NEGATIVES, citySentence]) {
        const result = checkStoryPrivacy({
          title: '城市慢游笔记',
          body,
          topicTags: ['北京', '2026', '散步'],
        });
        expect(result, `不应误报：${body}`).toEqual({
          hasRisk: false,
          privacyFlags: [],
          findings: [],
        });
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('精确裁剪地址前导动词并保留完整楼栋单元室与 emoji 码点偏移', () => {
    const body =
      '🌊我在建国西路18号门口等雨停，路过长乐路128号门前，我住在阳光小区3栋2单元401室，邮箱 alice@example.com-欢迎来信';
    const result = checkStoryPrivacy({ title: '测试标题', body });
    const slices = result.findings.map((f) => Array.from(body).slice(f.start, f.end).join(''));
    expect(slices).toEqual([
      '建国西路18号',
      '长乐路128号',
      '阳光小区3栋2单元401室',
      'alice@example.com',
    ]);
  });

  it('超过 20 条命中时 findings 截断为 20，但跨字段 privacyFlags 仍完整汇总', () => {
    const manyPhones = Array.from({ length: 22 }, (_, i) => `1380000${String(1000 + i)}`).join(' ');
    const result = checkStoryPrivacy({
      title: '多条风险',
      body: manyPhones,
      topicTags: ['星光大厦B座12楼'],
    });
    expect(result.hasRisk).toBe(true);
    expect(result.findings).toHaveLength(20);
    expect(result.privacyFlags).toEqual(['CONTACT_INFO', 'PRIVACY']);
  });
});
