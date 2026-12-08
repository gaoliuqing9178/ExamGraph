import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';

import HomeView from './HomeView.vue';

describe('HomeView', () => {
  it('渲染产品名与一句话定位', () => {
    const wrapper = mount(HomeView);

    expect(wrapper.find('h1').text()).toBe('考图急救站');
    expect(wrapper.text()).toContain('先学什么');
  });
});
