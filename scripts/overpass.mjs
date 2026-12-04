// Appel Overpass partagé par les extractions : overpass-api.de répond souvent 502 ou dépasse le
// délai, donc plusieurs essais en alternant avec des miroirs publics.
export const OVERPASS_SERVERS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** Réponse JSON d'Overpass pour `query`, ou une erreur après `attempts` essais. */
export async function overpass(query, attempts = 12) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const url = OVERPASS_SERVERS[attempt % OVERPASS_SERVERS.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'User-Agent': 'run-tolosa-street-extractor/1.0 (personal, non-commercial)', Accept: 'application/json' },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(240_000),
      });
      const text = await res.text();
      // Certains miroirs répondent 200 avec une erreur en XML : on ne garde que du JSON.
      if (res.ok && text.trimStart().startsWith('{')) {
        const json = JSON.parse(text);
        if (json.remark && !json.elements?.length) throw new Error(json.remark);
        return json;
      }
      console.warn(`${url} : HTTP ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`);
    } catch (e) {
      console.warn(`${url} : ${e.cause?.code ?? e.message}`);
    }
    await new Promise((r) => setTimeout(r, 20_000));
  }
  throw new Error('Overpass indisponible');
}
