package fr.runtolosa.app.tracking;

/**
 * Retour au point de départ (validé le 29/12/2026) : côté service GPS, pour proposer l'arrêt de la
 * marche par une notification, même écran éteint ou appli fermée.
 *  - le départ est le premier point assez précis (≤ 25 m) ;
 *  - il faut d'abord s'en être éloigné d'au moins AWAY_M (300 m) : on est alors « armé » ;
 *  - armé, revenir à moins de HOME_M (30 m), après au moins MIN_DURATION_MS (10 min) de marche,
 *    déclenche la proposition, une seule fois : pour qu'elle revienne, il faut repartir à 300 m.
 * Sans dépendance Android, pour être testable avec un simple JDK.
 */
public final class HomeReturn {

    public static final double HOME_M = 30;
    public static final double AWAY_M = 300;
    public static final long MIN_DURATION_MS = 10 * 60_000L;
    public static final double MAX_ACCURACY_M = 25;

    public enum Event { NONE, BACK_HOME, LEFT_AGAIN }

    private double homeLat = Double.NaN;
    private double homeLon = Double.NaN;
    private boolean armed;

    /** Reprise après un redémarrage du service : départ et état déjà connus (NaN = pas encore de départ). */
    public HomeReturn(double homeLat, double homeLon, boolean armed) {
        this.homeLat = homeLat;
        this.homeLon = homeLon;
        this.armed = armed;
    }

    public HomeReturn() {
        this(Double.NaN, Double.NaN, false);
    }

    public boolean hasHome() {
        return !Double.isNaN(homeLat);
    }

    public double homeLat() {
        return homeLat;
    }

    public double homeLon() {
        return homeLon;
    }

    public boolean armed() {
        return armed;
    }

    /**
     * Un point GPS de la marche.
     * @param elapsedMs temps écoulé depuis le début de la marche
     * @return BACK_HOME : proposer l'arrêt ; LEFT_AGAIN : on vient de repartir (une proposition
     *         restée sans réponse n'a plus lieu d'être) ; NONE sinon
     */
    public Event check(double lat, double lon, double accuracy, long elapsedMs) {
        if (accuracy > MAX_ACCURACY_M) return Event.NONE;
        if (!hasHome()) {
            homeLat = lat;
            homeLon = lon;
            return Event.NONE;
        }
        double d = TreasureProximity.distM(lat, lon, homeLat, homeLon);
        if (!armed && d >= AWAY_M) {
            armed = true;
            return Event.LEFT_AGAIN;
        }
        if (armed && d <= HOME_M && elapsedMs >= MIN_DURATION_MS) {
            armed = false;
            return Event.BACK_HOME;
        }
        return Event.NONE;
    }
}
