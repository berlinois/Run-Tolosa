#!/usr/bin/env python3
"""Périmètre intra-périphérique (décidé le 23/12/2026) : l'appli ne couvre que l'intérieur du périph.

Applique la limite à tout le référentiel embarqué, EN PLACE, après les extractions :
  - public/streets/periph.geojson : l'intérieur du périph (A620, A61, A62), voile de la carte ;
  - toulouse.json : seuls les tronçons dont le milieu est dedans restent (une rue qui traverse
    le périph ne garde que sa partie intérieure) ; version suffixée « -periph » ;
  - petits et grands quartiers coupés au périph ; ceux qui sont dehors disparaissent ; un petit
    quartier à moins de 10 % dedans (Ginestous, Sept Deniers) rejoint son voisin ;
  - parcs dehors retirés ; terrains, trottoirs et tronçons des quartiers alignés ;
  - trésors dehors retirés, quartier recalculé sur les contours coupés.

Rejouable sans risque (idempotent). Demande shapely (pip install shapely).
Usage : python3 scripts/periph.py            (reprend public/streets/periph.geojson)
        python3 scripts/periph.py --trace    (redemande le tracé du périph à Overpass)
        python3 scripts/periph.py --trace --autoroutes reponse.json   (tracé depuis une réponse déjà obtenue)
"""
import json
import sys
import time
import urllib.parse
import urllib.request

from shapely.geometry import LineString, MultiLineString, Point, Polygon, MultiPolygon, mapping, shape
from shapely.ops import polylabel, unary_union
from shapely.prepared import prep

S = 'public/streets/'
T = 'public/tresors/tresors.json'
SUFFIX = '-periph'
# Un petit quartier dont moins de cette part est dans le périph rejoint son voisin.
SLIVER_SHARE = 0.10
# Fermeture de la boucle : les autoroutes du périph ne se touchent pas aux échangeurs.
CLOSE_DEG = 0.002


def load(p):
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def save(p, data):
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))


def r6(geom):
    """Coordonnées arrondies à 6 décimales (~10 cm), comme le reste du référentiel."""
    def rnd(c):
        return [round(c[0], 6), round(c[1], 6)]
    g = mapping(geom)
    def walk(x):
        if isinstance(x[0], (int, float)):
            return rnd(x)
        return [walk(y) for y in x]
    g['coordinates'] = walk(g['coordinates'])
    return g


def overpass(query):
    servers = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
    for attempt in range(8):
        url = servers[attempt % len(servers)]
        try:
            req = urllib.request.Request(url, data=urllib.parse.urlencode({'data': query}).encode(),
                                         headers={'User-Agent': 'run-tolosa-periph/1.0 (personal, non-commercial)'})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.load(r)
        except Exception as e:  # serveur saturé : on réessaie
            print(f'Overpass ({url}) : {e}', file=sys.stderr)
            time.sleep(20)
    raise SystemExit('Overpass indisponible')


def build_periph():
    """Intérieur du périph : boucle fermée par les autoroutes A620, A61 et A62."""
    q = '[out:json][timeout:120][bbox:43.53,1.35,43.67,1.52];way["highway"="motorway"]["ref"~"^A 6(20|1|2)$"];out tags geom;'
    # --autoroutes FICHIER : réponse Overpass déjà obtenue (même requête), sans réseau.
    src = sys.argv[sys.argv.index('--autoroutes') + 1] if '--autoroutes' in sys.argv else None
    els = load(src)['elements'] if src else overpass(q)['elements']
    lines = [LineString([(p['lon'], p['lat']) for p in e['geometry']]) for e in els if e['tags'].get('ref') in ('A 620', 'A 61', 'A 62')]
    u = unary_union([l.buffer(CLOSE_DEG) for l in lines])
    holes = sorted((Polygon(h) for g in getattr(u, 'geoms', [u]) for h in g.interiors), key=lambda p: -p.area)
    if not holes or holes[0].area * 111 * 80.6 < 30:
        raise SystemExit('Boucle du périph introuvable')
    # Le trou est à CLOSE_DEG du milieu des chaussées : on l'élargit d'autant.
    inside = holes[0].buffer(CLOSE_DEG).simplify(0.00005)
    save(S + 'periph.geojson', {
        'type': 'FeatureCollection',
        'attribution': '© OpenStreetMap contributors (ODbL)',
        'features': [{'type': 'Feature', 'properties': {'name': 'Intérieur du périphérique'}, 'geometry': r6(inside)}],
    })
    return inside


