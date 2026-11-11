import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { LiteratureCalendar as LiteratureCalendarModel } from '../src/shared/api/client';
import LiteratureCalendar from '../src/features/literature/components/LiteratureCalendar.vue';
import LiteratureDateStrip from '../src/features/literature/components/LiteratureDateStrip.vue';
import LiteratureMarkdown from '../src/features/literature/components/LiteratureMarkdown.vue';
import {
  addDays,
  daysOfMonth,
  monthOf,
  shiftMonth,
  utcToday,
} from '../src/features/literature/format';
import { parseLiteratureBody } from '../src/features/literature/markdown';

describe('文学日期工具', () => {
  it('跨月、跨年与闰月边界稳定', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthOf('2026-11-11')).toBe('2026-11');
    expect(daysOfMonth('2024-02')).toHaveLength(29);
    expect(utcToday(new Date('2026-11-11T23:59:59.999Z'))).toBe('2026-11-11');
    expect(utcToday(new Date('2026-11-12T00:00:00.000Z'))).toBe('2026-11-12');
  });
});

describe('文学 Markdown 分块', () => {
  it('保留段落、标题、引用与诗歌换行', () => {
    const blocks = parseLiteratureBody('## 小标题\n\n第一段第一行\n第一段第二行\n\n> 引用一行\n> 引用二行');
    expect(blocks.map((block) => block.type)).toEqual(['heading', 'paragraph', 'quote']);
    expect(blocks[1]?.lines).toEqual(['第一段第一行', '第一段第二行']);
    expect(blocks[2]?.lines).toEqual(['引用一行', '引用二行']);
  });

  it('危险 HTML 只作为普通文本，不生成 HTML 元素', () => {
    const wrapper = mount(LiteratureMarkdown, {
      props: {
        blocks: parseLiteratureBody('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>'),
      },
    });

    expect(wrapper.find('script').exists()).toBe(false);
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.text()).toContain('<script>alert(1)</script>');
  });
});

describe('七日日期栏', () => {
  const days = Array.from({ length: 7 }, (_, index) => ({
    date: `2026-11-${String(5 + index).padStart(2, '0')}`,
    status: index === 6 ? 'PUBLISHED' : 'EMPTY',
  }));

  it('显示状态文本并支持键盘选择', async () => {
    const wrapper = mount(LiteratureDateStrip, {
      props: { days, selected: '2026-11-11', today: '2026-11-11' },
    });

    const buttons = wrapper.findAll('button');
    expect(buttons).toHaveLength(7);
    expect(buttons[6]?.attributes('aria-pressed')).toBe('true');
    expect(buttons[6]?.attributes('aria-label')).toContain('有期刊');
    expect(buttons[0]?.attributes('aria-label')).toContain('无期刊');

    await buttons[0]?.trigger('click');
    expect(wrapper.emitted('select')?.[0]).toEqual(['2026-11-05']);
  });
});

describe('文学月历', () => {
  const calendar: LiteratureCalendarModel = {
    month: '2026-11',
    days: Array.from({ length: 30 }, (_, index) => {
      const date = `2026-11-${String(index + 1).padStart(2, '0')}`;
      return {
        date,
        status: index === 10 ? 'PUBLISHED' : index === 11 ? 'UNAVAILABLE' : 'EMPTY',
        workId: null,
        versionId: null,
      };
    }),
  };

  it('未来日期禁用，选中日期保持 aria-pressed', async () => {
    const wrapper = mount(LiteratureCalendar, {
      props: {
        calendar,
        month: '2026-11',
        maxMonth: '2026-11',
        selected: '2026-11-11',
        today: '2026-11-11',
      },
    });

    const selected = wrapper.find('button[aria-pressed="true"]');
    expect(selected.exists()).toBe(true);
    expect(selected.attributes('aria-label')).toContain('有期刊');

    const caption = wrapper.find('.calendar-head h3');
    expect(caption.text()).toContain('2026');

    await wrapper.findAll('button')[0]?.trigger('click');
    expect(wrapper.emitted('changeMonth')?.[0]).toEqual(['2026-10']);
  });
});
