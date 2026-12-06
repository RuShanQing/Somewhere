import { flushPromises, mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/shared/api/client', () => {
  class ApiError extends Error {
    code: string;
    status: number;

    constructor(code = '', status = 0, message = 'api error') {
      super(message);
      this.code = code;
      this.status = status;
    }
  }

  return {
    ApiError,
    api: {
      postcardRecipients: vi.fn(),
      postcardDraft: vi.fn(),
      postcardDetail: vi.fn(),
      passageDetail: vi.fn(),
      passageTimeline: vi.fn(),
      createPostcardDraft: vi.fn(),
      updatePostcardDraft: vi.fn(),
      deletePostcardDraft: vi.fn(),
      sendPostcardDraft: vi.fn(),
    },
  };
});

import { ApiError, api } from '../src/shared/api/client';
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
  isEscrowed: false,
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

async function mountCompose(path = '/post-office/compose') {
  const router = makeRouter();
  await router.push(path);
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

  it('无可用收件人时给出前往发现页（相遇推荐 / 城市故事）的清晰引导，不提供陌生人直寄', async () => {
    vi.mocked(api.postcardRecipients).mockResolvedValue([]);
    const { wrapper } = await mountCompose();

    const guide = wrapper.find('[data-testid="compose-empty-recipients"]');
    expect(guide.exists()).toBe(true);
    expect(guide.text()).toContain('发现');
    expect(guide.text()).toContain('相遇推荐');
    expect(guide.text()).toContain('城市故事');
    expect(guide.text()).not.toContain('公开信');
    expect(guide.text()).not.toContain('主动探索');
    const hrefs = guide.findAll('a').map((link) => link.attributes('href'));
    expect(hrefs).toContain('/discover/encounters');
    expect(hrefs).toContain('/discover');
    expect(wrapper.text()).not.toContain('寄信给世界');
  });
});

