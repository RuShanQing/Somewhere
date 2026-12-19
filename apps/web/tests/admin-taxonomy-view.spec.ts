import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@somewhere/api-client';

const apiMocks = vi.hoisted(() => ({
  adminTaxonomy: vi.fn(),
  createAdminTaxonomy: vi.fn(),
  updateAdminTaxonomy: vi.fn(),
}));

vi.mock('../src/shared/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/shared/api/client')>();
  return {
    ...actual,
    api: { ...actual.api, ...apiMocks },
  };
});

import AdminTaxonomyView from '../src/features/admin/views/AdminTaxonomyView.vue';

const TOPIC_ITEM = {
  id: '11111111-1111-4111-8111-111111111111',
  kind: 'TOPIC' as const,
  code: '胶片',
  label: '胶片摄影',
  isActive: true,
  sortOrder: 28,
  createdAt: '2026-12-19T08:00:00.000Z',
  updatedAt: '2026-12-19T08:00:00.000Z',
};

const LANG_ITEM = {
  id: '22222222-2222-4222-8222-222222222222',
  kind: 'LANGUAGE' as const,
  code: 'sv',
  label: '瑞典语 (sv)',
  isActive: false,
  sortOrder: 13,
  createdAt: '2026-12-19T08:00:00.000Z',
  updatedAt: '2026-12-19T08:00:00.000Z',
};

async function mountView() {
  const wrapper = mount(AdminTaxonomyView);
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMocks.adminTaxonomy.mockResolvedValue({ items: [TOPIC_ITEM, LANG_ITEM] });
  apiMocks.createAdminTaxonomy.mockResolvedValue({ ...TOPIC_ITEM, id: 'created-1' });
  apiMocks.updateAdminTaxonomy.mockResolvedValue({ ...TOPIC_ITEM, isActive: false });
});

