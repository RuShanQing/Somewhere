import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EncounterPreferencesForm from '../src/features/settings/components/EncounterPreferencesForm.vue';
import { TOPIC_OPTIONS } from '../src/shared/profile/topics';

const DEFAULT_TAXONOMY = {
  topics: TOPIC_OPTIONS.map((code, index) => ({
    id: `topic-${index}`,
    kind: 'TOPIC' as const,
    code,
    label: code,
    sortOrder: index + 1,
  })),
  languages: [
    ['zh', '中文 (zh)'],
    ['en', '英语 (en)'],
    ['ja', '日语 (ja)'],
    ['ko', '韩语 (ko)'],
    ['es', '西班牙语 (es)'],
    ['fr', '法语 (fr)'],
    ['de', '德语 (de)'],
    ['pt', '葡萄牙语 (pt)'],
    ['ru', '俄语 (ru)'],
    ['ar', '阿拉伯语 (ar)'],
    ['hi', '印地语 (hi)'],
    ['it', '意大利语 (it)'],
  ].map(([code, label], index) => ({
    id: `lang-${index}`,
    kind: 'LANGUAGE' as const,
    code: code!,
    label: label!,
    sortOrder: index + 1,
  })),
};

const mocks = vi.hoisted(() => ({
  profileMe: vi.fn(),
  cities: vi.fn(),
  taxonomy: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('../src/shared/api/client', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('../src/shared/api/client');
  return {
    ...actual,
    api: {
      profileMe: mocks.profileMe,
      cities: mocks.cities,
      taxonomy: mocks.taxonomy,
      updateProfile: mocks.updateProfile,
    },
  };
});

function profile() {
  return {
    userId: 'user-1',
    nickname: '旅人',
    bio: null,
    avatar: null,
    gender: null,
    ageBand: null,
    languages: [],
    topicTags: [],
    encounterPreferences: {
      participate: true,
      genderRange: [],
      ageBandRange: [],
      excludedCityIds: [],
      excludedTopicTags: [],
    },
    deprecatedTaxonomy: { topics: [], languages: [] },
  };
}

async function mountForm() {
  const wrapper = mount(EncounterPreferencesForm);
  await flushPromises();
  return wrapper;
}

describe('相遇偏好表单', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.profileMe.mockResolvedValue(profile());
    mocks.cities.mockResolvedValue([]);
    mocks.taxonomy.mockResolvedValue(DEFAULT_TAXONOMY);
    mocks.updateProfile.mockResolvedValue(profile());
  });

  it('语言、想遇到的性别、想遇到的年龄段与排除话题用下拉菜单添加，已选项可移除', async () => {
    const wrapper = await mountForm();

    const language = wrapper.get('#enc-language');
    expect(language.element.tagName).toBe('SELECT');
    await language.setValue('ja');
    expect(wrapper.get('[aria-label="已选语言"]').text()).toContain('ja');
    expect((wrapper.get('#enc-language').element as HTMLSelectElement).value).toBe('');
    expect(
      wrapper
        .get('#enc-language')
        .findAll('option')
        .map((option) => option.attributes('value')),
    ).not.toContain('ja');

    const gender = wrapper.get('#enc-gender-range');
    expect(gender.element.tagName).toBe('SELECT');
    await gender.setValue('FEMALE');
    expect(wrapper.get('[aria-label="已选性别"]').text()).toContain('女');
    await wrapper.get('[aria-label="移除女"]').trigger('click');
    expect(wrapper.find('[aria-label="已选性别"]').exists()).toBe(false);

    const age = wrapper.get('#enc-age-range');
    expect(age.element.tagName).toBe('SELECT');
    await age.setValue('AGE_25_34');
    expect(wrapper.get('[aria-label="已选年龄段"]').text()).toContain('25–34');
    await wrapper.get('[aria-label="移除25–34"]').trigger('click');
    expect(wrapper.find('[aria-label="已选年龄段"]').exists()).toBe(false);

    const excluded = wrapper.get('#enc-excluded-topics');
    expect(excluded.element.tagName).toBe('SELECT');
    await excluded.setValue('动漫');
    expect(wrapper.get('[aria-label="已排除话题"]').text()).toContain('动漫');
    await wrapper.get('[aria-label="移除动漫"]').trigger('click');
    expect(wrapper.find('[aria-label="已排除话题"]').exists()).toBe(false);
  });

  it('语言最多 5 项、排除话题最多 10 项：选满后下拉禁用，不会超过上限', async () => {
    const wrapper = await mountForm();

    for (const lang of ['zh', 'en', 'ja', 'ko', 'es']) {
      await wrapper.get('#enc-language').setValue(lang);
    }

    expect(wrapper.get('[aria-label="已选语言"]').findAll('li')).toHaveLength(5);
    expect(wrapper.get('#enc-language').attributes('disabled')).toBeDefined();

    for (const topic of ['语言', '宠物', '大自然', '诗', '冒险', '气候', '手工艺', '素食', '写作', '动漫']) {
      await wrapper.get('#enc-excluded-topics').setValue(topic);
    }
    expect(wrapper.get('[aria-label="已排除话题"]').findAll('li')).toHaveLength(10);
    expect(wrapper.get('#enc-excluded-topics').attributes('disabled')).toBeDefined();
  });

  it('感兴趣的话题是可反复切换的胶囊按钮，最多 8 项', async () => {
    const wrapper = await mountForm();

    const pills = wrapper.findAll('.topic-pill');
    expect(pills).toHaveLength(27);
    expect(pills[0]!.text()).toBe('语言');
    expect(pills[0]!.attributes('aria-pressed')).toBe('false');

    await pills[0]!.trigger('click');
    expect(wrapper.findAll('.topic-pill')[0]!.attributes('aria-pressed')).toBe('true');
    expect(wrapper.findAll('.topic-pill')[0]!.classes()).toContain('is-selected');

    await wrapper.findAll('.topic-pill')[0]!.trigger('click');
    expect(wrapper.findAll('.topic-pill')[0]!.attributes('aria-pressed')).toBe('false');

    for (let index = 0; index < 8; index += 1) {
      await wrapper.findAll('.topic-pill')[index]!.trigger('click');
    }
    const after = wrapper.findAll('.topic-pill');
    expect(after.slice(0, 8).every((pill) => pill.attributes('aria-pressed') === 'true')).toBe(true);
    // 第 9 项不可再加，且已选项仍可取消
    expect(after[8]!.attributes('disabled')).toBeDefined();
    expect(after[0]!.attributes('disabled')).toBeUndefined();
  });

  it('保存时提交已选的语言、性别范围、年龄范围、话题与排除话题', async () => {
    const wrapper = await mountForm();

    await wrapper.get('#enc-language').setValue('ja');
    await wrapper.get('#enc-gender-range').setValue('FEMALE');
    await wrapper.get('#enc-age-range').setValue('AGE_25_34');
    await wrapper.get('#enc-excluded-topics').setValue('魔术');
    await wrapper.findAll('.topic-pill')[0]!.trigger('click');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        languages: ['ja'],
        topicTags: ['语言'],
        encounterPreferences: expect.objectContaining({
          genderRange: ['FEMALE'],
          ageBandRange: ['AGE_25_34'],
          excludedTopicTags: ['魔术'],
        }),
      }),
    );
  });

  it('词表替换后，历史偏好里的旧话题与无效排除话题被过滤，不显示也不回传', async () => {
    mocks.profileMe.mockResolvedValue({
      ...profile(),
      topicTags: ['城市日常', '写作'],
      encounterPreferences: {
        ...profile().encounterPreferences,
        excludedTopicTags: ['未知词', '气候'],
      },
    });
    const wrapper = await mountForm();

    const selected = wrapper.findAll('.topic-pill.is-selected');
    expect(selected).toHaveLength(1);
    expect(selected[0]!.text()).toBe('写作');
    expect(wrapper.get('[aria-label="已排除话题"]').text()).toContain('气候');
    expect(wrapper.get('[aria-label="已排除话题"]').text()).not.toContain('未知词');

    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        topicTags: ['写作'],
        encounterPreferences: expect.objectContaining({
          excludedTopicTags: ['气候'],
        }),
      }),
    );
  });

  it('A-07 动态词表：新增词条可选，已软停用历史词条平滑回显并可保留或移除', async () => {
    mocks.taxonomy.mockResolvedValue({
      topics: [
        { id: 't1', kind: 'TOPIC', code: '写作', label: '写作', sortOrder: 1 },
        { id: 't2', kind: 'TOPIC', code: '胶片', label: '胶片摄影', sortOrder: 2 },
      ],
      languages: [{ id: 'l1', kind: 'LANGUAGE', code: 'zh', label: '中文 (zh)', sortOrder: 1 }],
    });
    mocks.profileMe.mockResolvedValue({
      ...profile(),
      languages: ['sv', 'zh'],
      topicTags: ['魔术', '写作'],
      encounterPreferences: {
        ...profile().encounterPreferences,
        excludedTopicTags: ['魔术'],
      },
      deprecatedTaxonomy: {
        topics: [{ code: '魔术', label: '魔术' }],
        languages: [{ code: 'sv', label: '瑞典语 (sv)' }],
      },
    });
    const wrapper = await mountForm();

    expect(wrapper.findAll('.topic-pill').map((p) => p.text())).toEqual([
      '写作',
      '胶片摄影',
      '魔术（已停用）',
    ]);
    expect(wrapper.get('[aria-label="已选语言"]').text()).toContain('瑞典语 (sv)（已停用）');
    expect(wrapper.get('[aria-label="已排除话题"]').text()).toContain('魔术（已停用）');

    await wrapper.findAll('.topic-pill')[1]!.trigger('click');
    mocks.updateProfile.mockResolvedValueOnce({
      ...profile(),
      languages: ['sv', 'zh'],
      topicTags: ['魔术', '写作', '胶片'],
      encounterPreferences: {
        ...profile().encounterPreferences,
        excludedTopicTags: ['魔术'],
      },
      deprecatedTaxonomy: {
        topics: [{ code: '魔术', label: '魔术' }],
        languages: [{ code: 'sv', label: '瑞典语 (sv)' }],
      },
    });
    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        languages: ['sv', 'zh'],
        topicTags: ['魔术', '写作', '胶片'],
        encounterPreferences: expect.objectContaining({
          excludedTopicTags: ['魔术'],
        }),
      }),
    );

    await wrapper.get('[aria-label="移除瑞典语 (sv)（已停用）"]').trigger('click');
    expect(wrapper.get('[aria-label="已选语言"]').text()).not.toContain('瑞典语');
    expect(
      wrapper
        .get('#enc-language')
        .findAll('option')
        .map((opt) => opt.attributes('value')),
    ).not.toContain('sv');
  });
});
