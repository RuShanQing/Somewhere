import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MediaRecorderControls from '../src/features/memories/components/MediaRecorderControls.vue';
import NotebookContentNode from '../src/features/memories/components/NotebookContentNode.vue';
import {
  emptyContent,
  extractMediaCards,
  mediaCard,
  normalizeContent,
  toPlainText,
  withMediaCards,
} from '../src/features/memories/content';

const MEDIA_ID = '11111111-1111-4111-8111-111111111111';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MEM2-07 · 受控媒体卡前端协议', () => {
  it('AC-02 只构造白名单卡片，非法 ID 与私有字段都被拒绝', () => {
    expect(mediaCard('imageCard', MEDIA_ID, '海边')).toEqual({
      type: 'imageCard',
      attrs: { mediaId: MEDIA_ID, caption: '海边' },
      content: [],
    });
    expect(mediaCard('audioCard', 'not-a-uuid')).toBeNull();

    const normalized = normalizeContent({
      schemaVersion: 1,
      type: 'doc',
      content: [
        {
          type: 'audioCard',
          attrs: { mediaId: MEDIA_ID, storageKey: 'private-key', url: 'https://example.test' },
          content: [{ type: 'text', text: '<script>alert(1)</script>' }],
        },
      ],
    });
    expect(normalized.content[0]?.attrs).toEqual({ mediaId: MEDIA_ID });
    expect(JSON.stringify(normalized)).not.toContain('storageKey');
    expect(JSON.stringify(normalized)).not.toContain('script');
  });

  it('AC-02 合并去重、拆分与占位文本保持一致', () => {
    const card = mediaCard('imageCard', MEDIA_ID, '海边');
    const doc = withMediaCards(emptyContent(), [card!, card!]);
    expect(doc.content.filter((node) => node.type === 'imageCard')).toHaveLength(1);
    expect(toPlainText(doc)).toContain('[图片]');
    const split = extractMediaCards(doc);
    expect(split.cards).toHaveLength(1);
    expect(split.editorContent.content.some((node) => node.type === 'imageCard')).toBe(false);
  });
});

describe('MEM2-07 · 媒体卡受控渲染', () => {
  it('AC-05 图片懒加载、音频不自动播放，未知节点连同子树丢弃', () => {
    const image = mount(NotebookContentNode, {
      props: { node: mediaCard('imageCard', MEDIA_ID)!, entryId: MEDIA_ID },
    });
    expect(image.find('img').attributes('loading')).toBe('lazy');
    expect(image.find('img').attributes('src')).toContain(`/api/v1/media/assets/${MEDIA_ID}/bytes`);
    expect(image.find('img').attributes('src')).toContain(`entryId=${MEDIA_ID}`);
    expect(image.html()).not.toContain('autoplay');

    const audio = mount(NotebookContentNode, {
      props: { node: mediaCard('audioCard', MEDIA_ID)! },
    });
    expect(audio.find('audio').attributes('controls')).toBeDefined();
    expect(audio.find('audio').attributes('preload')).toBe('none');
    expect(audio.html()).not.toContain('autoplay');

    const unknown = mount(NotebookContentNode, {
      props: {
        node: {
          type: 'rawHtml',
          content: [{ type: 'text', text: '<script>alert(1)</script>' }],
        },
      },
    });
    expect(unknown.html()).not.toContain('script');
  });

  it('AC-03 加载失败只显示安全占位，不泄露原始引用细节', async () => {
    const wrapper = mount(NotebookContentNode, {
      props: { node: mediaCard('imageCard', MEDIA_ID)! },
    });
    await wrapper.find('img').trigger('error');
    expect(wrapper.text()).toContain('图片暂不可见');
    expect(wrapper.find('img').exists()).toBe(false);
  });
});

class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = [];
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeMediaRecorder.instances.push(this);
  }

  start(): void {
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['audio'], { type: 'audio/webm' }) });
    this.onstop?.();
  }
}

function stubMedia(getUserMedia: () => Promise<unknown>): void {
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getUserMedia },
    configurable: true,
  });
  Object.defineProperty(window, 'MediaRecorder', {
    value: FakeMediaRecorder,
    configurable: true,
  });
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:preview'),
    configurable: true,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
  });
}

describe('MEM2-07 · MediaRecorder 录音与试听', () => {
  it('AC-03 权限被拒绝时提示回落上传路径，不产生播放元素', async () => {
    stubMedia(() => Promise.reject(new Error('denied')));
    const wrapper = mount(MediaRecorderControls);
    await wrapper.get('[aria-label="开始录音"]').trigger('click');
    await vi.waitFor(() => expect(wrapper.text()).toContain('麦克风权限被拒绝'));
    expect(wrapper.find('audio').exists()).toBe(false);
  });

  it('AC-03 设备不支持时明确提示可改走上传', async () => {
    Object.defineProperty(window, 'MediaRecorder', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: vi.fn() },
      configurable: true,
    });
    const wrapper = mount(MediaRecorderControls);
    await wrapper.get('[aria-label="开始录音"]').trigger('click');
    expect(wrapper.text()).toContain('此设备不支持录音');
  });

  it('AC-03 录音可停止、试听、上传，且试听不自动播放', async () => {
    FakeMediaRecorder.instances = [];
    stubMedia(() => Promise.resolve({ getTracks: () => [] }));
    const wrapper = mount(MediaRecorderControls);
    await wrapper.get('[aria-label="开始录音"]').trigger('click');
    await vi.waitFor(() => expect(wrapper.text()).toContain('正在录音'));
    await wrapper.get('[aria-label="停止录音"]').trigger('click');
    await vi.waitFor(() => expect(wrapper.find('audio').exists()).toBe(true));
    expect(wrapper.find('audio').attributes('preload')).toBe('none');
    expect(wrapper.html()).not.toContain('autoplay');

    await wrapper.get('[aria-label="上传录音"]').trigger('click');
    const events = wrapper.emitted('recorded');
    expect(events).toHaveLength(1);
    expect(events?.[0]?.[0]).toBeInstanceOf(Blob);
  });
});
