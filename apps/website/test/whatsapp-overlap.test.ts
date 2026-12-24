import { describe, expect, it } from 'vitest';
import { overlapsAny } from '../src/components/whatsapp-overlap.ts';

const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

describe('WhatsApp-Button über Bedienelementen', () => {
  const button = box(300, 700, 48, 48);

  it('erkennt ein Element darunter', () => {
    expect(overlapsAny(button, [box(20, 720, 320, 44)])).toBe(true);
  });

  it('übergeht Elemente daneben und ausgeblendete', () => {
    expect(overlapsAny(button, [box(20, 600, 320, 44), box(310, 710, 0, 0)])).toBe(false);
  });
});
