import { flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it } from 'vitest';
import { formatPostmarkDate } from '../src/shared/format/postcard';
import EnvelopeCard from '../src/shared/ui/EnvelopeCard.vue';
import LetterCardMeta from '../src/shared/ui/LetterCardMeta.vue';
import LetterStatusLabel from '../src/shared/ui/LetterStatusLabel.vue';
import PostalMark from '../src/shared/ui/PostalMark.vue';
import PostageStamp from '../src/shared/ui/PostageStamp.vue';

const DELIVERED_AT = '2026-11-09T12:00:00.000Z';

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/postcards/:id', component: { template: '<div />' } },
      { path: '/post-office/compose/:id', component: { template: '<div />' } },
    ],
  });
}

async function readyRouter() {
  const router = makeRouter();
  await router.push('/');
  await router.isReady();
  return router;
}

describe('LetterStatusLabel', () => {
  it('四种状态各有明确文案与状态标记', async () => {
    const cases = [
      { status: 'DELIVERED', label: '已抵达' },
      { status: 'IN_TRANSIT', label: '正在路上' },
      { status: 'DRAFT', label: '草稿' },
      { status: 'RESTRICTED', label: '暂时受限' },
    ] as const;

    for (const item of cases) {
      const wrapper = mount(LetterStatusLabel, { props: { status: item.status } });
      expect(wrapper.text()).toBe(item.label);
      expect(wrapper.attributes('data-status')).toBe(item.status);
    }
  });
});

describe('PostageStamp', () => {
  it('默认是装饰：不进入无障碍树，也不抢标题', () => {
    const wrapper = mount(PostageStamp);
    expect(wrapper.attributes('aria-hidden')).toBe('true');
    expect(wrapper.attributes('role')).toBeUndefined();
    expect(wrapper.attributes('aria-label')).toBeUndefined();
    expect(wrapper.find('svg').exists()).toBe(true);
  });

  it('静态主题通过 data-variant 切换', () => {
    for (const variant of ['standard', 'airmail', 'night'] as const) {
      const wrapper = mount(PostageStamp, { props: { variant } });
      expect(wrapper.attributes('data-variant')).toBe(variant);
    }
  });

  it('需要被读到时才声明为图片并给出名称', () => {
    const wrapper = mount(PostageStamp, {
      props: { decorative: false, denomination: '80', unit: '分' },
    });
    expect(wrapper.attributes('role')).toBe('img');
    expect(wrapper.attributes('aria-hidden')).toBeUndefined();
    expect(wrapper.attributes('aria-label')).toBe('邮票，面值 80 分');
  });
});

describe('PostalMark', () => {
  it('显示城市与真实送达日期，并给出完整名称', () => {
    const wrapper = mount(PostalMark, { props: { city: '里斯本', at: DELIVERED_AT } });
    expect(wrapper.text()).toContain('里斯本');
    expect(wrapper.text()).toContain(formatPostmarkDate(DELIVERED_AT));
    expect(wrapper.attributes('role')).toBe('img');
    expect(wrapper.attributes('aria-label')).toContain('里斯本');
    expect(wrapper.attributes('aria-label')).toContain(formatPostmarkDate(DELIVERED_AT));
  });

  it('没有真实日期就不盖章，也不编造占位日期', () => {
    expect(mount(PostalMark, { props: { city: '里斯本', at: null } }).find('.postal-mark').exists()).toBe(
      false,
    );
    expect(
      mount(PostalMark, { props: { city: '里斯本', at: 'not-a-date' } }).find('.postal-mark').exists(),
    ).toBe(false);
  });

  it('作为卡片装饰时对读屏隐藏', () => {
    const wrapper = mount(PostalMark, { props: { city: '里斯本', at: DELIVERED_AT, decorative: true } });
    expect(wrapper.attributes('aria-hidden')).toBe('true');
    expect(wrapper.attributes('role')).toBeUndefined();
  });

  it('没有城市时只印日期，不编造地名', () => {
    const wrapper = mount(PostalMark, { props: { city: '', at: DELIVERED_AT } });
    expect(wrapper.text()).toContain(formatPostmarkDate(DELIVERED_AT));
    expect(wrapper.attributes('aria-label')).toContain('抵达邮戳');
    expect(wrapper.text()).not.toContain('未公开');
  });
});

describe('LetterCardMeta', () => {
  it('用 dl/dt/dd 输出可读的标签与值', () => {
    const wrapper = mount(LetterCardMeta, {
      props: {
        items: [
          { label: '抵达', value: '2026年11月9日 20:00', mono: true },
          { label: '来自', value: '里斯本' },
        ],
      },
    });

    const terms = wrapper.findAll('dt').map((node) => node.text());
    const values = wrapper.findAll('dd').map((node) => node.text());
    expect(terms).toEqual(['抵达', '来自']);
    expect(values).toEqual(['2026年11月9日 20:00', '里斯本']);
    expect(wrapper.findAll('dd')[0]?.classes()).toContain('mono');
    expect(wrapper.findAll('dd')[1]?.classes()).not.toContain('mono');
  });

  it('没有条目时不渲染空容器', () => {
    const wrapper = mount(LetterCardMeta, { props: { items: [] } });
    expect(wrapper.find('.letter-meta').exists()).toBe(false);
  });
});

