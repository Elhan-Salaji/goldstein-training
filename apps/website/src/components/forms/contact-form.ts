/** Verdrahtet ein Anfrageformular (ContactForm.astro): Fehlertexte, Fokus und Versand. */
import { deriveKeySha } from '@gt/contracts';
import { type Challenge, solveChallenge } from 'altcha-lib';
import {
  CONTACT_FIELDS,
  checkRequest,
  fieldMessage,
  type ContactField,
} from './contact-validation.ts';

/** Der Server meldet mit 503, dass der Versand nicht eingerichtet ist. */
class NotConfigured extends Error {}

/** Spamschutz ohne Drittanbieter (ADR 0014): Rätsel holen und im Browser lösen. */
async function proofOfWork(base: string) {
  const response = await fetch(`${base}/challenge`);
  if (response.status === 503) throw new NotConfigured();
  if (!response.ok) throw new Error('Rätsel nicht verfügbar');
  const challenge = (await response.json()) as Challenge;
  const solution = await solveChallenge({ challenge, deriveKey: deriveKeySha });
  if (solution === null) throw new Error('Rätsel nicht gelöst');
  return { challenge, solution };
}

export function wireContactForm(
  form: HTMLFormElement,
  endpoint: unknown,
  solve: (base: string) => Promise<unknown> = proofOfWork,
): void {
  const alerts = [...form.querySelectorAll<HTMLElement>('[data-alert]')];
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const show = (kind: string): void => {
    for (const alert of alerts) alert.hidden = alert.dataset['alert'] !== kind;
  };

  for (const close of form.querySelectorAll<HTMLElement>('[data-alert-close]')) {
    close.addEventListener('click', () => {
      const alert = close.closest<HTMLElement>('[data-alert]');
      if (alert) alert.hidden = true;
    });
  }

  const control = (name: ContactField): HTMLInputElement | HTMLSelectElement | null => {
    const element = form.elements.namedItem(name);
    return element instanceof HTMLInputElement || element instanceof HTMLSelectElement
      ? element
      : null;
  };

  const setError = (name: ContactField, message: string): void => {
    const field = control(name);
    const error = form.querySelector<HTMLElement>(`[data-error="${name}"]`);
    if (!field || !error) return;
    const text = error.querySelector('span');
    if (text) text.textContent = message;
    error.hidden = message === '';
    if (message === '') {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-describedby');
    } else {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', error.id);
    }
  };

  // Die Meldungen des Browsers ersetzt der Text am Feld.
  form.noValidate = true;

  // Fehler zurücksetzen, sobald sich das Feld ändert.
  form.addEventListener('input', (event) => {
    const name = CONTACT_FIELDS.find((field) => control(field) === event.target);
    if (name) setError(name, '');
  });

  let sending = false;
  const label = form.querySelector<HTMLElement>('[data-submit-label]');
  const idle = label?.textContent ?? '';
  const setSending = (busy: boolean): void => {
    sending = busy;
    // aria-disabled statt disabled: Der Fokus bleibt auf dem Button.
    submit?.setAttribute('aria-disabled', String(busy));
    submit?.setAttribute('aria-busy', String(busy));
    const spinner = form.querySelector<HTMLElement>('[data-spinner]');
    const status = form.querySelector<HTMLElement>('[data-sending]');
    if (spinner) spinner.hidden = !busy;
    if (label) label.textContent = busy ? 'Wird gesendet …' : idle;
    if (status) status.textContent = busy ? 'Wird gesendet …' : '';
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (sending) return;
    show('');
    const data = new FormData(form);
    const result = checkRequest(data, form.dataset['contactForm'] ?? '');
    let first: HTMLElement | null = null;
    for (const name of CONTACT_FIELDS) {
      const field = control(name);
      if (!field) continue;
      const message = fieldMessage(
        name,
        field.validity,
        result.success ? undefined : result.errors[name],
      );
      setError(name, message);
      if (message !== '') first ??= field;
    }
    if (first || !result.success) {
      first?.focus();
      return;
    }

    if (typeof endpoint !== 'string' || endpoint === '') {
      show('disabled');
      return;
    }

    setSending(true);
    const honeypot = data.get('website');
    solve(endpoint)
      .then((altcha) =>
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...result.data,
            website: typeof honeypot === 'string' ? honeypot : '',
            altcha,
          }),
        }),
      )
      .then((response) => {
        show(response.ok ? 'success' : response.status === 503 ? 'disabled' : 'error');
        if (response.ok) form.reset();
      })
      .catch((error: unknown) => show(error instanceof NotConfigured ? 'disabled' : 'error'))
      .finally(() => setSending(false));
  });
}
