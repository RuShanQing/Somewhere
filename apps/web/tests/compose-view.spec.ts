import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    status: number;
    code: string;

    constructor(status = 0, code = '') {
      super('api error');
      this.status = status;
      this.code = code;
    }
  }

  return {
    ApiError,
    api: {
      postcardRecipients: vi.fn(),
      postcardDraft: vi.fn(),
      postcardDetail: vi.fn(),
      passageDetail: vi.fn(),
      createPostcardDraft: vi.fn(),
      updatePostcardDraft: vi.fn(),
      sendPostcardDraft: vi.fn(),
    },
  };
});

import { api } from '../src/shared/api/client';
import ComposeView from '../src/features/post-office/views/ComposeView.vue';

const recipient = {
  id: 'recipient-1',
  nickname: '远方的人',
  city: { id: 'city-2', name: '里斯本', countryCode: 'PT' },
};

const draft = {
  id: 'draft-1',
  body: '',
  recipient: null,
  updatedAt: '2026-11-09T00:00:00.000Z',
};

const sent = {
  postcardId: 'postcard-1',
  status: 'IN_TRANSIT' as const,
  sentAt: '2026-11-09T00:00:00.000Z',
  deliverAt: '2026-11-12T00:00:00.000Z',
};

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/post-office', name: 'post-office', component: { template: '<div />' } },
      { path: '/post-office/compose/:id?', name: 'compose', component: { template: '<div />' } },
      { path: '/postcards/:id', name: 'postcard-detail', component: { template: '<div />' } },
      { path: '/passages/:id', name: 'passage-detail', component: { template: '<div />' } },
      { path: '/discover', name: 'discover', component: { template: '<div />' } },
      { path: '/discover/encounters', name: 'encounters', component: { template: '<div />' } },
      { path: '/auth/login', name: 'login', component: { template: '<div />' } },
    ],
  });
}

async function mountCompose() {
  const router = makeRouter();
  await router.push('/post-office/compose');
  await router.isReady();
  const wrapper = mount(ComposeView, {
    global: { plugins: [router, createPinia()] },
  });
  await flushPromises();
  return { wrapper, router };
}

async function fillBody(wrapper: Awaited<ReturnType<typeof mountCompose>>['wrapper'], body: string) {
  await wrapper.get('#compose-recipient').setValue(recipient.id);
  await wrapper.get('#compose-body').setValue(body);
}

function buttonByText(
  wrapper: Awaited<ReturnType<typeof mountCompose>>['wrapper'],
  text: string,
) {
  return wrapper.findAll('button').find((button) => button.text().includes(text));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.postcardRecipients).mockResolvedValue([recipient]);
  vi.mocked(api.createPostcardDraft).mockResolvedValue(draft);
  vi.mocked(api.updatePostcardDraft).mockResolvedValue(draft);
  vi.mocked(api.sendPostcardDraft).mockResolvedValue(sent);
});

describe('写信页双栏与预览', () => {
  it('预览与正文共用同一份内容，页面只有一个 textarea', async () => {
    const { wrapper } = await mountCompose();

    await fillBody(wrapper, '第一行\n第二行');

    expect(wrapper.findAll('textarea')).toHaveLength(1);
    expect(wrapper.get('.preview-body').text()).toBe('第一行\n第二行');
    expect(wrapper.get('.postcard-preview').text()).toContain('寄往 里斯本');
    expect(wrapper.get('.postcard-preview').text()).toContain('远方的人');
  });

  it('字数与上限是真实值，超限后不能寄出', async () => {
    const { wrapper } = await mountCompose();

    await fillBody(wrapper, '字'.repeat(2001));

    expect(wrapper.get('.character-count').text()).toBe('2001 / 2000');
    expect(wrapper.get('.character-count').classes()).toContain('character-count-over');
    expect(buttonByText(wrapper, '寄出这张明信片')?.attributes('disabled')).toBeDefined();
  });
});

describe('写信页草稿与寄出', () => {
  it('保存草稿与寄出是两个动作', async () => {
    const { wrapper } = await mountCompose();

    await fillBody(wrapper, '先存成草稿。');
    await buttonByText(wrapper, '保存草稿')?.trigger('click');
    await flushPromises();

    expect(api.createPostcardDraft).toHaveBeenCalledTimes(1);
    expect(api.sendPostcardDraft).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain('草稿已保存');
  });

  it('发送前展示收件人、目的地与不可撤回说明', async () => {
    const { wrapper } = await mountCompose();

    await fillBody(wrapper, '寄出前先确认。');
    await wrapper.get('form').trigger('submit');

    const confirm = wrapper.get('.send-confirm');
    expect(confirm.text()).toContain('寄出后，正文与到达时间都不能再修改。');
    expect(confirm.text()).toContain('远方的人');
    expect(confirm.text()).toContain('里斯本');
    expect(confirm.text()).toContain('预计送达');
    expect(confirm.text()).toContain('同城最快 12 小时');
  });

  it('连续点击确认只会寄出一封', async () => {
    const { wrapper, router } = await mountCompose();

    await fillBody(wrapper, '不要寄出两封。');
    await wrapper.get('form').trigger('submit');

    const confirm = buttonByText(wrapper, '确认寄出');
    expect(confirm).toBeTruthy();
    await Promise.all([confirm?.trigger('click'), confirm?.trigger('click')]);
    await flushPromises();

    expect(api.createPostcardDraft).toHaveBeenCalledTimes(1);
    expect(api.sendPostcardDraft).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe('/postcards/postcard-1');
  });

  it('无可用收件人时给出前往发现页（公开信 / 主动探索 / 城市故事）的清晰引导，不提供陌生人直寄', async () => {
    vi.mocked(api.postcardRecipients).mockResolvedValue([]);
    const { wrapper } = await mountCompose();

    const guide = wrapper.find('[data-testid="compose-empty-recipients"]');
    expect(guide.exists()).toBe(true);
    expect(guide.text()).toContain('发现');
    expect(guide.text()).toContain('公开信');
    expect(guide.text()).toContain('主动探索');
    expect(guide.text()).toContain('城市故事');
    const hrefs = guide.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('/discover/encounters');
    expect(hrefs).toContain('/discover');
    expect(wrapper.text()).not.toContain('寄信给世界');
  });
});
