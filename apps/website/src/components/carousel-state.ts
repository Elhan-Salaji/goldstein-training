/** Wann das Karussell steht: per Schalter, durch Tastaturfokus oder unter dem Mauszeiger. */
export interface CarouselState {
  stopped: boolean;
  focused: boolean;
  hovered: boolean;
}

/** Läuft das Karussell gerade? */
export const isRunning = (state: CarouselState): boolean =>
  !state.stopped && !state.focused && !state.hovered;

/**
 * Klick auf den Schalter: hält an oder setzt fort. Fortsetzen hebt auch die Pause
 * durch den Fokus auf, denn der Fokus bleibt auf dem Schalter.
 */
export const toggle = (state: CarouselState): CarouselState => ({
  ...state,
  stopped: !(state.stopped || state.focused),
  focused: false,
});

export const buttonLabel = (state: CarouselState): string =>
  state.stopped || state.focused ? 'Bewegung fortsetzen' : 'Bewegung anhalten';