describe('共途入口默认绑定回信（POSTCARD-10.3）', () => {
  const passageBase = {
    id: 'passage-1',
    topic: '一起看雨',
    kind: 'ONGOING' as const,
    progressStatus: 'ACTIVE' as const,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    bilateralDeliveredAt: null,
    completedAt: null,
    endedAt: null,
    previousPassage: null,
    me: { consentState: 'ALLOW' as const, pausedAt: null, archivedAt: null },
    counterpart: {
      id: 'recipient-1',
      nickname: '远方的人',
      city: { id: 'city-2', name: '里斯本', countryCode: 'PT' },
      consentState: 'ALLOW' as const,
      avatar: null,
    },
    permissions: { canSend: true },
    sourceStoryAvailable: null,
    sourceStory: null,
  };

  function makeDetail(id: string, senderId: string, canReply: boolean) {
    return {
      id,
      status: 'DELIVERED' as const,
      passageId: 'passage-1',
      canReply,
      body: '来信正文',
      sentAt: '2026-11-01T00:00:00.000Z',
      deliverAt: '2026-11-02T00:00:00.000Z',
      deliveredAt: '2026-11-02T00:00:00.000Z',
      sender: {
        id: senderId,
        nickname: senderId === 'recipient-1' ? '远方的人' : '我',
        avatar: null,
      },
      receiver: {
        id: senderId === 'recipient-1' ? 'me-1' : 'recipient-1',
        nickname: senderId === 'recipient-1' ? '我' : '远方的人',
        avatar: null,
      },
      originCity: { id: 'city-2', name: '里斯本', countryCode: 'PT' },
      destinationCity: { id: 'city-1', name: '成都', countryCode: 'CN' },
    };
  }

  it('ONGOING 共途带 passageId 进入时绑定最新 canReply 对方来信，且可一键切换为另起一封新信', async () => {
    vi.mocked(api.passageDetail).mockResolvedValue(passageBase);
    vi.mocked(api.passageTimeline)
      .mockResolvedValueOnce({
        items: [
          {
            id: 'delivered:pc-old',
            kind: 'DELIVERED',
            occurredAt: '2026-11-02T00:00:00.000Z',
            source: 'POSTCARD',
            relatedResource: { type: 'POSTCARD', id: 'pc-old' },
          },
        ],
        nextCursor: 'page-2',
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'delivered:pc-target',
            kind: 'DELIVERED',
            occurredAt: '2026-11-03T00:00:00.000Z',
            source: 'POSTCARD',
            relatedResource: { type: 'POSTCARD', id: 'pc-target' },
          },
          {
            id: 'delivered:pc-mine',
            kind: 'DELIVERED',
            occurredAt: '2026-11-04T00:00:00.000Z',
            source: 'POSTCARD',
            relatedResource: { type: 'POSTCARD', id: 'pc-mine' },
          },
        ],
        nextCursor: null,
      });
    vi.mocked(api.postcardDetail).mockImplementation(async (id) => {
      if (id === 'pc-mine') return makeDetail('pc-mine', 'me-1', false);
      if (id === 'pc-target') return makeDetail('pc-target', 'recipient-1', true);
      return makeDetail('pc-old', 'recipient-1', true);
    });

    const { wrapper } = await mountCompose('/post-office/compose?passageId=passage-1');

    expect(wrapper.text()).toContain('正在回复 远方的人 的明信片');
    expect(buttonByText(wrapper, '另起一封新信')).toBeDefined();

    await wrapper.get('#compose-body').setValue('默认回信正文');
    await buttonByText(wrapper, '保存草稿')?.trigger('click');
    await flushPromises();
    expect(vi.mocked(api.createPostcardDraft).mock.calls[0]?.[0]).toMatchObject({
      passageId: 'passage-1',
      replyToPostcardId: 'pc-target',
    });

    // 重 mount 一次测试切换为「另起一封新信」后不带 replyToPostcardId
    vi.clearAllMocks();
    vi.mocked(api.postcardRecipients).mockResolvedValue([recipient]);
    vi.mocked(api.createPostcardDraft).mockResolvedValue(draft);
    vi.mocked(api.passageDetail).mockResolvedValue(passageBase);
    vi.mocked(api.passageTimeline).mockResolvedValue({
      items: [
        {
          id: 'delivered:pc-target',
          kind: 'DELIVERED',
          occurredAt: '2026-11-03T00:00:00.000Z',
          source: 'POSTCARD',
          relatedResource: { type: 'POSTCARD', id: 'pc-target' },
        },
      ],
      nextCursor: null,
    });
    vi.mocked(api.postcardDetail).mockResolvedValue(makeDetail('pc-target', 'recipient-1', true));

    const second = await mountCompose('/post-office/compose?passageId=passage-1');
    await buttonByText(second.wrapper, '另起一封新信')?.trigger('click');
    expect(second.wrapper.text()).not.toContain('正在回复');

    await second.wrapper.get('#compose-body').setValue('全新话题正文');
    await buttonByText(second.wrapper, '保存草稿')?.trigger('click');
    await flushPromises();
    expect(vi.mocked(api.createPostcardDraft).mock.calls[0]?.[0]).toEqual({
      body: '全新话题正文',
      recipientId: 'recipient-1',
      passageId: 'passage-1',
    });
  });

  it('ONE_OFF 共途默认绑定回信且不提供解除切换按钮', async () => {
    vi.mocked(api.passageDetail).mockResolvedValue({ ...passageBase, kind: 'ONE_OFF' });
    vi.mocked(api.passageTimeline).mockResolvedValue({
      items: [
        {
          id: 'delivered:pc-target',
          kind: 'DELIVERED',
          occurredAt: '2026-11-03T00:00:00.000Z',
          source: 'POSTCARD',
          relatedResource: { type: 'POSTCARD', id: 'pc-target' },
        },
      ],
      nextCursor: null,
    });
    vi.mocked(api.postcardDetail).mockResolvedValue(makeDetail('pc-target', 'recipient-1', true));

    const { wrapper } = await mountCompose('/post-office/compose?passageId=passage-1');
    expect(wrapper.text()).toContain('正在回复 远方的人 的明信片');
    expect(buttonByText(wrapper, '另起一封新信')).toBeUndefined();
  });

  it('无待回复来信时不绑定 replyToPostcardId', async () => {
    vi.mocked(api.passageDetail).mockResolvedValue(passageBase);
    vi.mocked(api.passageTimeline).mockResolvedValue({ items: [], nextCursor: null });

    const { wrapper } = await mountCompose('/post-office/compose?passageId=passage-1');
    expect(wrapper.text()).not.toContain('正在回复');
    await wrapper.get('#compose-body').setValue('第一封信');
    await buttonByText(wrapper, '保存草稿')?.trigger('click');
    await flushPromises();
    expect(vi.mocked(api.createPostcardDraft).mock.calls[0]?.[0]).toEqual({
      body: '第一封信',
      recipientId: 'recipient-1',
      passageId: 'passage-1',
    });
  });
});

