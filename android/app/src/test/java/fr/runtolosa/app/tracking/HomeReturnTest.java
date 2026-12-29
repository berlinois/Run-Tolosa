package fr.runtolosa.app.tracking;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class HomeReturnTest {

    private static final double LAT = 43.6;
    private static final double LON = 1.44;
    /** ~111 m de latitude. */
    private static final double DLAT_100M = 100 / 111_195.0;
    private static final long MIN = 60_000L;

    @Test
    public void proposeLArretEnRevenantAuDepartApresSEtreEloigne() {
        HomeReturn h = new HomeReturn();
        assertEquals(HomeReturn.Event.NONE, h.check(LAT, LON, 5, 0));
        assertEquals(HomeReturn.Event.LEFT_AGAIN, h.check(LAT + 4 * DLAT_100M, LON, 5, 5 * MIN));
        assertEquals(HomeReturn.Event.BACK_HOME, h.check(LAT + 0.2 * DLAT_100M, LON, 5, 40 * MIN));
        // Une seule fois : rester au départ ne la repropose pas.
        assertEquals(HomeReturn.Event.NONE, h.check(LAT, LON, 5, 41 * MIN));
    }

    @Test
    public void rienSansSEtreEloigneDe300m() {
        HomeReturn h = new HomeReturn();
        h.check(LAT, LON, 5, 0);
        assertEquals(HomeReturn.Event.NONE, h.check(LAT + 2.5 * DLAT_100M, LON, 5, 20 * MIN));
        assertEquals(HomeReturn.Event.NONE, h.check(LAT, LON, 5, 30 * MIN));
    }

    @Test
    public void rienAvant10Minutes() {
        HomeReturn h = new HomeReturn();
        h.check(LAT, LON, 5, 0);
        h.check(LAT + 4 * DLAT_100M, LON, 5, 3 * MIN);
        assertEquals(HomeReturn.Event.NONE, h.check(LAT, LON, 5, 8 * MIN));
        // Toujours armé : à 12 min, au départ, la proposition part.
        assertEquals(HomeReturn.Event.BACK_HOME, h.check(LAT, LON, 5, 12 * MIN));
    }

    @Test
    public void ignoreLesPointsImprecis() {
        HomeReturn h = new HomeReturn();
        h.check(LAT, LON, 60, 0); // pas un départ
        h.check(LAT + 10 * DLAT_100M, LON, 5, 0); // le vrai départ
        assertEquals(LAT + 10 * DLAT_100M, h.homeLat(), 1e-9);
        h.check(LAT, LON, 5, 5 * MIN);
        assertEquals(HomeReturn.Event.NONE, h.check(LAT + 10 * DLAT_100M, LON, 40, 20 * MIN));
    }

    @Test
    public void reproposeApresEtreRepartiA300m() {
        HomeReturn h = new HomeReturn();
        h.check(LAT, LON, 5, 0);
        h.check(LAT + 4 * DLAT_100M, LON, 5, 5 * MIN);
        assertEquals(HomeReturn.Event.BACK_HOME, h.check(LAT, LON, 5, 20 * MIN));
        assertEquals(HomeReturn.Event.LEFT_AGAIN, h.check(LAT - 4 * DLAT_100M, LON, 5, 30 * MIN));
        assertEquals(HomeReturn.Event.BACK_HOME, h.check(LAT, LON, 5, 45 * MIN));
    }

    @Test
    public void repriseApresRedemarrageDuService() {
        HomeReturn h = new HomeReturn(LAT, LON, true);
        assertEquals(HomeReturn.Event.BACK_HOME, h.check(LAT, LON, 5, 30 * MIN));
    }
}
