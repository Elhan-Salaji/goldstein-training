/**
 * Name eines Kontos und Anzeigename im Profil. Der Kontoname steht in Mails an
 * eine Adresse, die bei der Registrierung noch niemandem nachgewiesen gehört.
 * Er darf deshalb weder lang sein noch einen Link ergeben.
 */
import * as z from 'zod';

export const MAX_NAME_LENGTH = 60;

export const NAME_MESSAGE = `Bitte gib einen Namen mit höchstens ${String(MAX_NAME_LENGTH)} Zeichen ein, ohne Zeilenumbrüche, Schrägstriche und Internetadressen.`;

// Steuer-, Zeilen- und unsichtbare Zeichen. U+200D verbindet Emoji und bleibt erlaubt.
const HIDDEN = /(?!\u200d)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
// Schrägstriche (also auch "://"), "www." und alles wie "name.de": Mailprogramme
// machen daraus Links. "Dr. Meier" und "J. R. Ewing" bleiben möglich.
const LINK = /[/\\]|www[.。]|[\p{L}\p{N}-][.。]\p{L}{2,}/iu;

const isPlainName = (value: string): boolean =>
  // NFKC: Sonst kämen Zeichen wie "／" und "．" an der Regel vorbei.
  !HIDDEN.test(value) && !LINK.test(value.normalize('NFKC').replaceAll('\u200d', ''));

export const userNameSchema = z
  .string()
  .trim()
  .min(1, 'Bitte gib einen Namen ein.')
  .max(MAX_NAME_LENGTH, NAME_MESSAGE)
  .refine(isPlainName, NAME_MESSAGE);
