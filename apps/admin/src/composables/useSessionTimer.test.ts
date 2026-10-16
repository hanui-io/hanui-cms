import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatRemaining, useSessionTimer, WARN_BEFORE_SECONDS } from './useSessionTimer';

describe('로그인 만료 시계', () => {
  const timer = useSessionTimer();
  beforeEach(() => {
    vi.useFakeTimers();
    timer.reset();
  });
  afterEach(() => {
    timer.reset();
    vi.useRealTimers();
  });

  it('유지 시간에서 2분이 남으면 안내하고, 서버 응답(touch)이 오면 처음부터 다시 잰다', () => {
    const onExpire = vi.fn();
    timer.touch(300);
    timer.start(onExpire);
    vi.advanceTimersByTime((300 - WARN_BEFORE_SECONDS - 1) * 1000);
    expect(timer.warning.value).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(timer.warning.value).toBe(true);
    timer.touch();
    vi.advanceTimersByTime(1000);
    expect(timer.warning.value).toBe(false);
    expect(timer.remaining.value).toBe(299);
  });

  it('시간이 다 되면 한 번만 onExpire를 부른다', async () => {
    const onExpire = vi.fn().mockResolvedValue(undefined);
    timer.touch(130);
    timer.start(onExpire);
    vi.advanceTimersByTime(135 * 1000);
    await vi.runOnlyPendingTimersAsync();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('창을 닫으면(dismiss) 다음 연장 전까지 다시 띄우지 않고, 로그아웃(stop)하면 남은 시간이 없다', () => {
    timer.touch(130);
    timer.start(() => undefined);
    vi.advanceTimersByTime(20 * 1000);
    expect(timer.warning.value).toBe(true);
    timer.dismiss();
    expect(timer.warning.value).toBe(false);
    timer.stop();
    expect(timer.remaining.value).toBeNull();
  });

  it('남은 시간 표시', () => {
    expect(formatRemaining(120)).toBe('2분');
    expect(formatRemaining(90)).toBe('1분 30초');
    expect(formatRemaining(9)).toBe('9초');
  });
});