def label_of(geom, old):
    """Garde l'ancienne position du nom si elle est bien dedans, sinon le centre visuel."""
    if old and geom.buffer(-0.0008).contains(Point(old)):
        return old
    part = max(getattr(geom, 'geoms', [geom]), key=lambda g: g.area)
    p = polylabel(part, tolerance=0.00002)
    return (round(p.x, 6), round(p.y, 6))


def rings(geom):
    out = []
    for g in getattr(geom, 'geoms', [geom]):
        out.append([list(c) for c in g.exterior.coords])
        out += [[list(c) for c in i.coords] for i in g.interiors]
    return out


def polys(geom):
    """Seulement les surfaces (une intersection peut laisser des bouts de lignes)."""
    parts = [g for g in getattr(geom, 'geoms', [geom]) if isinstance(g, (Polygon, MultiPolygon)) and g.area > 0]
    return unary_union(parts) if parts else Polygon()


def contour_lines(shapes, P):
    """Frontières entre quartiers, sans le bord du périph (le voile le montre déjà)."""
    edge = P.exterior.buffer(0.0003)
    lines = unary_union([s.boundary for s in shapes]).difference(edge)
    parts = [g for g in getattr(lines, 'geoms', [lines]) if isinstance(g, LineString) and g.length > 0]
    return [[[round(x, 6), round(y, 6)] for x, y in g.coords] for g in parts]