describe('草稿删除与 409 DRAFT_ESCROWED 托管锁定处理', () => {
  it('普通草稿可在确认后删除并返回邮局', async () => {
    vi.mocked(api.postcardDraft).mockResolvedValue({
      ...draft,
      body: '待删除草稿',
      passageId: null,
      replyToPostcardId: null,
    });
    vi.mocked(api.deletePostcardDraft).mockResolvedValue(undefined);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    const { wrapper, router } = await mountCompose('/post-office/compose/draft-1');
    const delBtn = buttonByText(wrapper, '删除草稿');
    expect(delBtn).toBeDefined();
    expect(delBtn?.attributes('disabled')).toBeUndefined();

    await delBtn!.trigger('click');
    await flushPromises();

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(api.deletePostcardDraft).toHaveBeenCalledWith('draft-1');
    expect(router.currentRoute.value.path).toBe('/post-office');
    confirmSpy.mockRestore();
  });

  it('服务端返回 409 DRAFT_ESCROWED 时给出托管提示并锁定编辑/删除/寄出控件', async () => {
    vi.mocked(api.postcardDraft).mockResolvedValue({
      ...draft,
      body: '并发刚被托管的草稿',
      recipient: { id: recipient.id, nickname: recipient.nickname, avatar: null },
      passageId: null,
      replyToPostcardId: null,
    });
    vi.mocked(api.updatePostcardDraft).mockRejectedValue(
      new ApiError('DRAFT_ESCROWED', 409, 'escrowed'),
    );

    const { wrapper } = await mountCompose('/post-office/compose/draft-1');
    await wrapper.get('#compose-body').setValue('尝试修改');
    await buttonByText(wrapper, '保存草稿')?.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('托管');
    expect(wrapper.find('[data-testid="compose-escrowed-banner"]').exists()).toBe(true);
    expect(wrapper.get('#compose-body').attributes('disabled')).toBeDefined();
    expect(buttonByText(wrapper, '保存草稿')?.attributes('disabled')).toBeDefined();
    expect(buttonByText(wrapper, '删除草稿')?.attributes('disabled')).toBeDefined();
    expect(buttonByText(wrapper, '寄出这张明信片')?.attributes('disabled')).toBeDefined();
  });

  it('加载 isEscrowed=true 草稿时展示只读托管锁定态，并禁用编辑、删除与手动寄出', async () => {
    vi.mocked(api.postcardRecipients).mockResolvedValue([]);
    vi.mocked(api.postcardDraft).mockResolvedValue({
      ...draft,
      body: '随邀请托管的首封信内容',
      recipient: { id: recipient.id, nickname: recipient.nickname, avatar: null },
      passageId: null,
      replyToPostcardId: null,
      isEscrowed: true,
    });

    const { wrapper } = await mountCompose('/post-office/compose/draft-1');

    expect(wrapper.get('[data-testid="compose-escrowed-banner"]').text()).toContain('托管锁定中');
    expect(wrapper.find('[data-testid="compose-empty-recipients"]').exists()).toBe(false);
    expect(wrapper.get<HTMLTextAreaElement>('#compose-body').element.value).toBe(
      '随邀请托管的首封信内容',
    );
    expect(wrapper.get('#compose-body').attributes('disabled')).toBeDefined();
    expect(wrapper.get('#compose-recipient').attributes('disabled')).toBeDefined();
    expect(buttonByText(wrapper, '保存草稿')?.attributes('disabled')).toBeDefined();
    expect(buttonByText(wrapper, '删除草稿')?.attributes('disabled')).toBeDefined();
    expect(buttonByText(wrapper, '寄出这张明信片')?.attributes('disabled')).toBeDefined();
  });
});
