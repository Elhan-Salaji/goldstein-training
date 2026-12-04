/** Fehler der API, ohne Abhängigkeit von React Native (auch in Tests nutzbar). */

export interface FieldError {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fields: FieldError[] = [],
    /** Fehlercode von Better Auth, z. B. EMAIL_NOT_VERIFIED. */
    readonly code?: string,
  ) {
    super(message);
  }
}
