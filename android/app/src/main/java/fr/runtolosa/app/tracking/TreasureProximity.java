package fr.runtolosa.app.tracking;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Trésors frôlés pendant une marche, côté service GPS : marche aussi écran éteint ou appli fermée.
 * Même règle que l'appli (src/app/treasures/treasures.ts) : point GPS assez précis (≤ 25 m),
 * trésor à moins de 50 m, pas déjà trouvé. Un trésor n'est signalé qu'une fois par passage :
 * il faut s'en éloigner au-delà de 120 m puis revenir à moins de 50 m pour qu'il vibre à nouveau.
 * Sans dépendance Android, pour être testable avec un simple JDK.
 */
public final class TreasureProximity {

    public static final double GRAZE_M = 50;
    /** Au-delà, on est sorti de la zone du trésor (GRAZE_EXIT_M dans l'appli). */
    public static final double EXIT_M = 120;
    public static final double MAX_ACCURACY_M = 25;
    /** Cases d'environ 550 m × 400 m : seuls les trésors des cases voisines d'un point sont testés. */
    private static final double STEP = 0.005;

    private final Map<String, List<Integer>> cells = new HashMap<>();
    private final Map<String, Integer> index = new HashMap<>();
    private final String[] ids;
    private final double[] lats;
    private final double[] lons;
    private final Set<String> found = new HashSet<>();
    /** Trésors dont on est dans la zone (déjà signalés pour ce passage). */
    private final Set<String> inside = new HashSet<>();

    /**
     * @param ids    identifiants des trésors
     * @param lats   latitudes
     * @param lons   longitudes
     * @param found  trésors déjà trouvés (jamais signalés)
     * @param inside trésors déjà signalés pendant cette marche : pas de nouvelle vibration avant d'en être sorti
     */
    public TreasureProximity(String[] ids, double[] lats, double[] lons, Collection<String> found, Collection<String> inside) {
        this.ids = ids;
        this.lats = lats;
        this.lons = lons;
        this.found.addAll(found);
        this.inside.addAll(inside);
        for (int i = 0; i < ids.length; i++) {
            index.put(ids[i], i);
            cells.computeIfAbsent(key(cell(lats[i]), cell(lons[i])), k -> new ArrayList<>()).add(i);
        }
    }

    private static long cell(double v) {
        return (long) Math.floor(v / STEP);
    }

    private static String key(long i, long j) {
        return i + "," + j;
    }

    /** Distance en mètres (équirectangulaire), comme dans l'appli. */
    static double distM(double lat1, double lon1, double lat2, double lon2) {
        double x = Math.toRadians(lon2 - lon1) * Math.cos(Math.toRadians((lat1 + lat2) / 2));
        double y = Math.toRadians(lat2 - lat1);
        return Math.hypot(x, y) * 6_371_000;
    }

    /** Trésors trouvés depuis (réponse « Je l'ai vu » dans l'appli) : plus jamais signalés. */
    public void addFound(Collection<String> ids) {
        found.addAll(ids);
    }

    /** Trésors frôlés par ce point : entrée dans leur zone (un signal par passage). */
    public List<String> check(double lat, double lon, double accuracy) {
        List<String> out = new ArrayList<>();
        if (accuracy > MAX_ACCURACY_M) return out;
        // Sortie de zone : au-delà de EXIT_M, le prochain retour sera un nouveau passage.
        inside.removeIf(id -> {
            Integer k = index.get(id);
            return k == null || distM(lat, lon, lats[k], lons[k]) > EXIT_M;
        });
        long ci = cell(lat), cj = cell(lon);
        for (long di = -1; di <= 1; di++) {
            for (long dj = -1; dj <= 1; dj++) {
                List<Integer> list = cells.get(key(ci + di, cj + dj));
                if (list == null) continue;
                for (int k : list) {
                    if (found.contains(ids[k]) || inside.contains(ids[k])) continue;
                    if (distM(lat, lon, lats[k], lons[k]) <= GRAZE_M) {
                        inside.add(ids[k]);
                        out.add(ids[k]);
                    }
                }
            }
        }
        return out;
    }
}
