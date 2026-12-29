import { outOfPlayLines } from './out-of-play';
import type { StreetIndex } from './street-index';
import { parseStreets } from './streets';

const streets = parseStreets({
  version: 't',
  names: ['', 'Rue A'],
  highways: ['footway', 'residential'],
  districts: [],
  segments: [
    ['w1:0', 1, 1, 100, -1, [0, 0, 0.001, 0]], // rue qui compte
    ['w2:0', 0, 0, 20, -1, [0, 0.001, 0.0002, 0.001]], // petit chemin sans nom (minor)
    ['w3:0', 0, 0, 30, -1, [0, 0.0001, 0.0003, 0.0001]], // trottoir de la rue A (minor, side)
    ['w4:0', 0, 0, 40, -1, [0.002, 0, 0.002, 0.0003]], // allée de parc
  ],
});

const index: StreetIndex = {
  streets: [
    { name: 'Rue A', segmentIds: ['w1:0'], lengthM: 100, minor: false },
    { name: '', segmentIds: ['w2:0'], lengthM: 20, minor: true },
    { name: '', segmentIds: ['w3:0'], lengthM: 30, minor: true },
    { name: 'Parc', segmentIds: ['w4:0'], lengthM: 40, minor: false, park: 'p1' },
  ],
  streetOf: new Map(),
  sides: new Map([['w3:0', []]]),
  twins: new Map(),
};

describe('out-of-play', () => {
  it('estompe les voies minor et celles écartées à l\'extraction, pas les trottoirs ni les rues', () => {
    const f = outOfPlayLines(index, streets, { lines: [[1, 1, 1.001, 1.001]] });
    expect(f.geometry.coordinates).toEqual([
      [[1, 1], [1.001, 1.001]],
      [[0, 0.001], [0.0002, 0.001]],
    ]);
  });

  it('sans index ni fichier : rien', () => {
    expect(outOfPlayLines(null, null, null).geometry.coordinates).toEqual([]);
  });
});
