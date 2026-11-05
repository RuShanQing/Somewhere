import { beforeEach, describe, expect, it } from 'vitest';
import {
  hasFatalError,
  reportFatalError,
  resetFatalError,
} from '../src/shared/state/app-health';

describe('全局致命错误状态', () => {
  beforeEach(() => {
    resetFatalError();
  });

  it('默认没有致命错误，报告后置位，可重置', () => {
    expect(hasFatalError.value).toBe(false);

    reportFatalError();
    expect(hasFatalError.value).toBe(true);

    resetFatalError();
    expect(hasFatalError.value).toBe(false);
  });

  it('重复报告保持幂等', () => {
    reportFatalError();
    reportFatalError();

    expect(hasFatalError.value).toBe(true);
  });
});