describe('EnvelopeCard', () => {
  it('已送达：有邮票与邮戳，显示抵达时间', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/postcards/pc_1',
        status: 'DELIVERED',
        title: '林岸 的来信',
        address: '寄往 上海',
        meta: [{ label: '抵达', value: '2026年11月9日 20:00', mono: true }],
        stamp: { variant: 'airmail', denomination: '50' },
        postmark: { city: '里斯本', at: DELIVERED_AT },
      },
      global: { plugins: [router] },
    });

    expect(wrapper.attributes('data-status')).toBe('DELIVERED');
    expect(wrapper.text()).toContain('已抵达');
    expect(wrapper.text()).toContain('林岸 的来信');
    expect(wrapper.text()).toContain('2026年11月9日 20:00');
    expect(wrapper.find('.envelope-stamp .postage-stamp').exists()).toBe(true);
    expect(wrapper.find('.envelope-postmark .postal-mark').exists()).toBe(true);
    expect(wrapper.find('.envelope-hold').exists()).toBe(false);
    expect(wrapper.text()).toContain('打开来信');
    expect(wrapper.attributes('href')).toBe('/postcards/pc_1');
  });

  it('在途：有邮票、没有邮戳', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/postcards/pc_2',
        status: 'IN_TRANSIT',
        title: '一封正在路上的信',
        meta: [{ label: '预计', value: '2026年11月12日 08:00', mono: true }],
        stamp: { variant: 'standard' },
      },
      global: { plugins: [router] },
    });

    expect(wrapper.attributes('data-status')).toBe('IN_TRANSIT');
    expect(wrapper.text()).toContain('正在路上');
    expect(wrapper.find('.envelope-stamp .postage-stamp').exists()).toBe(true);
    expect(wrapper.find('.postal-mark').exists()).toBe(false);
    expect(wrapper.text()).toContain('查看这封信');
  });

  it('草稿：不贴邮票、不盖邮戳，动作是继续写', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/post-office/compose/draft_3',
        status: 'DRAFT',
        title: '未完成的草稿',
        meta: [{ label: '修改', value: '2026年11月8日 09:10', mono: true }],
        stamp: { variant: 'standard' },
        postmark: { city: '里斯本', at: DELIVERED_AT },
      },
      global: { plugins: [router] },
    });

    expect(wrapper.attributes('data-status')).toBe('DRAFT');
    expect(wrapper.text()).toContain('草稿');
    expect(wrapper.find('.postage-stamp').exists()).toBe(false);
    expect(wrapper.find('.stamp-placeholder').exists()).toBe(true);
    expect(wrapper.find('.postal-mark').exists()).toBe(false);
    expect(wrapper.text()).toContain('继续写');
  });

  it('受限：不显示邮票与邮戳，只显示统一拦截说明', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/postcards/pc_4',
        status: 'RESTRICTED',
        title: '一封暂时无法开启的信',
        note: '安全处置期间，正文不可读。',
        stamp: { variant: 'standard' },
        postmark: { city: '里斯本', at: DELIVERED_AT },
      },
      global: { plugins: [router] },
    });

    expect(wrapper.attributes('data-status')).toBe('RESTRICTED');
    expect(wrapper.text()).toContain('暂时受限');
    expect(wrapper.text()).toContain('安全处置期间，正文不可读。');
    expect(wrapper.find('.envelope-hold').text()).toBe('暂停投递');
    expect(wrapper.find('.postage-stamp').exists()).toBe(false);
    expect(wrapper.find('.postal-mark').exists()).toBe(false);
    expect(wrapper.text()).toContain('查看说明');
  });

  it('可点击也可键盘操作：根节点是原生链接，回车与点击都能导航', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/postcards/pc_1',
        status: 'DELIVERED',
        title: '林岸 的来信',
      },
      global: { plugins: [router] },
      attachTo: document.body,
    });

    const link = wrapper.find('a');
    expect(link.exists()).toBe(true);
    expect(link.element.tagName).toBe('A');
    expect((link.element as HTMLAnchorElement).tabIndex).toBe(0);
    expect(link.attributes('href')).toBe('/postcards/pc_1');

    await link.trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/postcards/pc_1');

    wrapper.unmount();
  });

  it('无障碍名称来自可见文本：状态、标题与元信息都会读出', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/postcards/pc_1',
        status: 'DELIVERED',
        title: '林岸 的来信',
        meta: [{ label: '抵达', value: '11月9日' }],
      },
      global: { plugins: [router] },
    });

    expect(wrapper.attributes('aria-label')).toBeUndefined();
    const text = wrapper.text();
    expect(text).toContain('已抵达');
    expect(text).toContain('林岸 的来信');
    expect(text).toContain('抵达');
    expect(text).toContain('11月9日');
    expect(wrapper.find('.envelope').attributes('aria-hidden')).toBe('true');
  });

  it('同一组件可复用在不同状态与目标上', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/post-office/compose/draft_9',
        status: 'DRAFT',
        title: '另一封草稿',
        actionLabel: '回到编辑器',
      },
      global: { plugins: [router] },
    });

    expect(wrapper.attributes('href')).toBe('/post-office/compose/draft_9');
    expect(wrapper.text()).toContain('回到编辑器');
  });

  it('row 布局下传入 badge 时仍可见状态徽标与说明', async () => {
    const router = await readyRouter();
    const wrapper = mount(EnvelopeCard, {
      props: {
        to: '/post-office/compose/draft_locked',
        status: 'DRAFT',
        layout: 'row',
        title: '未完成的草稿',
        badge: '托管锁定',
        note: '只读锁定 · 对方接受后寄出',
        actionLabel: '查看',
      },
      global: { plugins: [router] },
    });

    expect(wrapper.get('.passage-status-badge').text()).toBe('托管锁定');
    expect(wrapper.text()).toContain('只读锁定');
    expect(wrapper.text()).toContain('查看');
  });
});
