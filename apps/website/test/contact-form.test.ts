import { CONTACT_MESSAGES } from '@gt/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wireContactForm } from '../src/components/forms/contact-form.ts';

/* Nachbau nur der Teile des Formulars, die die Verdrahtung anfasst (ohne Browser). */
class FakeElement {
  hidden = false;
  textContent = '';
  dataset: Record<string, string> = {};
  attributes = new Map<string, string>();
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  addEventListener(): void {}
}

let focused: string | null = null;

class FakeInput extends FakeElement {
  value = '';
  checked = false;
  constructor(
    readonly name: string,
    private readonly required: boolean,
  ) {
    super();
  }
  get validity() {
    const empty = this.name === 'einwilligung' ? !this.checked : this.value === '';
    const valueMissing = this.required && empty;
    return { valid: !valueMissing, valueMissing, typeMismatch: false };
  }
  focus(): void {
    focused = this.name;
  }
}

class FakeSelect extends FakeInput {}

function fakeForm() {
  const controls = [
    new FakeInput('name', true),
    new FakeInput('telefon', true),
    new FakeInput('email', false),
    new FakeSelect('trainingsziel', true),
    new FakeInput('einwilligung', true),
  ];
  const errors = new Map(
    controls.map((control) => {
      const text = new FakeElement();
      const box = Object.assign(new FakeElement(), {
        id: `paket-${control.name}-fehler`,
        hidden: true,
        querySelector: () => text,
      });
      return [control.name, { box, text }];
    }),
  );
  let submit: (event: { preventDefault: () => void }) => void = () => {};
  const form = {
    dataset: { contactForm: 'paket' },
    noValidate: false,
    controls,
    elements: { namedItem: (name: string) => controls.find((c) => c.name === name) ?? null },
    querySelector: (selector: string) =>
      errors.get(/data-error="(\w+)"/.exec(selector)?.[1] ?? '')?.box ?? null,
    querySelectorAll: () => [],
    addEventListener: (type: string, listener: typeof submit) => {
      if (type === 'submit') submit = listener;
    },
    reset: () => {},
  };
  return {
    form,
    errors,
    element: form as unknown as HTMLFormElement,
    control: (name: string) => {
      const found = controls.find((c) => c.name === name);
      if (!found) throw new Error(`Feld ${name} fehlt`);
      return found;
    },
    submit: () => submit({ preventDefault: () => {} }),
  };
}

describe('Verdrahtung des Anfrageformulars', () => {
  const post = vi.fn(() => Promise.resolve({ ok: true, status: 200 }));

  beforeEach(() => {
    focused = null;
    post.mockClear();
    vi.stubGlobal('HTMLInputElement', FakeInput);
    vi.stubGlobal('HTMLSelectElement', FakeSelect);
    vi.stubGlobal('fetch', post);
    vi.stubGlobal(
      'FormData',
      class {
        private readonly values = new Map<string, string>();
        constructor(source: ReturnType<typeof fakeForm>['form']) {
          for (const c of source.controls) {
            if (c.name === 'einwilligung') {
              if (c.checked) this.values.set(c.name, 'on');
            } else this.values.set(c.name, c.value);
          }
        }
        get(name: string): string | null {
          return this.values.get(name) ?? null;
        }
      },
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it('setzt beim leeren Absenden den Fokus auf name und verbindet die Fehlertexte', () => {
    const { element, errors, control, submit } = fakeForm();
    wireContactForm(element, 'https://example.test/kontakt');
    submit();

    expect(element.noValidate).toBe(true);
    expect(focused).toBe('name');
    for (const name of ['name', 'telefon', 'trainingsziel', 'einwilligung']) {
      expect(control(name).attributes.get('aria-invalid')).toBe('true');
      expect(control(name).attributes.get('aria-describedby')).toBe(`paket-${name}-fehler`);
      expect(errors.get(name)?.box.hidden).toBe(false);
    }
    expect(errors.get('trainingsziel')?.text.textContent).toBe(CONTACT_MESSAGES.goal);
    expect(control('email').attributes.has('aria-invalid')).toBe(false);
    expect(post).not.toHaveBeenCalled();
  });

  it('sendet bei zweimaligem gültigem Absenden genau einen POST', async () => {
    const { element, control, submit } = fakeForm();
    const solve = vi.fn(() => Promise.resolve({}));
    wireContactForm(element, 'https://example.test/kontakt', solve);
    control('name').value = 'Erika Muster';
    control('telefon').value = '+49 711 123456';
    control('trainingsziel').value = 'Athletik';
    control('einwilligung').checked = true;
    submit();
    submit();

    await vi.waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      'https://example.test/kontakt',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(solve).toHaveBeenCalledTimes(1);
  });
});
