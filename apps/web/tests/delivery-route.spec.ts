import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatRouteDateTime, formatRouteTime } from '../src/shared/format/postcard';
import DeliveryRoute from '../src/shared/ui/DeliveryRoute.vue';

const SENT_AT = '2026-11-09T12:00:00.000Z';
const DELIVER_AT = '2026-11-12T00:00:00.000Z';
const DELIVERED_AT = '2026-11-11T08:30:00.000Z';

const baseProps = {
  originCity: '上海',
  destinationCity: '里斯本',
  sentAt: SENT_AT,
  deliverAt: DELIVER_AT,
};

afterEach(() => {
  vi.useRealTimers();
});

describe('DeliveryRoute 时间与状态', () => {
  it('完整尺寸显示起点、终点、寄出与预计时间', () => {
    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'full' },
    });

    expect(wrapper.attributes('data-size')).toBe('full');
    expect(wrapper.text()).toContain('上海');
    expect(wrapper.text()).toContain('里斯本');
    expect(wrapper.text()).toContain('寄出');
    expect(wrapper.text()).toContain(formatRouteDateTime(SENT_AT));
    expect(wrapper.text()).toContain('预计');
    expect(wrapper.text()).toContain(formatRouteDateTime(DELIVER_AT));
    expect(wrapper.text()).toContain('正在路上');
  });

  it('已送达优先显示服务端的实际送达时间', () => {
    const wrapper = mount(DeliveryRoute, {
      props: {
        ...baseProps,
        status: 'DELIVERED',
        deliveredAt: DELIVERED_AT,
        size: 'full',
      },
    });

    expect(wrapper.attributes('data-status')).toBe('DELIVERED');
    expect(wrapper.text()).toContain('已抵达');
    expect(wrapper.text()).toContain('抵达');
    expect(wrapper.text()).toContain(formatRouteDateTime(DELIVERED_AT));
    expect(wrapper.find('.route-walker').exists()).toBe(false);
  });

  it('状态只跟服务端字段走：前端时钟已过预计时间也不改成已抵达', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2031-06-01T00:00:00.000Z'));

    const wrapper = mount(DeliveryRoute, {
      props: {
        ...baseProps,
        deliverAt: '2026-01-01T00:00:00.000Z',
        status: 'IN_TRANSIT',
      },
    });

    expect(wrapper.attributes('data-status')).toBe('IN_TRANSIT');
    expect(wrapper.text()).toContain('正在路上');
    expect(wrapper.text()).not.toContain('已抵达');
    expect(wrapper.find('.route-walker').exists()).toBe(true);
  });

  it('送信人位置按已用时间占寄出到预计抵达的百分比定位', () => {
    vi.useFakeTimers();
    // 寄出 11-09 12:00 → 预计 11-12 00:00 共 60 小时；当前走了 24 小时 = 40%
    vi.setSystemTime(new Date('2026-11-10T12:00:00.000Z'));

    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'full' },
    });

    expect(wrapper.find('.route-walker').attributes('style')).toContain('left: 40%');
  });

  it('超过预计时间仍在途时停在 98%，不自行宣布抵达', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-12T12:00:00.000Z'));

    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'full' },
    });

    expect(wrapper.find('.route-walker').attributes('style')).toContain('left: 98%');
    expect(wrapper.attributes('data-status')).toBe('IN_TRANSIT');
    expect(wrapper.text()).toContain('正在路上');
  });

  it('早于寄出时间夹在 0%，时间缺失时回退到 50%', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-09T00:00:00.000Z'));

    const early = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT' },
    });
    expect(early.find('.route-walker').attributes('style')).toContain('left: 0%');

    vi.useRealTimers();
    const missing = mount(DeliveryRoute, {
      props: {
        ...baseProps,
        sentAt: null,
        deliverAt: null,
        status: 'IN_TRANSIT',
      },
    });
    expect(missing.find('.route-walker').attributes('style')).toContain('left: 50%');
  });

  it('页面停留时每分钟更新一次送信人位置', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T12:00:00.000Z'));

    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'full' },
    });
    expect(wrapper.find('.route-walker').attributes('style')).toContain('left: 40%');

    vi.advanceTimersByTime(60_000);
    await nextTick();

    expect(wrapper.find('.route-walker').attributes('style')).not.toContain('left: 40%');
  });

  it('受限时不显示送信人，改为暂停投递的拦截标记', () => {
    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'RESTRICTED' },
    });

    expect(wrapper.attributes('data-status')).toBe('RESTRICTED');
    expect(wrapper.text()).toContain('暂时受限');
    expect(wrapper.text()).toContain('暂停投递');
    expect(wrapper.find('.route-walker').exists()).toBe(false);
  });

  it('U-06 受限但曾真实送达：时间行显示「抵达」与实际送达时间，印章改为「内容受限」', () => {
    const wrapper = mount(DeliveryRoute, {
      props: {
        ...baseProps,
        status: 'RESTRICTED',
        deliveredAt: DELIVERED_AT,
        size: 'full',
      },
    });

    expect(wrapper.attributes('data-status')).toBe('RESTRICTED');
    expect(wrapper.text()).toContain('抵达');
    expect(wrapper.text()).not.toContain('原定');
    expect(wrapper.text()).not.toContain('预计');
    expect(wrapper.text()).toContain(formatRouteDateTime(DELIVERED_AT));
    expect(wrapper.get('.route-hold').text()).toBe('内容受限');
    expect(wrapper.text()).not.toContain('暂停投递');
    expect(wrapper.find('.route-walker').exists()).toBe(false);
  });

  it('U-06 受限且未曾送达：保留「原定」与「暂停投递」', () => {
    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'RESTRICTED', deliveredAt: null, size: 'full' },
    });

    expect(wrapper.text()).toContain('原定');
    expect(wrapper.text()).toContain(formatRouteDateTime(DELIVER_AT));
    expect(wrapper.get('.route-hold').text()).toBe('暂停投递');
    expect(wrapper.text()).not.toContain('内容受限');
  });

  it('抵达后终点换成正面的抵达动画，不再显示终点圆点', () => {
    const wrapper = mount(DeliveryRoute, {
      props: {
        ...baseProps,
        status: 'DELIVERED',
        deliveredAt: DELIVERED_AT,
        size: 'full',
      },
    });

    expect(wrapper.find('.route-arrival').exists()).toBe(true);
    expect(wrapper.find('.route-arrival-art').exists()).toBe(true);
    expect(wrapper.find('.route-node-destination').exists()).toBe(false);
    expect(wrapper.findAll('.route-node')).toHaveLength(1);
    expect(wrapper.find('.route-walker').exists()).toBe(false);
  });

  it('在途与受限不显示抵达动画', () => {
    const inTransit = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'full' },
    });
    const restricted = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'RESTRICTED', size: 'full' },
    });

    expect(inTransit.find('.route-arrival').exists()).toBe(false);
    expect(inTransit.find('.route-node-destination').exists()).toBe(true);
    expect(restricted.find('.route-arrival').exists()).toBe(false);
    expect(restricted.find('.route-node-destination').exists()).toBe(true);
  });
});

