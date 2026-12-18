import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type LiteratureCard, type LiteratureDetail } from '../src/shared/api/client';

const apiMocks = vi.hoisted(() => ({
  literature: vi.fn(),
  literatureDetail: vi.fn(),
  literatureSimilar: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import LiteratureArchiveView from '../src/features/literature/views/LiteratureArchiveView.vue';
import LiteratureDetailView from '../src/features/literature/views/LiteratureDetailView.vue';
import { readValidForm } from '../src/features/literature/options';

function makeCard(workId: string, overrides: Partial<LiteratureCard> = {}): LiteratureCard {
  return {
    workId,
    versionId: `ver-${workId}`,
    title: `作品 ${workId}`,
    authorName: '测试作者',
    form: 'ESSAY',
    mood: 'ORDINARY_DAYS',
    displayLanguage: 'zh-Hans',
    sourceEdition: '示例版',
    ...overrides,
  };
}

function makeDetail(workId: string, overrides: Partial<LiteratureDetail> = {}): LiteratureDetail {
  return {
    ...makeCard(workId, overrides),
    originalTitle: null,
    originalLanguage: 'zh-Hans',
    bodyMarkdown: `${workId} 正文第一段。\n\n${workId} 正文第二段。`,
    publishedAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  };
}

function makeRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/map', name: 'map', component: { template: '<div />' } },
      { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
      { path: '/discover/literature', name: 'literature', component: { template: '<div />' } },
      {
        path: '/discover/literature/archive',
        name: 'literature-archive',
        component: LiteratureArchiveView,
      },
      {
        path: '/discover/literature/:workId',
        name: 'literature-detail',
        component: LiteratureDetailView,
      },
      { path: '/discover/stories/:id', name: 'story-detail', component: { template: '<div />' } },
    ],
  });
}

async function mountRoute(path: string) {
  const router = makeRouter();
  await router.push(path);
  await router.isReady();
  const AppShell = { template: '<RouterView />' };
  const wrapper = mount(AppShell, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  apiMocks.literature.mockResolvedValue({
    items: [makeCard('work-a')],
    nextCursor: null,
  });
  apiMocks.literatureDetail.mockResolvedValue(makeDetail('work-a'));
  apiMocks.literatureSimilar.mockResolvedValue({
    items: [makeCard('work-b', { title: '相近来信 B', mood: 'CITY_AND_DISTANCE' })],
    strategy: 'STATIC_VECTOR',
  });
});

