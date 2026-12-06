import { mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it } from 'vitest';
import { cn } from '../src/shared/lib/utils';
import { Button } from '../src/shared/ui/button';
import { Badge } from '../src/shared/ui/badge';
import EmptyState from '../src/shared/ui/EmptyState.vue';
import LetterStatusLabel from '../src/shared/ui/LetterStatusLabel.vue';
import SectionCard from '../src/shared/ui/SectionCard.vue';

describe('cn（shadcn-vue 类名合并）', () => {
  it('合并冲突的 Tailwind 工具类，后者胜出', () => {
    expect(cn('px-2 py-1', 'px-4')).toBe('py-1 px-4');
  });

  it('忽略 falsy 输入并保留条件类', () => {
    const hidden = false;
    expect(cn('text-muted', hidden && 'hidden', undefined, 'text-ink')).toBe('text-ink');
  });
});

describe('Button 原语（邮局视觉）', () => {
  it('默认渲染原生 button：靛底、36px 高、2px 圆角', () => {
    const wrapper = mount(Button, { slots: { default: '寄出' } });
    expect(wrapper.element.tagName).toBe('BUTTON');
    expect(wrapper.text()).toBe('寄出');
    const classes = wrapper.classes();
    expect(classes).toContain('bg-indigo');
    expect(classes).toContain('h-9');
    expect(classes).toContain('rounded-xs');
  });

  it('quiet 变体是透明底描边按钮', () => {
    const wrapper = mount(Button, { props: { variant: 'quiet' }, slots: { default: '先不撤销' } });
    expect(wrapper.classes()).toContain('border-line-strong');
    expect(wrapper.classes()).toContain('bg-transparent');
  });

  it('disabled 透传到原生按钮', () => {
    const wrapper = mount(Button, { props: { disabled: true }, slots: { default: '同意' } });
    expect(wrapper.attributes('disabled')).toBeDefined();
  });

  it('asChild 时渲染 RouterLink 为链接而不是按钮', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }, { path: '/next', component: { template: '<div />' } }],
    });
    await router.push('/');
    await router.isReady();
    const wrapper = mount(Button, {
      props: { asChild: true },
      slots: { default: '<a href="/next">发起新共途</a>' },
      global: { plugins: [router] },
    });
    expect(wrapper.element.tagName).toBe('A');
    expect(wrapper.attributes('href')).toBe('/next');
    expect(wrapper.classes()).toContain('bg-indigo');
  });

  it('外部 class 与变体类合并而不是覆盖', () => {
    const wrapper = mount(Button, { props: { class: 'w-full' }, slots: { default: '占满' } });
    expect(wrapper.classes()).toContain('w-full');
    expect(wrapper.classes()).toContain('bg-indigo');
  });
});

describe('Badge 原语（中性状态签）', () => {
  it('默认中性色，变体映射到邮局 token', () => {
    const neutral = mount(Badge, { slots: { default: '草稿' } });
    expect(neutral.element.tagName).toBe('SPAN');
    expect(neutral.classes()).toContain('text-muted');
    expect(mount(Badge, { props: { variant: 'sage' } }).classes()).toContain('text-sage-ink');
    expect(mount(Badge, { props: { variant: 'indigo' } }).classes()).toContain('text-indigo');
    expect(mount(Badge, { props: { variant: 'red' } }).classes()).toContain('text-red');
  });
});

describe('LetterStatusLabel 迁移后契约不变', () => {
  it('四种状态文案与 data-status 保留，sm 尺寸仍可切换', () => {
    const cases = [
      { status: 'DELIVERED', label: '已抵达' },
      { status: 'IN_TRANSIT', label: '正在路上' },
      { status: 'DRAFT', label: '草稿' },
      { status: 'RESTRICTED', label: '暂时受限' },
    ] as const;
    for (const item of cases) {
      const wrapper = mount(LetterStatusLabel, { props: { status: item.status, size: 'sm' } });
      expect(wrapper.text()).toBe(item.label);
      expect(wrapper.attributes('data-status')).toBe(item.status);
      expect(wrapper.attributes('data-size')).toBe('sm');
    }
  });

  it('草稿是空心点，其余是实心点（不只用颜色区分状态）', () => {
    const draft = mount(LetterStatusLabel, { props: { status: 'DRAFT' } });
    const dot = draft.find('[aria-hidden="true"]');
    expect(dot.classes()).toContain('border-current');
    const delivered = mount(LetterStatusLabel, { props: { status: 'DELIVERED' } });
    expect(delivered.find('[aria-hidden="true"]').classes()).toContain('bg-current');
  });
});

describe('SectionCard 迁移后结构不变', () => {
  it('输出章题、计数、说明与正文插槽', () => {
    const wrapper = mount(SectionCard, {
      props: { title: '已建立', badge: '2', description: '双方都已同意保持通信。' },
      slots: { default: '<p class="inner">正文</p>' },
    });
    expect(wrapper.find('h2').text()).toBe('已建立');
    expect(wrapper.find('.mono').text()).toBe('2');
    expect(wrapper.text()).toContain('双方都已同意保持通信。');
    expect(wrapper.find('.inner').exists()).toBe(true);
  });
});

describe('EmptyState 迁移后结构不变', () => {
  it('输出楷体标题、说明与提示', () => {
    const wrapper = mount(EmptyState, {
      props: { title: '还没有信友', description: '完成一段共途后可以邀请对方。', hint: '信友与共途是不同维度。' },
    });
    expect(wrapper.text()).toContain('还没有信友');
    expect(wrapper.text()).toContain('完成一段共途后可以邀请对方。');
    expect(wrapper.text()).toContain('信友与共途是不同维度。');
  });
});