/** Gekürzte Antworten der wger-API für Tests (Struktur wie /api/v2/exerciseinfo/). */
import type { WgerExercise, WgerLicense } from '../../src/wger/transform.ts';

export const licenses = new Map<number, WgerLicense>([
  [1, { id: 1, short_name: 'CC-BY-SA 3', url: 'https://creativecommons.org/licenses/by-sa/3.0/' }],
  [2, { id: 2, short_name: 'CC-BY-SA 4', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }],
]);

export const bankdruecken: WgerExercise = {
  uuid: 'c7f6d8c6-1111-4b4b-9c9c-000000000001',
  category: { id: 11 },
  equipment: [{ id: 1 }, { id: 8 }],
  muscles: [{ id: 4 }],
  muscles_secondary: [{ id: 5 }, { id: 4 }, { id: 99 }],
  license: { short_name: 'CC-BY-SA 3 ', url: 'https://creativecommons.org/licenses/by-sa/3.0/' },
  license_author: 'sistab2',
  translations: [
    {
      language: 1,
      name: ' Bankdrücken LH ',
      description:
        '<p>Lege dich auf die Bank.</p><ul><li>Stange&nbsp;greifen</li><li>Drücken</li></ul>',
      license: 2,
      license_author: '',
    },
    {
      language: 2,
      name: 'Bench Press',
      description: '<p>Lie down.</p>',
      license: 1,
      license_author: 'x',
    },
    { language: 4, name: 'Press de banca', description: '', license: 1, license_author: 'y' },
  ],
};
