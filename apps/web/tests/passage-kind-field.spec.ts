import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import PassageKindField from '../src/shared/ui/PassageKindField.vue';

describe('PassageKindField 共途类型选择', () => {
  it('默认选中 ONE_OFF（一次交换），仅提供一次交换与持续共途，不含季节性分享', () => {
    const wrapper = mount(PassageKindField, {
      props: { modelValue: 'ONE_OFF' },
    });

    const radios = wrapper.findAll<HTMLInputElement>('input[type="radio"]');
    expect(radios).toHaveLength(2);
    expect(radios[0]!.element.value).toBe('ONE_OFF');
    expect(radios[0]!.element.checked).toBe(true);
    expect(radios[1]!.element.value).toBe('ONGOING');
    expect(radios[1]!.element.checked).toBe(false);
    expect(wrapper.text()).toContain('一次交换');
    expect(wrapper.text()).toContain('持续共途');
    expect(wrapper.text()).not.toContain('季节性');
    expect(wrapper.text()).not.toContain('SEASONAL');
  });

  it('切换到持续共途时发出 update:modelValue(ONGOING)', async () => {
    const wrapper = mount(PassageKindField, {
      props: { modelValue: 'ONE_OFF', name: 'invite-kind' },
    });

    const ongoing = wrapper.find<HTMLInputElement>('input[value="ONGOING"]');
    await ongoing.setValue(true);

    expect(wrapper.emitted('update:modelValue')).toEqual([['ONGOING']]);
  });

  it('disabled 时禁用所有单选项', () => {
    const wrapper = mount(PassageKindField, {
      props: { modelValue: 'ONGOING', disabled: true },
    });

    for (const radio of wrapper.findAll('input[type="radio"]')) {
      expect(radio.attributes('disabled')).toBeDefined();
    }
  });
});
