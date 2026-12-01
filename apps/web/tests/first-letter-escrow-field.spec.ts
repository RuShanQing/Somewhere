import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import FirstLetterEscrowField, {
  parseOptionalFirstLetter,
} from '../src/shared/ui/FirstLetterEscrowField.vue';

describe('FirstLetterEscrowField 首封明信片托管输入', () => {
  it('展示可选标签、托管锁定/退回说明与 Unicode 码点计数', async () => {
    const wrapper = mount(FirstLetterEscrowField, {
      props: { modelValue: '😀雨夜' },
    });

    const textarea = wrapper.get('textarea');
    expect(wrapper.find('label').attributes('for')).toBe(textarea.attributes('id'));
    expect(wrapper.text()).toContain('可选');
    expect(wrapper.text()).toContain('锁定');
    expect(wrapper.text()).toContain('退回草稿箱');
    expect(wrapper.get('.character-count').text()).toBe('3 / 2000');
    expect(textarea.attributes('aria-invalid')).toBeUndefined();

    await textarea.setValue('新的首封信正文');
    expect(wrapper.emitted('update:modelValue')).toEqual([['新的首封信正文']]);
  });

  it('超过 2000 个字符时标红计数并设置 aria-invalid', () => {
    const wrapper = mount(FirstLetterEscrowField, {
      props: { modelValue: '字'.repeat(2001), id: 'custom-escrow' },
    });

    expect(wrapper.get('textarea').attributes('id')).toBe('custom-escrow');
    expect(wrapper.get('textarea').attributes('aria-invalid')).toBe('true');
    expect(wrapper.get('.character-count').text()).toBe('2001 / 2000');
    expect(wrapper.get('.character-count').classes()).toContain('character-count-over');
  });

  it('disabled 时禁用输入', () => {
    const wrapper = mount(FirstLetterEscrowField, {
      props: { modelValue: '', disabled: true },
    });

    expect(wrapper.get('textarea').attributes('disabled')).toBeDefined();
  });
});

describe('parseOptionalFirstLetter 首封明信片校验', () => {
  it('空串视为未附带；全空白或超 2000 字拒绝；合法内容返回原文', () => {
    expect(parseOptionalFirstLetter('')).toEqual({ ok: true, value: undefined });
    expect(parseOptionalFirstLetter('   \n\t ').ok).toBe(false);
    expect(parseOptionalFirstLetter('字'.repeat(2001)).ok).toBe(false);
    expect(parseOptionalFirstLetter(' 写给远方的一封信 ')).toEqual({
      ok: true,
      value: '写给远方的一封信',
    });
  });
});
