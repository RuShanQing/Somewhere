import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_WRITING_PROMPT } from '../src/features/post-office/writing-prompts';
import PostageCollection from '../src/features/post-office/components/PostageCollection.vue';
import PostOfficeAside from '../src/features/post-office/components/PostOfficeAside.vue';
import PostalSummary from '../src/features/post-office/components/PostalSummary.vue';
import ReceptionStatus from '../src/features/post-office/components/ReceptionStatus.vue';
import WritingPrompt from '../src/features/post-office/components/WritingPrompt.vue';

afterEach(() => {
  vi.restoreAllMocks();
});

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/post-office/compose/:id?', name: 'compose', component: { template: '<div />' } },
      { path: '/settings', name: 'settings', component: { template: '<div />' } },
    ],
  });
}

async function readyRouter() {
  const router = makeRouter();
  await router.push('/');
  await router.isReady();
  return router;
}

describe('PostalSummary', () => {
  it('今日邮务只显示传入的真实数量', () => {
    const wrapper = mount(PostalSummary, {
      props: { incoming: 2, inTransit: 1, drafts: 4 },
    });

    const counts = wrapper.findAll('.summary-count').map((node) => node.text());
    expect(counts).toEqual(['2', '1', '4']);
    expect(wrapper.text()).toContain('新来信');
    expect(wrapper.text()).toContain('在路上');
    expect(wrapper.text()).toContain('草稿');
  });

  it('数据未到时不把 0 当默认值', () => {
    const wrapper = mount(PostalSummary);

    const counts = wrapper.findAll('.summary-count').map((node) => node.text());
    expect(counts).toEqual(['—', '—', '—']);
    expect(wrapper.text()).not.toContain('0');
  });
});

describe('ReceptionStatus', () => {
  it('三种状态与设置页用同一套文案', async () => {
    const router = await readyRouter();
    const cases = [
      { mode: 'OPEN', label: '愿意接新信' },
      { mode: 'RESTING', label: '休息中' },
      { mode: 'CLOSED', label: '关闭' },
    ] as const;

    for (const item of cases) {
      const wrapper = mount(ReceptionStatus, {
        props: { mode: item.mode },
        global: { plugins: [router] },
      });

      expect(wrapper.text()).toContain(item.label);
      expect(wrapper.attributes('data-mode')).toBeUndefined();
      expect(wrapper.find('.reception-state').attributes('data-mode')).toBe(item.mode);
      expect(wrapper.find('a').attributes('href')).toBe('/settings');
      expect(wrapper.text()).toContain('调整接信状态');
    }
  });

  it('未读取时给出中立占位，且不提供就地开关', async () => {
    const router = await readyRouter();
    const wrapper = mount(ReceptionStatus, {
      props: { mode: null },
      global: { plugins: [router] },
    });

    expect(wrapper.text()).toContain('尚未读取');
    expect(wrapper.findAll('input')).toHaveLength(0);
    expect(wrapper.findAll('button')).toHaveLength(0);
  });
});

describe('WritingPrompt', () => {
  it('默认使用静态配置里的灵感', () => {
    const wrapper = mount(WritingPrompt, { global: { plugins: [makeRouter()] } });
    expect(wrapper.text()).toContain(DEFAULT_WRITING_PROMPT.title);
    expect(wrapper.text()).toContain(DEFAULT_WRITING_PROMPT.hint);
  });

  it('点击灵感只跳到写信页，不创建也不发送', async () => {
    const router = await readyRouter();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const wrapper = mount(WritingPrompt, {
      props: { prompt: { id: 'rain', title: '写一场雨', hint: '你窗外是什么声音？' } },
      global: { plugins: [router] },
    });

    const link = wrapper.find('a');
    expect(link.attributes('href')).toBe('/post-office/compose');

    await link.trigger('click');
    await flushPromises();

    expect(router.currentRoute.value.path).toBe('/post-office/compose');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('PostageCollection', () => {
  it('只展示票样与规划说明，不制造收藏数据', () => {
    const wrapper = mount(PostageCollection);

    expect(wrapper.text()).toContain('邮票收藏');
    expect(wrapper.text()).toContain('规划中');
    expect(wrapper.text()).toMatch(/尚未开放/);
    // 票样上的面值不算收藏数量；这里不能出现「N 枚 / N 张」这类藏品统计
    expect(wrapper.text()).not.toMatch(/\d+\s*(枚|张|件|套|种)/);
    expect(wrapper.findAll('[data-count]')).toHaveLength(0);
    expect(wrapper.findAll('.collection-slot')).toHaveLength(3);
    expect(wrapper.findAll('.postage-stamp')).toHaveLength(3);
  });
});

describe('PostOfficeAside', () => {
  const baseProps = {
    incoming: 1,
    inTransit: 0,
    drafts: 2,
    receptionMode: 'OPEN' as const,
  };

  it('四个情境面板齐全：统计、灵感、接信状态、邮票收藏', async () => {
    const router = await readyRouter();
    const wrapper = mount(PostOfficeAside, {
      props: baseProps,
      global: { plugins: [router] },
    });

    expect(wrapper.findAll('.panel-section')).toHaveLength(4);
    expect(wrapper.findAll('h2').map((node) => node.text())).toEqual([
      '今日邮务',
      '写信灵感',
      '接信状态',
      '邮票收藏',
    ]);
    expect(wrapper.find('aside').attributes('aria-label')).toBe('邮局情境');
  });

  it('面板可以独立隐藏，互不影响', async () => {
    const router = await readyRouter();
    const wrapper = mount(PostOfficeAside, {
      props: { ...baseProps, hiddenPanels: ['reception', 'collection'] },
      global: { plugins: [router] },
    });

    expect(wrapper.findAll('.panel-section')).toHaveLength(2);
    expect(wrapper.text()).toContain('今日邮务');
    expect(wrapper.text()).toContain('写信灵感');
    expect(wrapper.text()).not.toContain('接信状态');
    expect(wrapper.text()).not.toContain('邮票收藏');
  });

  it('面板用原生 details 折叠，键盘可直接操作', async () => {
    const router = await readyRouter();
    const wrapper = mount(PostOfficeAside, {
      props: baseProps,
      global: { plugins: [router] },
    });

    const panels = wrapper.findAll('details');
    expect(panels).toHaveLength(4);
    for (const panel of panels) {
      expect(panel.attributes('open')).toBeDefined();
      expect(panel.find('summary').exists()).toBe(true);
    }
  });

  it('组件自己不发请求：请求必须由页面统一发起', async () => {
    const router = await readyRouter();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    mount(PostOfficeAside, { props: baseProps, global: { plugins: [router] } });
    await flushPromises();

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