describe('DeliveryRoute 尺寸与信息边界', () => {
  it('紧凑尺寸用短时间，完整尺寸用完整时间', () => {
    const compact = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'compact' },
    });
    const full = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', size: 'full' },
    });

    expect(compact.attributes('data-size')).toBe('compact');
    expect(compact.text()).toContain(formatRouteTime(SENT_AT));
    expect(compact.text()).toContain(formatRouteTime(DELIVER_AT));
    expect(compact.text()).not.toContain(formatRouteDateTime(SENT_AT));

    expect(full.text()).toContain(formatRouteDateTime(SENT_AT));
    expect(full.text()).toContain(formatRouteDateTime(DELIVER_AT));
  });

  it('城市未公开时给出明确占位，不编造城市名', () => {
    const wrapper = mount(DeliveryRoute, {
      props: {
        originCity: null,
        destinationCity: null,
        sentAt: SENT_AT,
        deliverAt: DELIVER_AT,
        status: 'IN_TRANSIT',
      },
    });

    const names = wrapper.findAll('.route-city-name').map((node) => node.text());
    expect(names).toEqual(['未公开的城市', '未公开的城市']);
    expect(wrapper.text()).toContain('正在路上');
  });

  it('线路上只有起点与终点两个节点，没有中转站', () => {
    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT' },
    });

    expect(wrapper.findAll('.route-node')).toHaveLength(2);
  });

  it('页面已有状态标签时可以关掉重复的那一行', () => {
    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT', showStatus: false },
    });

    expect(wrapper.find('.route-foot').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('正在路上');
  });

  it('线路轨道是装饰，城市、时间与状态用文本朗读', () => {
    const wrapper = mount(DeliveryRoute, {
      props: { ...baseProps, status: 'IN_TRANSIT' },
    });

    expect(wrapper.find('.route-track').attributes('aria-hidden')).toBe('true');
    expect(wrapper.find('.route-track .route-walker').exists()).toBe(true);
    expect(wrapper.text()).toContain('上海');
    expect(wrapper.text()).toContain('正在路上');
  });
});