describe('LiteratureArchiveView 心境与文体快捷筛选', () => {
  it('readValidForm 规范化大写机器值与小写 slug，拒绝非法输入', () => {
    expect(readValidForm('POEM')).toBe('POEM');
    expect(readValidForm('poem')).toBe('POEM');
    expect(readValidForm('  letter  ')).toBe('LETTER');
    for (const invalid of ['NOVEL', 'Poem', '', undefined, null, 42]) {
      expect(readValidForm(invalid)).toBe('');
    }
  });

  it('支持大小写/slug 查询预填，点击快捷按钮同步 URL 且只触发单次请求（重复点击不重发）', async () => {
    const { wrapper, router } = await mountRoute(
      '/discover/literature/archive?form=poem&mood=solitude-and-aloneness',
    );
    expect(apiMocks.literature).toHaveBeenCalledTimes(1);
    expect(apiMocks.literature).toHaveBeenCalledWith({
      form: 'POEM',
      mood: 'SOLITUDE_AND_ALONENESS',
      limit: 12,
    });
    expect(wrapper.find('[data-testid="archive-active-filter"]').text()).toContain('文体：诗歌');
    expect(wrapper.find('[data-testid="archive-active-filter"]').text()).toContain('心境：孤独与独处');

    const letterPill = wrapper
      .find('[data-testid="archive-form-pills"]')
      .findAll('button')
      .find((btn) => btn.text() === '书信');
    await letterPill!.trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({
      form: 'LETTER',
      mood: 'SOLITUDE_AND_ALONENESS',
    });
    expect(apiMocks.literature).toHaveBeenCalledTimes(2);
    expect(apiMocks.literature).toHaveBeenLastCalledWith({
      form: 'LETTER',
      mood: 'SOLITUDE_AND_ALONENESS',
      limit: 12,
    });

    // 外部路由变更触发同步加载
    await router.push('/discover/literature/archive?mood=CITY_AND_DISTANCE');
    await flushPromises();
    expect(apiMocks.literature).toHaveBeenCalledTimes(3);
    expect(apiMocks.literature).toHaveBeenLastCalledWith({
      mood: 'CITY_AND_DISTANCE',
      limit: 12,
    });

    // 重复点击当前已生效按钮不重复触发请求
    await wrapper
      .find('[data-testid="archive-mood-pills"]')
      .findAll('button')
      .find((btn) => btn.text() === '城市与远方')!
      .trigger('click');
    await flushPromises();
    expect(apiMocks.literature).toHaveBeenCalledTimes(3);

    // 点击清除恢复无筛选
    const clearButton = wrapper.findAll('button').find((btn) => btn.text() === '清除');
    await clearButton!.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({});
    expect(apiMocks.literature).toHaveBeenLastCalledWith({ limit: 12 });
    expect(wrapper.find('[data-testid="archive-active-filter"]').exists()).toBe(false);
  });

  it('修改 select 未提交时：快捷按钮高亮、筛选摘要、详情返回参数与翻页仍使用已生效条件', async () => {
    apiMocks.literature
      .mockResolvedValueOnce({
        items: [makeCard('page-1', { form: 'ESSAY' })],
        nextCursor: 'cursor-1',
      })
      .mockResolvedValueOnce({
        items: [makeCard('page-2', { form: 'ESSAY' })],
        nextCursor: null,
      });

    const { wrapper } = await mountRoute('/discover/literature/archive?form=ESSAY');
    expect(apiMocks.literature).toHaveBeenCalledTimes(1);

    // 用户改动下拉框但尚未点击「筛选」
    await wrapper.find('#literature-form-filter').setValue('POEM');
    await wrapper.find('#literature-mood-filter').setValue('CITY_AND_DISTANCE');
    await flushPromises();

    expect(wrapper.find('[data-testid="archive-active-filter"]').text()).toBe('当前筛选：文体：散文');
    const essayPill = wrapper
      .find('[data-testid="archive-form-pills"]')
      .findAll('button')
      .find((btn) => btn.text() === '散文');
    const poemPill = wrapper
      .find('[data-testid="archive-form-pills"]')
      .findAll('button')
      .find((btn) => btn.text() === '诗歌');
    expect(essayPill?.attributes('aria-pressed')).toBe('true');
    expect(poemPill?.attributes('aria-pressed')).toBe('false');
    expect(wrapper.find('.card-link').attributes('href')).toBe(
      '/discover/literature/page-1?from=archive&form=ESSAY',
    );

    // 点击「继续翻档案」必须携带旧生效条件 ESSAY + cursor-1，而非未提交的 POEM
    const loadMoreBtn = wrapper.findAll('button').find((btn) => btn.text() === '继续翻档案');
    await loadMoreBtn!.trigger('click');
    await flushPromises();
    expect(apiMocks.literature).toHaveBeenNthCalledWith(2, {
      form: 'ESSAY',
      cursor: 'cursor-1',
      limit: 12,
    });
  });
});

