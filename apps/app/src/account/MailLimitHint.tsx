import { Body } from '../ui/components.tsx';

/** Steht nach jedem Absenden, unabhängig vom Ergebnis, damit er kein Konto verrät. */
export function MailLimitHint() {
  return (
    <Body muted>
      Wir schicken in der Regel höchstens drei solche Mails pro Stunde. Schau auch im Spam-Ordner
      nach.
    </Body>
  );
}