describe('管理台词表配置面板（ROLES-P1-09）', () => {
  it('加载展示启用与已停用词条，支持按类别与状态筛选', async () => {
    const wrapper = await mountView();
    expect(wrapper.text()).toContain('胶片摄影');
    expect(wrapper.text()).toContain('瑞典语 (sv)');
    expect(wrapper.text()).toContain('启用中');
    expect(wrapper.text()).toContain('已停用');

    await wrapper.get('#taxonomy-filter-kind').setValue('TOPIC');
    await flushPromises();
    expect(apiMocks.adminTaxonomy).toHaveBeenLastCalledWith({ kind: 'TOPIC' });

    await wrapper.get('#taxonomy-filter-status').setValue('INACTIVE');
    await flushPromises();
    expect(apiMocks.adminTaxonomy).toHaveBeenLastCalledWith({
      kind: 'TOPIC',
      isActive: false,
    });
  });

  it('新增词条提交并刷新列表；重复代码冲突显示中文提示', async () => {
    const wrapper = await mountView();
    await wrapper.get('#taxonomy-new-kind').setValue('LANGUAGE');
    await wrapper.get('#taxonomy-new-code').setValue('nl');
    await wrapper.get('#taxonomy-new-label').setValue('荷兰语 (nl)');
    await wrapper.get('#taxonomy-new-sort').setValue('14');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.createAdminTaxonomy).toHaveBeenCalledWith({
      kind: 'LANGUAGE',
      code: 'nl',
      label: '荷兰语 (nl)',
      sortOrder: 14,
    });
    expect(wrapper.get('[role="status"]').text()).toContain('并写入词表审计');

    apiMocks.createAdminTaxonomy.mockRejectedValueOnce(
      new ApiError('TAXONOMY_CODE_CONFLICT', 409, 'conflict'),
    );
    await wrapper.get('#taxonomy-new-code').setValue('nl');
    await wrapper.get('#taxonomy-new-label').setValue('重复荷兰语');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toBe('同类别下已存在相同代码的词条。');
  });

  it('支持行内编辑标签/排序与一键软停用/重新启用', async () => {
    const wrapper = await mountView();
    const editBtn = wrapper.findAll('button').find((btn) => btn.text() === '编辑');
    await editBtn!.trigger('click');
    await wrapper.get(`#taxonomy-edit-label-${TOPIC_ITEM.id}`).setValue('胶片与暗房');
    await wrapper.get(`#taxonomy-edit-sort-${TOPIC_ITEM.id}`).setValue('9');
    await wrapper.findAll('form')[1]!.trigger('submit');
    await flushPromises();

    expect(apiMocks.updateAdminTaxonomy).toHaveBeenCalledWith(TOPIC_ITEM.id, {
      label: '胶片与暗房',
      sortOrder: 9,
    });

    const disableBtn = wrapper.findAll('button').find((btn) => btn.text() === '软停用');
    await disableBtn!.trigger('click');
    await flushPromises();
    expect(apiMocks.updateAdminTaxonomy).toHaveBeenCalledWith(TOPIC_ITEM.id, {
      isActive: false,
    });

    const enableBtn = wrapper.findAll('button').find((btn) => btn.text() === '重新启用');
    await enableBtn!.trigger('click');
    await flushPromises();
    expect(apiMocks.updateAdminTaxonomy).toHaveBeenCalledWith(LANG_ITEM.id, {
      isActive: true,
    });
  });

  it('loadToken 防竞态：迟到的旧响应不覆盖最新筛选结果', async () => {
    let resolveStale: (v: unknown) => void = () => {};
    let resolveFresh: (v: unknown) => void = () => {};
    apiMocks.adminTaxonomy
      .mockImplementationOnce(() => new Promise((resolve) => (resolveStale = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFresh = resolve)));

    const wrapper = mount(AdminTaxonomyView);
    await flushPromises();
    await wrapper.get('#taxonomy-filter-kind').setValue('LANGUAGE');
    await flushPromises();

    resolveFresh({ items: [LANG_ITEM] });
    await flushPromises();
    resolveStale({ items: [TOPIC_ITEM] });
    await flushPromises();

    expect(wrapper.text()).toContain('瑞典语 (sv)');
    expect(wrapper.text()).not.toContain('胶片摄影');
  });

  it('无变更保存不调用接口并给出中性提示', async () => {
    const wrapper = await mountView();
    const editBtn = wrapper.findAll('button').find((btn) => btn.text() === '编辑');
    await editBtn!.trigger('click');
    await wrapper.findAll('form')[1]!.trigger('submit');
    await flushPromises();

    expect(apiMocks.updateAdminTaxonomy).not.toHaveBeenCalled();
    expect(wrapper.get('[role="status"]').text()).toContain('未检测到字段变更');
  });

  it('非纯数字排序在前端被拦截，不回退为默认末尾', async () => {
    const wrapper = await mountView();
    await wrapper.get('#taxonomy-new-code').setValue('film');
    await wrapper.get('#taxonomy-new-label').setValue('胶片');
    await wrapper.get('#taxonomy-new-sort').setValue('12a');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(apiMocks.createAdminTaxonomy).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toBe('排序权重需要是 0–10000 之间的整数。');
  });

  it('词条专用错误映射：404 提示词条不存在，422 code:format 提示 BCP 47', async () => {
    const wrapper = await mountView();

    apiMocks.createAdminTaxonomy.mockRejectedValueOnce(
      new ApiError('VALIDATION_ERROR', 422, 'invalid', undefined, ['code:format']),
    );
    await wrapper.get('#taxonomy-new-kind').setValue('LANGUAGE');
    await wrapper.get('#taxonomy-new-code').setValue('bad_code');
    await wrapper.get('#taxonomy-new-label').setValue('非法语言');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('BCP 47');

    apiMocks.updateAdminTaxonomy.mockRejectedValueOnce(
      new ApiError('NOT_FOUND', 404, 'missing'),
    );
    const disableBtn = wrapper.findAll('button').find((btn) => btn.text() === '软停用');
    await disableBtn!.trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain('没有找到这个词条');
  });

  it('切换筛选条件自动取消编辑态，且行操作期间禁用其他行按钮', async () => {
    const wrapper = await mountView();
    const editBtn = wrapper.findAll('button').find((btn) => btn.text() === '编辑');
    await editBtn!.trigger('click');
    expect(wrapper.find(`#taxonomy-edit-label-${TOPIC_ITEM.id}`).exists()).toBe(true);

    await wrapper.get('#taxonomy-filter-kind').setValue('TOPIC');
    await flushPromises();
    expect(wrapper.find(`#taxonomy-edit-label-${TOPIC_ITEM.id}`).exists()).toBe(false);

    let finishUpdate: (value: unknown) => void = () => {};
    apiMocks.updateAdminTaxonomy.mockImplementationOnce(
      () => new Promise((resolve) => (finishUpdate = resolve)),
    );
    const disableBtn = wrapper.findAll('button').find((btn) => btn.text() === '软停用');
    await disableBtn!.trigger('click');
    await flushPromises();

    const enableBtn = wrapper.findAll('button').find((btn) => btn.text() === '重新启用');
    expect(enableBtn!.attributes('disabled')).toBeDefined();

    finishUpdate({ ...TOPIC_ITEM, isActive: false });
    await flushPromises();
  });
});
