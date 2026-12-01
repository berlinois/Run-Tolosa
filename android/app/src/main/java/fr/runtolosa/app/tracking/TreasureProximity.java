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
 * trésor à moins de 50 m, pas déjà trouvé, pas déjà signalé pendant cette marche.
 * Sans dépendance Android, pour être testable avec un simple JDK.
 */
public final class TreasureProximity {

    public static final double GRAZE_M = 50;
    public static final double MAX_ACCURACY_M = 25;
    /** Cases d'environ 550 m × 400 m : seuls les trésors des cases voisines d'un point sont testés. */
    private static final double STEP = 0.005;

    private final Map<String, List<Integer>> cells = new HashMap<>();
    private final String[] ids;
    private final double[] lats;
    private final double[] lons;
    private final Set<String> ignored = new HashSet<>();

    /**
     * @param ids     identifiants des trésors
     * @param lats    latitudes
     * @param lons    longitudes
     * @param ignored trésors déjà trouvés, ou déjà signalés pendant cette marche
     */
    public TreasureProximity(String[] ids, double[] lats, double[] lons, Collection<String> ignored) {
        this.ids = ids;
        this.lats = lats;
        this.lons = lons;
        this.ignored.addAll(ignored);
        for (int i = 0; i < ids.length; i++) {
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

    /** Nouveaux trésors frôlés par ce point (chacun n'est signalé qu'une fois). */
    public List<String> check(double lat, double lon, double accuracy) {
        List<String> out = new ArrayList<>();
        if (accuracy > MAX_ACCURACY_M) return out;
        long ci = cell(lat), cj = cell(lon);
        for (long di = -1; di <= 1; di++) {
            for (long dj = -1; dj <= 1; dj++) {
                List<Integer> list = cells.get(key(ci + di, cj + dj));
                if (list == null) continue;
                for (int k : list) {
                    if (ignored.contains(ids[k])) continue;
                    if (distM(lat, lon, lats[k], lons[k]) <= GRAZE_M) {
                        ignored.add(ids[k]);
                        out.add(ids[k]);
                    }
                }
            }
        }
        return out;
    }
}
