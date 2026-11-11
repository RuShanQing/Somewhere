import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import {
  ACCENT_HEX,
  avatarDataUri,
  defaultAvatarFor,
  renderAvatarSvg,
  resolveComposition,
} from '../src/shared/avatar/avatar';
import UserAvatar from '../src/shared/ui/UserAvatar.vue';

function composition() {
  return {
    version: 1,
    parts: {
      face: 'face-round',
      eyes: 'eyes-dot',
      brows: 'brows-soft',
      mouth: 'mouth-smile',
      hair: 'hair-short',
      accessory: 'none',
      top: 'top-tee',
      background: 'bg-dots',
    },
    colors: { accessory: 0, top: 0, background: 2 },
  };
}

describe('头像组合解析', () => {
  it('已定制返回原组合；未定制返回确定性默认', () => {
    const custom = composition();
    expect(resolveComposition('user-a', custom)).toEqual(custom);
    expect(resolveComposition('user-a', null)).toEqual(defaultAvatarFor('user-a'));
    expect(resolveComposition('user-a', undefined)).toEqual(defaultAvatarFor('user-a'));
  });

  it('默认头像稳定且不同用户不同', () => {
    expect(defaultAvatarFor('user-a')).toEqual(defaultAvatarFor('user-a'));
    expect(defaultAvatarFor('user-a')).not.toEqual(defaultAvatarFor('user-b'));
  });
});

describe('头像 SVG 渲染', () => {
  it('圆形构图，人物主体黑白灰，点缀色只用于指定槽位', () => {
    const svg = renderAvatarSvg(composition());
    expect(svg).toContain('viewBox="0 0 100 100"');
    expect(svg).toContain('<circle'); // 圆形背景/脸型
    // 上衣用橙色点缀，背景用柠檬黄点缀
    expect(svg).toContain(ACCENT_HEX.orange);
    expect(svg).toContain(ACCENT_HEX.yellow);
  });

  it('不同组合产生不同 SVG', () => {
    const a = composition();
    const b = composition();
    b.parts.face = 'face-square';
    b.colors.top = 1;
    expect(renderAvatarSvg(a)).not.toEqual(renderAvatarSvg(b));
  });

  it('data URI 以 svg+xml 开头且可解码回 SVG', () => {
    const uri = avatarDataUri(composition());
    expect(uri.startsWith('data:image/svg+xml,')).toBe(true);
    expect(decodeURIComponent(uri.slice('data:image/svg+xml,'.length))).toContain('<svg');
  });
});

describe('UserAvatar 组件', () => {
  it('渲染 img，尺寸与替代文本可控', () => {
    const wrapper = mount(UserAvatar, {
      props: { userId: 'user-a', avatar: composition(), size: 64, label: '旅人头像' },
    });
    const img = wrapper.find('img');
    expect(img.exists()).toBe(true);
    expect(img.attributes('width')).toBe('64');
    expect(img.attributes('height')).toBe('64');
    expect(img.attributes('alt')).toBe('旅人头像');
    expect(img.attributes('src')).toBe(avatarDataUri(composition()));
  });

  it('未定制时用该用户的确定性默认头像', () => {
    const wrapper = mount(UserAvatar, { props: { userId: 'user-a', avatar: null } });
    expect(wrapper.find('img').attributes('src')).toBe(avatarDataUri(defaultAvatarFor('user-a')));
  });
});