describe('LiteratureDetailView 相似心境关联阅读', () => {
  it('加载详情后自动获取相似作品，点击关联卡在同视图切换至新作品且不继承 StoryWindow 参数', async () => {
    apiMocks.literatureDetail.mockImplementation(async (workId: string) =>
      makeDetail(workId, { title: `作品标题 ${workId}` }),
    );
    apiMocks.literatureSimilar.mockImplementation(async (workId: string) =>
      workId === 'work-a'
        ? {
            items: [makeCard('work-b', { title: '相近来信 B', form: 'LETTER', mood: 'CITY_AND_DISTANCE' })],
            strategy: 'STATIC_VECTOR',
          }
        : {
            items: [],
            strategy: 'TAG_FALLBACK',
          },
    );

    const { wrapper, router } = await mountRoute(
      '/discover/literature/work-a?from=archive&mood=ORDINARY_DAYS&window=open&story=s1&seen=s1',
    );
    expect(apiMocks.literatureDetail).toHaveBeenCalledWith('work-a');
    expect(apiMocks.literatureSimilar).toHaveBeenCalledWith('work-a', { limit: 4 });
    expect(wrapper.find('[data-testid="literature-similar-section"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('相近来信 B');

    const link = wrapper.find('[data-testid="literature-similar-list"] a');
    await link.trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.params.workId).toBe('work-b');
    expect(router.currentRoute.value.query).toEqual({
      from: 'archive',
      mood: 'ORDINARY_DAYS',
    });
    expect(apiMocks.literatureDetail).toHaveBeenCalledWith('work-b');
    expect(apiMocks.literatureSimilar).toHaveBeenCalledWith('work-b', { limit: 4 });
    expect(wrapper.get('h1.work-title').text()).toBe('作品标题 work-b');
    expect(wrapper.find('[data-testid="literature-similar-empty"]').exists()).toBe(true);

    // 离开详情页切换到档案页时，绝不请求 literatureDetail('')
    const detailCallsBeforeLeave = apiMocks.literatureDetail.mock.calls.length;
    await router.push('/discover/literature/archive');
    await flushPromises();
    expect(apiMocks.literatureDetail).toHaveBeenCalledTimes(detailCallsBeforeLeave);
  });

  it('快速切换作品时晚到的旧相似响应会被丢弃，不覆盖当前作品推荐', async () => {
    let resolveSimilarA!: (value: { items: LiteratureCard[]; strategy: 'STATIC_VECTOR' }) => void;
    const pendingSimilarA = new Promise<{ items: LiteratureCard[]; strategy: 'STATIC_VECTOR' }>(
      (resolve) => {
        resolveSimilarA = resolve;
      },
    );

    apiMocks.literatureDetail.mockImplementation(async (workId: string) =>
      makeDetail(workId, { title: `标题 ${workId}` }),
    );
    apiMocks.literatureSimilar.mockImplementation((workId: string) => {
      if (workId === 'work-a') {
        return pendingSimilarA;
      }
      return Promise.resolve({
        items: [makeCard('work-b-sim', { title: 'B 的当前推荐' })],
        strategy: 'STATIC_VECTOR',
      });
    });

    const { wrapper, router } = await mountRoute('/discover/literature/work-a');
    await router.push('/discover/literature/work-b');
    await flushPromises();
    expect(wrapper.text()).toContain('B 的当前推荐');

    // 旧 work-a 的相似响应晚到
    resolveSimilarA({
      items: [makeCard('stale-a-sim', { title: '过期的 A 推荐' })],
      strategy: 'STATIC_VECTOR',
    });
    await flushPromises();

    expect(wrapper.text()).toContain('B 的当前推荐');
    expect(wrapper.text()).not.toContain('过期的 A 推荐');
  });

  it('源作品 404 时绝不请求相似接口；相似失败保留正文且支持重试', async () => {
    apiMocks.literatureDetail.mockRejectedValueOnce(
      new ApiError('RESOURCE_NOT_ACCESSIBLE', 404, '当前内容不可访问'),
    );
    const missing = await mountRoute('/discover/literature/withdrawn-work');
    expect(apiMocks.literatureSimilar).not.toHaveBeenCalled();
    expect(missing.wrapper.text()).toContain('这篇作品现在不可公开阅读');

    vi.clearAllMocks();
    apiMocks.literatureDetail.mockResolvedValue(makeDetail('work-ok', { title: '可阅读正文' }));
    apiMocks.literatureSimilar
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({
        items: [makeCard('work-recovered', { title: '重连后的相似作品' })],
        strategy: 'TAG_FALLBACK',
      });

    const recovered = await mountRoute('/discover/literature/work-ok');
    expect(recovered.wrapper.get('h1.work-title').text()).toBe('可阅读正文');
    expect(recovered.wrapper.text()).toContain('相似来信暂时没有读出来，正文仍可继续阅读。');

    const retry = recovered.wrapper
      .find('[data-testid="literature-similar-section"]')
      .findAll('button')
      .find((node) => node.text() === '重新读取');
    await retry!.trigger('click');
    await flushPromises();
    expect(recovered.wrapper.text()).toContain('重连后的相似作品');
  });
});
