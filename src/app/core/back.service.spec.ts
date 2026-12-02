import { BackService } from './back.service';

describe('BackService', () => {
  it('ferme le plus haut d\'abord, puis le suivant', () => {
    const s = new BackService();
    let page = true, sheet = true;
    s.register(10, () => (page ? ((page = false), true) : false));
    s.register(30, () => (sheet ? ((sheet = false), true) : false));
    expect(s.back()).toBe(true);
    expect([sheet, page]).toEqual([false, true]);
    expect(s.back()).toBe(true);
    expect(page).toBe(false);
    expect(s.back()).toBe(false);
  });
});
