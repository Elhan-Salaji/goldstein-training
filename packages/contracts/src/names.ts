/**
 * Name eines Kontos und Anzeigename im Profil. Der Kontoname steht in Mails an
 * eine Adresse, die bei der Registrierung noch niemandem nachgewiesen gehört.
 * Er darf deshalb weder lang sein noch einen Link ergeben.
 */
import * as z from 'zod';

export const MAX_NAME_LENGTH = 60;

export const NAME_MESSAGE = `Bitte gib einen Namen mit höchstens ${String(MAX_NAME_LENGTH)} Zeichen ein, ohne Zeilenumbrüche, unsichtbare Zeichen und Internetadressen. Statt eines Schrägstrichs schreib „und“. Nach einem Punkt bitte ein Leerzeichen.`;

// Erlaubte unsichtbare Zeichen: Verbinder zwischen Buchstaben (z. B. persische
// Namen, nach einem Virama) und in Emoji-Folgen, Darstellungswahl nach Emoji.
const ALLOWED =
  /(?<=[\p{L}\p{M}])\u200c(?=\p{L})|(?<=\p{M})\u200d(?=\p{L})|(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d(?=\p{Extended_Pictographic})|(?<=\p{Emoji})[\ufe0e\ufe0f]/gu;
// U+2800 (Braille ohne Punkte) zählt als Zeichen, sieht aber leer aus.
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/u;
// Ein Name braucht etwas zum Lesen, nicht nur Satz- oder Kombinationszeichen.
const VISIBLE = /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
// Schrägstriche, "www.", IPv4-Adressen und Punkte in einem Wort ("boese.de").
// "Dr. Meier" und "J. R. Ewing" bleiben erlaubt.
const LINK =
  /[/\\]|www[.。]|\d{1,3}(?:[.。]\d{1,3}){3}|[\p{L}\p{M}\p{N}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}-][.。]\p{L}[\p{L}\p{M}]+/u;

function isPlainName(value: string): boolean {
  if (HIDDEN.test(value.replace(ALLOWED, '')) || !VISIBLE.test(value)) return false;
  // NFKC macht aus vollbreiten Zeichen normale. Unsichtbares fällt vor der Prüfung weg.
  return !LINK.test(value.normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu, ''));
}

export const userNameSchema = z
  .string()
  .trim()
  .min(1, 'Bitte gib einen Namen ein.')
  .max(MAX_NAME_LENGTH, NAME_MESSAGE)
  .refine(isPlainName, NAME_MESSAGE);
