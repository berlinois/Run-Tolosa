import type { WalkRecap } from './recap.model';
import { withoutStaleFacts } from './recap.store';

const recap = (walkId: string, funId: string, steps?: number) =>
  ({ walkId, steps, fun: { id: funId, family: 'equivalence', icon: '', text: '' } }) as unknown as WalkRecap;

describe('withoutStaleFacts', () => {
  it('écarte les récaps dont la stat répétait les pas comptés, garde les autres', () => {
    const kept = withoutStaleFacts([recap('a', 'pas', 4160), recap('b', 'pas'), recap('c', 'sernin', 3000)]);
    expect(kept.map((r) => r.walkId)).toEqual(['b', 'c']);
  });
});
