import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OwnStory, StoryPrivacyCheckResult } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  cities: vi.fn(),
  myStory: vi.fn(),
  createStory: vi.fn(),
  updateStory: vi.fn(),
  checkStoryPrivacy: vi.fn(),
  submitStory: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import StoryWriteView from '../src/features/discover/views/StoryWriteView.vue';

const CITY = { id: 'c1', name: '上海', countryCode: 'CN' };

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/discover/write/:id?', name: 'story-write', component: { template: '<div />' } },
      { path: '/discover/mine', name: 'my-stories', component: { template: '<div />' } },
    ],
  });
}

function ownStory(overrides: Partial<OwnStory> = {}): OwnStory {
  return {
    id: 's1',
    title: '街角雨夜',
    body: '雨落在旧书店的玻璃上，店里的人都很安静，只有翻页声。',
    topicTags: ['雨天'],
    acceptsPassageInvites: false,
    city: CITY,
    reviewStatus: 'DRAFT',
    submittedAt: null,
    reviewedAt: null,
    publishedAt: null,
    removedBy: null,
    lastDecisionReason: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('U-09 StoryWriteView 投稿前本地隐私风险预检交互', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    apiMocks.cities.mockResolvedValue([CITY]);
  });

  it('无隐私风险时点击「提交审核」直接完成提交且不弹出风险卡', async () => {
    const router = makeRouter();
    await router.push('/discover/write');
    await router.isReady();

    const created = ownStory();
    const submitted = ownStory({ reviewStatus: 'PENDING', submittedAt: '2026-12-18T10:00:00.000Z' });
    apiMocks.createStory.mockResolvedValue(created);
    apiMocks.checkStoryPrivacy.mockResolvedValue({
      hasRisk: false,
      privacyFlags: [],
      findings: [],
    } satisfies StoryPrivacyCheckResult);
    apiMocks.submitStory.mockResolvedValue(submitted);

    const wrapper = mount(StoryWriteView, { global: { plugins: [router] } });
    await flushPromises();

    await wrapper.get('#story-title').setValue(created.title);
    await wrapper.get('#story-body').setValue(created.body);
    await wrapper.get('#story-tags').setValue('雨天');

    const submitButton = wrapper.findAll('button').find((b) => b.text() === '提交审核');
    expect(submitButton).toBeTruthy();
    await submitButton!.trigger('click');
    await flushPromises();

    expect(apiMocks.createStory).toHaveBeenCalledTimes(1);
    expect(apiMocks.checkStoryPrivacy).toHaveBeenCalledWith('s1');
    expect(apiMocks.submitStory).toHaveBeenCalledWith('s1');
    expect(wrapper.find('[data-testid="privacy-precheck-card"]').exists()).toBe(false);
    expect(wrapper.text()).toContain('已提交审核');
  });

  it('检测到隐私风险时展示非阻断提示卡（不含原文），支持「返回修改」、编辑自动消隐与「确认无误并提交」', async () => {
    const router = makeRouter();
    await router.push('/discover/write/s1');
    await router.isReady();

    const riskyDraft = ownStory({
      body: '雨落在旧书店玻璃上，我的电话是 13912345678，住在建国西路18号，欢迎联系。',
    });
    const cleanedDraft = ownStory({
      body: '2026年5月18号我在北京旧书店避雨，店里很安静，只有翻页声。',
    });
    apiMocks.myStory.mockResolvedValue(riskyDraft);
    apiMocks.updateStory.mockResolvedValue(cleanedDraft);
    apiMocks.checkStoryPrivacy.mockResolvedValue({
      hasRisk: true,
      privacyFlags: ['CONTACT_INFO', 'PRIVACY'],
      findings: [
        {
          category: 'PHONE_MOBILE',
          flag: 'CONTACT_INFO',
          field: 'body',
          start: 16,
          end: 27,
          suggestion: '疑似包含手机号码，建议删除或改写为不带号码的表述，以免公开后被骚扰。',
        },
        {
          category: 'FINE_ADDRESS',
          flag: 'PRIVACY',
          field: 'body',
          start: 31,
          end: 37,
          suggestion: '疑似包含门牌号、小区楼栋或房间号等精确住址，建议仅保留城市或街区意象。',
        },
      ],
    } satisfies StoryPrivacyCheckResult);
    apiMocks.submitStory.mockResolvedValue(
      ownStory({ ...riskyDraft, reviewStatus: 'PENDING', submittedAt: '2026-12-18T10:00:00.000Z' }),
    );

    const wrapper = mount(StoryWriteView, { global: { plugins: [router] } });
    await flushPromises();

    // 1. 点击提交审核触发预检并展示非阻断卡片（不直接 submit）
    const submitButton = wrapper.findAll('button').find((b) => b.text() === '提交审核');
    await submitButton!.trigger('click');
    await flushPromises();

    expect(apiMocks.submitStory).not.toHaveBeenCalled();
    const card = wrapper.get('[data-testid="privacy-precheck-card"]');
    expect(card.text()).toContain('手机号码');
    expect(card.text()).toContain('详细门牌或楼栋');
    expect(card.text()).toContain('正文 第 17–27 字');
    expect(card.text()).not.toContain('13912345678');
    expect(card.text()).not.toContain('建国西路18号');

    // 2. 点击「返回修改」隐藏卡片且不提交
    await card.findAll('button').find((b) => b.text() === '返回修改')!.trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="privacy-precheck-card"]').exists()).toBe(false);
    expect(apiMocks.submitStory).not.toHaveBeenCalled();

    // 3. 再次点击「提交审核」出现卡片后，点击「确认无误并提交」完成提交
    await submitButton!.trigger('click');
    await flushPromises();
    const cardAgain = wrapper.get('[data-testid="privacy-precheck-card"]');
    await cardAgain.findAll('button').find((b) => b.text() === '确认无误并提交')!.trigger('click');
    await flushPromises();
    expect(apiMocks.submitStory).toHaveBeenCalledWith('s1');
    expect(wrapper.text()).toContain('已提交审核');
  });

  it('手动点击「隐私预检」若存在未保存修改则先保存再预检，编辑内容后自动清除旧风险卡', async () => {
    const router = makeRouter();
    await router.push('/discover/write/s1');
    await router.isReady();

    const initial = ownStory();
    const edited = ownStory({ body: '我在长乐路128号门前避雨，听到屋檐下水滴落在青石板上。' });
    apiMocks.myStory.mockResolvedValue(initial);
    apiMocks.updateStory.mockResolvedValue(edited);
    apiMocks.checkStoryPrivacy
      .mockResolvedValueOnce({
        hasRisk: true,
        privacyFlags: ['PRIVACY'],
        findings: [
          {
            category: 'FINE_ADDRESS',
            flag: 'PRIVACY',
            field: 'body',
            start: 2,
            end: 8,
            suggestion: '疑似包含门牌号、小区楼栋或房间号等精确住址，建议仅保留城市或街区意象。',
          },
        ],
      })
      .mockResolvedValueOnce({
        hasRisk: false,
        privacyFlags: [],
        findings: [],
      });

    const wrapper = mount(StoryWriteView, { global: { plugins: [router] } });
    await flushPromises();

    await wrapper.get('#story-body').setValue(edited.body);
    await wrapper.findAll('button').find((b) => b.text() === '隐私预检')!.trigger('click');
    await flushPromises();

    expect(apiMocks.updateStory).toHaveBeenCalledWith('s1', {
      title: initial.title,
      body: edited.body,
      topicTags: initial.topicTags,
      cityId: CITY.id,
      acceptsPassageInvites: false,
    });
    expect(wrapper.find('[data-testid="privacy-precheck-card"]').exists()).toBe(true);

    // 修改正文后旧风险卡立即清空，再点一次「隐私预检」通过提示
    await wrapper.get('#story-body').setValue('2026年5月18号我在北京旧书店避雨，只有书页翻动声。');
    await flushPromises();
    expect(wrapper.find('[data-testid="privacy-precheck-card"]').exists()).toBe(false);

    await wrapper.findAll('button').find((b) => b.text() === '隐私预检')!.trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('本地隐私预检通过');
  });

  it('预检在途期间锁定输入、提示互斥清理，并在路由 storyId 切换时重置重载', async () => {
    const router = makeRouter();
    await router.push('/discover/write/s1');
    await router.isReady();

    const storyOne = ownStory({ id: 's1', title: '第一篇草稿' });
    const storyTwo = ownStory({ id: 's2', title: '第二篇草稿' });
    apiMocks.myStory.mockResolvedValueOnce(storyOne).mockResolvedValueOnce(storyTwo);

    let resolveCheck!: (value: StoryPrivacyCheckResult) => void;
    apiMocks.checkStoryPrivacy.mockImplementationOnce(
      () =>
        new Promise<StoryPrivacyCheckResult>((resolve) => {
          resolveCheck = resolve;
        }),
    );

    const wrapper = mount(StoryWriteView, { global: { plugins: [router] } });
    await flushPromises();

    // 1. 触发校验错误后再改回合规并保存：错误提示与成功提示互斥，不会同屏出现
    await wrapper.get('#story-title').setValue('');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.form-alert').exists()).toBe(true);
    expect(wrapper.find('.form-success').exists()).toBe(false);

    await wrapper.get('#story-title').setValue(storyOne.title);
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.find('.form-alert').exists()).toBe(false);
    expect(wrapper.find('.form-success').exists()).toBe(true);

    // 2. 预检在途期间输入框被锁定禁用
    await wrapper.findAll('button').find((b) => b.text() === '隐私预检')!.trigger('click');
    await flushPromises();
    expect((wrapper.get('#story-body').element as HTMLTextAreaElement).disabled).toBe(true);
    resolveCheck({ hasRisk: false, privacyFlags: [], findings: [] });
    await flushPromises();
    expect((wrapper.get('#story-body').element as HTMLTextAreaElement).disabled).toBe(false);

    // 3. 路由切换至另一篇草稿时自动重置并重新加载
    await router.push('/discover/write/s2');
    await flushPromises();
    expect(apiMocks.myStory).toHaveBeenCalledWith('s2');
    expect((wrapper.get('#story-title').element as HTMLInputElement).value).toBe('第二篇草稿');
  });
});
