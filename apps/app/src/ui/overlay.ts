/**
 * Offene Überlagerungen. Solange eine noch offen ist oder ausblendet, holt sie
 * den Fokus zu sich und gibt ihn danach an ihren Auslöser zurück. Wer den Fokus
 * woandershin setzen will (z. B. eine Rückfrage aus einem Menü), wartet darauf.
 */
let open = 0;
const waiting = new Set<() => void>();

/** Falls eine Überlagerung ihr Ende nie meldet. */
const LATEST_MS = 1000;

/** Meldet eine Überlagerung an. Die Rückgabe meldet sie ab, auch mehrfach aufrufbar. */
export function holdFocus(): () => void {
  open += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    open -= 1;
    if (open === 0) for (const run of [...waiting]) run();
  };
}

/** `run` sofort, wenn nichts offen ist, sonst danach. Die Rückgabe bricht ab. */
export function whenFocusFree(run: () => void): () => void {
  if (open === 0) {
    run();
    return () => undefined;
  }
  const done = () => {
    cancel();
    run();
  };
  const timer = setTimeout(done, LATEST_MS);
  const cancel = () => {
    clearTimeout(timer);
    waiting.delete(done);
  };
  waiting.add(done);
  return cancel;
}
