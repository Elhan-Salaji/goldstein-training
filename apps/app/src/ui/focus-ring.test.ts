import { afterEach, describe, expect, it, vi } from 'vitest';
import { installFocusRing } from './focus-ring.web.ts';

/** Gerade so viel DOM, wie der Ring braucht. */
function fakeDocument() {
  const rules: string[] = [];
  const style = {
    sheet: { cssRules: rules, insertRule: (rule: string, at: number) => rules.splice(at, 0, rule) },
  };
  const appended: unknown[] = [];
  return {
    rules,
    appended,
    document: {
      adoptedStyleSheets: [] as unknown[],
      createElement: () => style,
      head: { appendChild: (node: unknown) => appended.push(node) },
    },
  };
}

describe('installFocusRing', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('nutzt ein konstruiertes Stylesheet, wo es das gibt', () => {
    const fake = fakeDocument();
    vi.stubGlobal('document', fake.document);
    vi.stubGlobal(
      'CSSStyleSheet',
      class {
        replaceSync() {}
      },
    );
    installFocusRing();
    expect(fake.document.adoptedStyleSheets).toHaveLength(1);
    expect(fake.appended).toHaveLength(0);
  });

  it('fällt ohne konstruierbare Stylesheets auf ein leeres <style> zurück', () => {
    const fake = fakeDocument();
    vi.stubGlobal('document', fake.document);
    vi.stubGlobal('CSSStyleSheet', function Unsupported() {
      throw new TypeError('Illegal constructor');
    });
    installFocusRing();
    expect(fake.appended).toHaveLength(1);
    expect(fake.rules).toHaveLength(2);
    expect(fake.rules[0]).toContain(':focus-visible');
  });

  it('verhindert den Start auch dann nicht, wenn gar nichts geht', () => {
    vi.stubGlobal('document', {});
    vi.stubGlobal('CSSStyleSheet', undefined);
    expect(() => {
      installFocusRing();
    }).not.toThrow();
  });
});