def main():
    P = build_periph() if '--trace' in sys.argv or '--autoroutes' in sys.argv else shape(load(S + 'periph.geojson')['features'][0]['geometry'])
    pp = prep(P)
    km2 = P.area * 111 * 80.6
    report = [f'Intérieur du périph : {km2:.1f} km²']

    # ---- Rues
    st = load(S + 'toulouse.json')
    old_n = len(st['segments'])
    keep_idx = []
    for i, s in enumerate(st['segments']):
        c = s[5]
        line = LineString([(c[k], c[k + 1]) for k in range(0, len(c), 2)])
        mid = line.interpolate(0.5, normalized=True)
        if pp.contains(mid):
            keep_idx.append(i)
    remap = {old: new for new, old in enumerate(keep_idx)}
    st['segments'] = [st['segments'][i] for i in keep_idx]
    kept_ids = {s[0] for s in st['segments']}
    if not st['version'].endswith(SUFFIX):
        st['version'] += SUFFIX
    st['area'] = "Toulouse, intérieur du périphérique (commune INSEE 31555)"
    version = st['version']
    save(S + 'toulouse.json', st)
    km = sum(s[3] for s in st['segments']) / 1000
    report.append(f'Tronçons : {len(st["segments"])} gardés sur {old_n} ({km:.0f} km)')

    # ---- Terrains fermés
    ter = load(S + 'terrains.json')
    ter['segments'] = {k: v for k, v in ter['segments'].items() if k in kept_ids}
    ter['version'] = version
    save(S + 'terrains.json', ter)

    # ---- Trottoirs : [indice du tronçon de la rue, échantillon]… réindexés
    tr = load(S + 'trottoirs.json')
    sides = {}
    for sid, pairs in tr['sides'].items():
        if sid not in kept_ids:
            continue
        out = []
        for k in range(0, len(pairs), 2):
            if pairs[k] in remap:
                out += [remap[pairs[k]], pairs[k + 1]]
        if out:
            sides[sid] = out
    if tr['version'] == version.removesuffix(SUFFIX) or tr['version'] == version:
        tr['version'] = version
    tr['sides'] = sides
    save(S + 'trottoirs.json', tr)

    # ---- Parcs
    pk = load(S + 'parcs.geojson')
    feats = []
    for f in pk['features']:
        g = shape(f['geometry'])
        ids = [i for i in f['properties'].get('segmentIds', []) if i in kept_ids]
        if not pp.contains(g.representative_point()) or not ids:
            continue
        f['properties']['segmentIds'] = ids
        feats.append(f)
    report.append(f'Parcs : {len(feats)} gardés sur {len(pk["features"])}')
    pk['features'] = feats
    save(S + 'parcs.geojson', pk)

    # ---- Petits quartiers (IRIS regroupés), coupés au périph
    iris = {f['properties']['code']: shape(f['geometry']) for f in load(S + 'iris.geojson')['features']}
    small = load(S + 'petits-quartiers.geojson')
    seg_by = load(S + 'petits-quartiers-troncons.json')
    entries = []
    for f in small['features']:
        full = unary_union([iris[c] for c in f['properties']['iris'] if c in iris])
        cut = polys(full.intersection(P))
        share = cut.area / full.area if full.area else 0
        entries.append({'f': f, 'cut': cut, 'share': share})
    kept = [e for e in entries if e['share'] >= SLIVER_SHARE]
    gone, merged = [], []
    for e in entries:
        if e['share'] >= SLIVER_SHARE:
            continue
        name = e['f']['properties']['name']
        if e['cut'].is_empty:
            gone.append(name)
            seg_by['quartiers'].pop(name, None)
            continue
        # Rejoint le voisin avec qui il partage la plus longue frontière.
        nb = max(kept, key=lambda k: k['cut'].boundary.intersection(e['cut'].buffer(0.0002)).length)
        nb['cut'] = polys(unary_union([nb['cut'], e['cut']]))
        nb['f']['properties']['iris'] = sorted(set(nb['f']['properties']['iris']) | set(e['f']['properties']['iris']))
        nbn = nb['f']['properties']['name']
        seg_by['quartiers'][nbn] = seg_by['quartiers'].get(nbn, []) + seg_by['quartiers'].pop(name, [])
        merged.append(f'{name} → {nbn}')
    for e in kept:
        p = e['f']['properties']
        lab = label_of(e['cut'], (p['labelLon'], p['labelLat']))
        p['labelLon'], p['labelLat'] = lab
        e['f']['geometry'] = {'type': 'MultiLineString', 'coordinates': [[[round(x, 6), round(y, 6)] for x, y in r] for r in rings(e['cut'])]}
    small['features'] = [e['f'] for e in kept]
    save(S + 'petits-quartiers.geojson', small)
    seg_by['quartiers'] = {k: [i for i in v if i in kept_ids] for k, v in seg_by['quartiers'].items()}
    seg_by['streetsVersion'] = version
    save(S + 'petits-quartiers-troncons.json', seg_by)
    save(S + 'petits-quartiers-contours.geojson', {
        'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {},
                                                   'geometry': {'type': 'MultiLineString', 'coordinates': contour_lines([e['cut'] for e in kept], P)}}]})
    report.append(f'Petits quartiers : {len(kept)} gardés sur {len(entries)} ; dehors : {", ".join(gone) or "aucun"} ; rattachés : {", ".join(merged) or "aucun"}')

    # ---- Grands quartiers
    big = load(S + 'grands-quartiers.geojson')
    bkept, bgone = [], []
    for f in big['features']:
        g = shape(f['geometry'])
        cut = polys(g.intersection(P))
        if cut.is_empty or cut.area / g.area < 0.01:
            bgone.append(f['properties']['name'])
            continue
        p = f['properties']
        p['labelLon'], p['labelLat'] = label_of(cut, (p['labelLon'], p['labelLat']))
        f['geometry'] = r6(cut)
        bkept.append((f, cut))
    big['features'] = [f for f, _ in bkept]
    save(S + 'grands-quartiers.geojson', big)
    save(S + 'grands-quartiers-contours.geojson', {
        'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {},
                                                   'geometry': {'type': 'MultiLineString', 'coordinates': contour_lines([c for _, c in bkept], P)}}]})
    report.append(f'Grands quartiers : {len(bkept)} gardés ; dehors : {", ".join(bgone) or "aucun"}')

    # ---- Trésors
    try:
        tz = load(T)
    except FileNotFoundError:
        tz = None
    if tz:
        names = [(e['f']['properties']['name'], prep(e['cut'])) for e in kept]
        before = len(tz['items'])
        items = []
        for x in tz['items']:
            pt = Point(x['lng'], x['lat'])
            if not pp.contains(pt):
                continue
            q = next((n for n, g in names if g.contains(pt)), None)
            if q:
                x['q'] = q
            items.append(x)
        tz['items'] = items
        save(T, tz)
        report.append(f'Trésors : {len(items)} gardés sur {before}')

    print('\n'.join(report))


if __name__ == '__main__':
    main()
