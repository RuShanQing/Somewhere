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
  vi.restoreAllMocks();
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
    expect(wrapper.find('[role="status"]').text()).toContain('图片暂不可见');
    expect(wrapper.find('img').exists()).toBe(false);
  });

  it('照片卡带衬纸相框与说明，装饰图形不抢占 img 语义角色', () => {
    const wrapper = mount(NotebookContentNode, {
      props: { node: mediaCard('imageCard', MEDIA_ID, '傍晚的海堤')!, entryId: MEDIA_ID },
    });
    expect(wrapper.find('[data-media-card]').attributes('data-media-card')).toBe(MEDIA_ID);
    expect(wrapper.find('[data-photo-frame]').exists()).toBe(true);
    expect(wrapper.find('img').attributes('loading')).toBe('lazy');
    expect(wrapper.find('img').attributes('decoding')).toBe('async');
    expect(wrapper.find('figcaption').text()).toBe('傍晚的海堤');
    expect(wrapper.findAll('[role="img"]')).toHaveLength(0);
  });

  it('音频纸条卡同步原生 audio 播放、时间进度、失败回落并在卸载时暂停', async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const wrapper = mount(NotebookContentNode, {
      props: { node: mediaCard('audioCard', MEDIA_ID, '雨声留声')! },
    });

    const audioEl = wrapper.get('audio').element as HTMLAudioElement;
    expect(wrapper.find('[data-audio-strip]').exists()).toBe(true);
    expect(wrapper.find('[data-audio-time]').text()).toBe('00:00 / --:--');
    expect(wrapper.find('[data-audio-progress]').attributes('aria-valuenow')).toBe('0');
    for (const svg of wrapper.findAll('svg')) {
      expect(svg.attributes('aria-hidden')).toBe('true');
    }

    Object.defineProperty(audioEl, 'duration', { value: 95, configurable: true });
    Object.defineProperty(audioEl, 'currentTime', { value: 32, writable: true, configurable: true });
    await wrapper.get('audio').trigger('loadedmetadata');
    await wrapper.get('audio').trigger('timeupdate');
    expect(wrapper.find('[data-audio-time]').text()).toBe('00:32 / 01:35');
    expect(Number(wrapper.find('[data-audio-progress]').attributes('aria-valuenow'))).toBe(34);

    const toggle = wrapper.get('[data-audio-toggle]');
    expect(toggle.attributes('aria-pressed')).toBe('false');
    await toggle.trigger('click');
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(toggle.attributes('aria-pressed')).toBe('true');

    const progress = wrapper.get('[data-audio-progress]');
    vi.spyOn(progress.element, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: 100,
    } as DOMRect);
    await progress.trigger('click', { clientX: 50 });
    expect(audioEl.currentTime).toBeCloseTo(47.5, 1);

    await toggle.trigger('click');
    expect(toggle.attributes('aria-pressed')).toBe('false');

    wrapper.unmount();
    expect(pauseSpy).toHaveBeenCalled();

    playSpy.mockRejectedValueOnce(new Error('blocked'));
    const blocked = mount(NotebookContentNode, {
      props: { node: mediaCard('audioCard', MEDIA_ID)! },
    });
    await blocked.get('[data-audio-toggle]').trigger('click');
    await Promise.resolve();
    expect(blocked.get('[data-audio-toggle]').attributes('aria-pressed')).toBe('false');

    const broken = mount(NotebookContentNode, {
      props: { node: mediaCard('audioCard', MEDIA_ID)! },
    });
    await broken.get('audio').trigger('error');
    expect(broken.find('[role="status"]').text()).toContain('音频暂不可播放');
    expect(broken.find('audio').exists()).toBe(false);
    expect(broken.find('[data-audio-strip]').exists()).toBe(false);

    const missingImg = mount(NotebookContentNode, {
      props: { node: { type: 'imageCard', attrs: {} } },
    });
    expect(missingImg.find('[role="status"]').text()).toContain('图片暂不可见');
    const missingAudio = mount(NotebookContentNode, {
      props: { node: { type: 'audioCard', attrs: {} } },
    });
    expect(missingAudio.find('[role="status"]').text()).toContain('音频暂不可播放');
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
