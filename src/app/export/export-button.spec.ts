import { describe, expect, it } from 'vitest';
import { importMessage } from './export-button';

describe('importMessage', () => {
  it('annonce les marches ajoutées', () => {
    expect(importMessage({ imported: 4, skipped: 0 })).toBe('✓ 4 marches importées');
    expect(importMessage({ imported: 1, skipped: 0 })).toBe('✓ 1 marche importée');
  });
  it('signale les marches déjà présentes', () => {
    expect(importMessage({ imported: 2, skipped: 1 })).toBe('✓ 2 marches importées (1 déjà présente, gardée telle quelle)');
    expect(importMessage({ imported: 0, skipped: 4 })).toBe('Aucune nouvelle marche (4 déjà présentes, gardées telles quelles)');
  });
});
