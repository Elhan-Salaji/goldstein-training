import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectUnlessTyped } from './select-on-focus.ts';

describe('selectUnlessTyped', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const field = (value: string) => {
    const document: { activeElement: unknown } = { activeElement: null };
    const node = { value, select: vi.fn<() => void>(), ownerDocument: document };
    document.activeElement = node;
    return node;
  };

  it('markiert den Inhalt, wenn noch nicht getippt wurde', () => {
    const node = field('100');
    selectUnlessTyped(node);
    expect(node.select).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(node.select).toHaveBeenCalledOnce();
  });

  it('lässt schon Getipptes stehen', () => {
    const node = field('');
    selectUnlessTyped(node);
    node.value = '7';
    vi.runAllTimers();
    expect(node.select).not.toHaveBeenCalled();
  });

  it('markiert nichts, wenn das Feld den Fokus schon verloren hat', () => {
    const node = field('100');
    selectUnlessTyped(node);
    node.ownerDocument.activeElement = null;
    vi.runAllTimers();
    expect(node.select).not.toHaveBeenCalled();
  });
});
