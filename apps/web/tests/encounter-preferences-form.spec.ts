import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import EncounterPreferencesForm from '../src/features/settings/components/EncounterPreferencesForm.vue';

const mocks = vi.hoisted(() => ({
  profileMe: vi.fn(),
  cities: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('../src/shared/api/client', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('../src/shared/api/client');
  return {
    ...actual,
    api: {
      profileMe: mocks.profileMe,
      cities: mocks.cities,
      updateProfile: mocks.updateProfile,
    },
  };
});

function profile() {
  return {
    userId: 'user-1',
    nickname: '旅人',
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
    },
  };
}

async function mountForm() {
  const wrapper = mount(EncounterPreferencesForm);
  await flushPromises();
  return wrapper;
}

describe('相遇偏好表单', () => {
  beforeEach(() => {
    mocks.profileMe.mockResolvedValue(profile());
    mocks.cities.mockResolvedValue([]);
    mocks.updateProfile.mockResolvedValue(profile());
  });

  it('语言、想遇到的性别、想遇到的年龄段用下拉菜单添加，已选项可移除', async () => {
    const wrapper = await mountForm();

    const language = wrapper.get('#enc-language');
    expect(language.element.tagName).toBe('SELECT');
    await language.setValue('ja');
    expect(wrapper.get('[aria-label="已选语言"]').text()).toContain('ja');
    // 添加后下拉回到“不限”，已选项不再作为可重复添加的选项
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
  });

  it('语言最多 5 项：选满后下拉禁用，不会超过上限', async () => {
    const wrapper = await mountForm();

    for (const lang of ['zh', 'en', 'ja', 'ko', 'es']) {
      await wrapper.get('#enc-language').setValue(lang);
    }

    const items = wrapper.get('[aria-label="已选语言"]').findAll('li');
    expect(items).toHaveLength(5);
    expect(wrapper.get('#enc-language').attributes('disabled')).toBeDefined();
  });

  it('感兴趣的话题是可反复切换的胶囊按钮，最多 5 项', async () => {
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

    for (let index = 0; index < 5; index += 1) {
      await wrapper.findAll('.topic-pill')[index]!.trigger('click');
    }
    const after = wrapper.findAll('.topic-pill');
    expect(after.slice(0, 5).every((pill) => pill.attributes('aria-pressed') === 'true')).toBe(true);
    // 第 6 项不可再加，且已选项仍可取消
    expect(after[5]!.attributes('disabled')).toBeDefined();
    expect(after[0]!.attributes('disabled')).toBeUndefined();
  });

  it('保存时提交已选的语言、性别范围、年龄范围与话题', async () => {
    const wrapper = await mountForm();

    await wrapper.get('#enc-language').setValue('ja');
    await wrapper.get('#enc-gender-range').setValue('FEMALE');
    await wrapper.get('#enc-age-range').setValue('AGE_25_34');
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
        }),
      }),
    );
  });

  it('词表替换后，历史偏好里的旧话题被过滤，不显示也不回传', async () => {
    mocks.profileMe.mockResolvedValue({ ...profile(), topicTags: ['城市日常', '写作'] });
    const wrapper = await mountForm();

    const selected = wrapper.findAll('.topic-pill.is-selected');
    expect(selected).toHaveLength(1);
    expect(selected[0]!.text()).toBe('写作');

    await wrapper.get('form').trigger('submit');
    await flushPromises();
    expect(mocks.updateProfile).toHaveBeenCalledWith(
      expect.objectContaining({ topicTags: ['写作'] }),
    );
  });
});
