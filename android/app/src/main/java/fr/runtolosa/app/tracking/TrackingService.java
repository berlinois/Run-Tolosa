package fr.runtolosa.app.tracking;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.IBinder;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.util.Log;

import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedWriter;
import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.io.FileOutputStream;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

import fr.runtolosa.app.MainActivity;

/**
 * Foreground service d'enregistrement d'une marche.
 * Il tourne écran éteint, indépendamment de la WebView, et écrit chaque point
 * GPS dans walks/<id>.jsonl dès sa réception (flush à chaque point).
 */
public class TrackingService extends Service {

    private static final String TAG = "RunTolosaTracking";
    public static final String ACTION_START = "fr.runtolosa.app.tracking.START";
    public static final String ACTION_STOP = "fr.runtolosa.app.tracking.STOP";
    /** Boutons de la notification « Retour au point de départ ». */
    public static final String ACTION_HOME_STOP = "fr.runtolosa.app.tracking.HOME_STOP";
    public static final String ACTION_HOME_DISMISS = "fr.runtolosa.app.tracking.HOME_DISMISS";

    private static final String CHANNEL_ID = "tracking";
    private static final int NOTIFICATION_ID = 42;
    /** Notification à part (elle vibre et passe par-dessus tout) : retour au point de départ. */
    private static final String HOME_CHANNEL_ID = "home-return";
    private static final int HOME_NOTIFICATION_ID = 43;
    private static final String PREFS = "tracking";
    private static final String PREF_CURRENT_WALK = "currentWalkId";
    /** Trésors déjà signalés (vibration) pendant la marche en cours : pas deux fois, même après un redémarrage du service. */
    private static final String PREF_ALERTED = "treasuresAlerted";

    /** Points moins précis que ça : écrits (donnée brute) mais exclus du calcul de distance. */
    private static final float MAX_ACCURACY_FOR_DISTANCE_M = 25f;
    private static final long INTERVAL_MS = 2000;
    private static final int META_SAVE_EVERY_N_POINTS = 30;

    /** Écouteur branché par TrackingPlugin quand l'appli est ouverte (peut être null). */
    public interface Listener {
        void onPoint(JSONObject point, JSONObject meta);
        void onStateChanged();
    }

    public static volatile Listener listener;
    private static volatile TrackingService running;

    private WalkStore store;
    private FusedLocationProviderClient locationClient;
    private LocationCallback callback;
    private BufferedWriter writer;
    private JSONObject meta;
    private Location lastAccepted;
    /** Trésors frôlés : détection ici, pour vibrer même écran éteint ou appli fermée. */
    private TreasureProximity treasures;
    /** Retour au point de départ : propose d'arrêter la marche (HomeReturn). */
    private HomeReturn home;

    // ---- Capteurs : podomètre matériel et baromètre (données brutes pour de futures features).
    private SensorManager sensors;
    private SensorEventListener sensorListener;
    /** Pas déjà comptés avant ce démarrage du service (reprise après redémarrage). */
    private long stepsBefore;
    /** Valeur brute du podomètre au démarrage (il compte depuis l'allumage du téléphone). */
    private float stepBaseline = -1;
    private long steps;
    /**
     * Dernière pression mesurée (hPa), altitude barométrique lissée, cumuls de dénivelé.
     * Ces cumuls (ascentM / descentM de la marche) sont faussés par le bruit du capteur et ne
     * sont plus affichés : l'appli recalcule le dénivelé depuis la pression brute des points
     * (src/app/tracking/elevation.ts).
     */
    private float pressure = Float.NaN;
    private double smoothAlt = Double.NaN;
    private double altRef = Double.NaN;
    private double ascent, descent;
    /** Seuil anti-bruit du dénivelé : on ne compte un changement qu'au-delà de 1,5 m. */
    private static final double ALT_STEP_M = 1.5;

    public static boolean isRecording() {
        TrackingService s = running;
        return s != null && s.meta != null;
    }

    /** Copie des métadonnées de la marche en cours, ou null. */
    public static JSONObject currentMeta() {
        TrackingService s = running;
        if (s == null || s.meta == null) return null;
        synchronized (s) {
            try {
                return new JSONObject(s.meta.toString());
            } catch (Exception e) {
                return null;
            }
        }
    }

    public static String currentWalkIdFromPrefs(Context context) {
        return context.getSharedPreferences(PREFS, MODE_PRIVATE).getString(PREF_CURRENT_WALK, null);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        store = new WalkStore(this);
        locationClient = LocationServices.getFusedLocationProviderClient(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;

        if (ACTION_STOP.equals(action)) {
            finalizeIfNotRunning();
            stopWalk();
            return START_NOT_STICKY;
        }
        if (ACTION_HOME_STOP.equals(action)) {
            // « Oui, arrêter » : la marche s'arrête sans ouvrir l'appli ; le récap attendra l'ouverture.
            JSONObject m = currentMeta();
            finalizeIfNotRunning();
            stopWalk();
            postStoppedNotice(m);
            return START_NOT_STICKY;
        }
        if (ACTION_HOME_DISMISS.equals(action)) {
            cancelHomeNotification();
            if (meta != null) return START_STICKY;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (meta != null) {
            return START_STICKY; // déjà en cours
        }

        // ACTION_START, ou redémarrage par le système (intent null) : on reprend la marche en cours.
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String walkId = prefs.getString(PREF_CURRENT_WALK, null);
        if (walkId == null && !ACTION_START.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }

        try {
            startForegroundCompat();
        } catch (Exception e) {
            // Android 12+ peut refuser un démarrage depuis l'arrière-plan.
            Log.e(TAG, "Démarrage du foreground service refusé", e);
            if (walkId != null) finalizeOrphan(walkId);
            stopSelf();
            return START_NOT_STICKY;
        }

        try {
            synchronized (this) {
                JSONObject existing = walkId != null ? store.readMeta(walkId) : null;
                if (existing != null && WalkStore.STATUS_RECORDING.equals(existing.optString("status"))) {
                    meta = existing; // reprise après redémarrage du service
                    stepsBefore = existing.optLong("steps", 0);
                    ascent = existing.optDouble("ascentM", 0);
                    descent = existing.optDouble("descentM", 0);
                } else {
                    long now = System.currentTimeMillis();
                    walkId = WalkStore.newWalkId(now);
                    meta = WalkStore.newMeta(walkId, now);
                    store.writeMeta(meta);
                    prefs.edit().putString(PREF_CURRENT_WALK, walkId).apply();
                }
                writer = new BufferedWriter(new OutputStreamWriter(
                        new FileOutputStream(store.trackFile(walkId), true), StandardCharsets.UTF_8));
            }
            treasures = loadTreasures(meta.optString("id"));
            home = new HomeReturn(meta.optDouble("homeLat", Double.NaN), meta.optDouble("homeLon", Double.NaN),
                    meta.optBoolean("homeArmed", false));
            requestLocationUpdates();
            startSensors();
        } catch (Exception e) {
            Log.e(TAG, "Impossible de démarrer la marche", e);
            stopWalk();
            return START_NOT_STICKY;
        }

        running = this;
        updateNotification();
        notifyState();
        return START_STICKY;
    }

    private void requestLocationUpdates() {
        if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            throw new SecurityException("Permission de localisation manquante");
        }
        LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, INTERVAL_MS)
                .setMinUpdateIntervalMillis(INTERVAL_MS / 2)
                .setWaitForAccurateLocation(false)
                .build();
        callback = new LocationCallback() {
            @Override
            public void onLocationResult(LocationResult result) {
                for (Location location : result.getLocations()) onLocation(location);
            }
        };
        locationClient.requestLocationUpdates(request, callback, Looper.getMainLooper());
    }

    /** Podomètre et baromètre, s'ils existent (et si la permission « activité physique » est accordée). */
    private void startSensors() {
        sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        if (sensors == null) return;
        Sensor stepSensor = sensors.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        Sensor baro = sensors.getDefaultSensor(Sensor.TYPE_PRESSURE);
        boolean stepsAllowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || ContextCompat.checkSelfPermission(this, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
        synchronized (this) {
            try {
                JSONObject available = new JSONObject();
                available.put("steps", stepSensor != null && stepsAllowed);
                available.put("pressure", baro != null);
                if (meta != null) meta.put("sensors", available);
            } catch (Exception ignored) {
            }
        }
        sensorListener = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent e) {
                synchronized (TrackingService.this) {
                    if (e.sensor.getType() == Sensor.TYPE_STEP_COUNTER) {
                        float raw = e.values[0];
                        if (stepBaseline < 0 || raw < stepBaseline) stepBaseline = raw; // 1re mesure, ou téléphone redémarré
                        steps = (long) (raw - stepBaseline);
                    } else if (e.sensor.getType() == Sensor.TYPE_PRESSURE) {
                        pressure = e.values[0];
                        double alt = SensorManager.getAltitude(SensorManager.PRESSURE_STANDARD_ATMOSPHERE, pressure);
                        smoothAlt = Double.isNaN(smoothAlt) ? alt : smoothAlt * 0.9 + alt * 0.1;
                        if (Double.isNaN(altRef)) altRef = smoothAlt;
                        double diff = smoothAlt - altRef;
                        if (diff >= ALT_STEP_M) { ascent += diff; altRef = smoothAlt; }
                        else if (diff <= -ALT_STEP_M) { descent -= diff; altRef = smoothAlt; }
                    }
                }
            }

            @Override
            public void onAccuracyChanged(Sensor sensor, int accuracy) {
            }
        };
        if (stepSensor != null && stepsAllowed) {
            sensors.registerListener(sensorListener, stepSensor, SensorManager.SENSOR_DELAY_NORMAL);
        }
        if (baro != null) {
            // Une mesure par seconde suffit (on lisse ensuite) : économe en batterie.
            sensors.registerListener(sensorListener, baro, 1_000_000);
        }
    }

    private void stopSensors() {
        if (sensors != null && sensorListener != null) sensors.unregisterListener(sensorListener);
        sensorListener = null;
    }

    private void onLocation(Location location) {
        JSONObject point = new JSONObject();
        JSONObject metaCopy;
        synchronized (this) {
            if (meta == null || writer == null) return;
            try {
                point.put("t", location.getTime());
                point.put("lat", round(location.getLatitude(), 7));
                point.put("lon", round(location.getLongitude(), 7));
                point.put("acc", round(location.getAccuracy(), 1));
                if (location.hasAltitude()) point.put("alt", round(location.getAltitude(), 1));
                if (location.hasSpeed()) point.put("spd", round(location.getSpeed(), 2));
                if (stepBaseline >= 0) point.put("steps", stepsBefore + steps);
                if (!Float.isNaN(pressure)) point.put("hPa", round(pressure, 2));

                writer.write(point.toString());
                writer.newLine();
                writer.flush(); // chaque point est sur disque immédiatement

                int count = meta.getInt("pointCount") + 1;
                meta.put("pointCount", count);
                if (stepBaseline >= 0) meta.put("steps", stepsBefore + steps);
                if (!Double.isNaN(smoothAlt)) {
                    meta.put("ascentM", round(ascent, 1));
                    meta.put("descentM", round(descent, 1));
                }
                if (location.getAccuracy() <= MAX_ACCURACY_FOR_DISTANCE_M) {
                    if (lastAccepted != null) {
                        meta.put("distanceM", round(meta.getDouble("distanceM") + lastAccepted.distanceTo(location), 1));
                    }
                    lastAccepted = location;
                }
                if (count % META_SAVE_EVERY_N_POINTS == 0) store.writeMeta(meta);
                metaCopy = new JSONObject(meta.toString());
            } catch (Exception e) {
                Log.e(TAG, "Écriture du point impossible", e);
                return;
            }
        }
        updateNotification();
        checkTreasures(location);
        checkHome(location);
        Listener l = listener;
        if (l != null) l.onPoint(point, metaCopy);
    }

    /**
     * Liste des trésors (embarquée dans l'appli), ceux déjà trouvés (treasures-state.json, écrit par
     * l'appli) et ceux déjà signalés pendant cette marche (pas de vibration avant d'en être sorti).
     * Null si la liste est illisible.
     */
    private TreasureProximity loadTreasures(String walkId) {
        try {
            JSONArray items;
            try (InputStream in = getAssets().open("public/tresors/tresors.json")) {
                items = new JSONObject(readAll(in)).getJSONArray("items");
            }
            String[] ids = new String[items.length()];
            double[] lats = new double[items.length()], lons = new double[items.length()];
            for (int i = 0; i < items.length(); i++) {
                JSONObject t = items.getJSONObject(i);
                ids[i] = t.getString("id");
                lats[i] = t.getDouble("lat");
                lons[i] = t.getDouble("lng");
            }
            Set<String> found = new HashSet<>();
            Set<String> inside = new HashSet<>();
            JSONObject byId = readTreasureState();
            if (byId != null) {
                for (java.util.Iterator<String> it = byId.keys(); it.hasNext(); ) {
                    String id = it.next();
                    JSONObject s = byId.getJSONObject(id);
                    JSONObject graze = s.optJSONObject("graze");
                    if (s.has("found")) found.add(id);
                    else if (graze != null && walkId.equals(graze.optString("walkId"))) inside.add(id);
                }
            }
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            String alerted = prefs.getString(PREF_ALERTED, "");
            if (alerted.startsWith(walkId + "|")) {
                for (String id : alerted.substring(walkId.length() + 1).split(",")) if (!id.isEmpty()) inside.add(id);
            }
            return new TreasureProximity(ids, lats, lons, found, inside);
        } catch (Exception e) {
            Log.w(TAG, "Trésors indisponibles pour la vibration", e);
            return null;
        }
    }

    /** Nouveau trésor frôlé : deux vibrations courtes (l'appli posera « vu / pas vu »). */
    private void checkTreasures(Location location) {
        TreasureProximity t = treasures;
        if (t == null) return;
        List<String> hits = t.check(location.getLatitude(), location.getLongitude(), location.getAccuracy());
        if (hits.isEmpty()) return;
        // Un trésor a pu être trouvé depuis le début de la marche (« Je l'ai vu ») : on relit l'état.
        JSONObject byId = readTreasureState();
        if (byId != null) {
            List<String> nowFound = new ArrayList<>();
            for (String id : hits) {
                JSONObject s = byId.optJSONObject(id);
                if (s != null && s.has("found")) nowFound.add(id);
            }
            t.addFound(nowFound);
            hits.removeAll(nowFound);
            if (hits.isEmpty()) return;
        }
        String walkId = meta != null ? meta.optString("id") : "";
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        String cur = prefs.getString(PREF_ALERTED, "");
        List<String> list = new ArrayList<>();
        if (cur.startsWith(walkId + "|")) for (String id : cur.substring(walkId.length() + 1).split(",")) if (!id.isEmpty()) list.add(id);
        list.addAll(hits);
        prefs.edit().putString(PREF_ALERTED, walkId + "|" + String.join(",", list)).apply();
        vibrate();
    }

    /**
     * Retour au point de départ (HomeReturn) : propose d'arrêter la marche par une notification.
     * Le départ et l'état « armé » sont gardés dans les métadonnées (reprise après redémarrage).
     */
    private void checkHome(Location location) {
        HomeReturn h = home;
        JSONObject m = meta;
        if (h == null || m == null) return;
        boolean hadHome = h.hasHome(), wasArmed = h.armed();
        long elapsed = location.getTime() - m.optLong("startedAt", location.getTime());
        HomeReturn.Event e = h.check(location.getLatitude(), location.getLongitude(), location.getAccuracy(), elapsed);
        if (h.hasHome() != hadHome || h.armed() != wasArmed) {
            synchronized (this) {
                if (meta == null) return;
                try {
                    meta.put("homeLat", round(h.homeLat(), 7));
                    meta.put("homeLon", round(h.homeLon(), 7));
                    meta.put("homeArmed", h.armed());
                    store.writeMeta(meta);
                } catch (Exception ex) {
                    Log.w(TAG, "Départ de la marche non enregistré", ex);
                }
            }
        }
        if (e == HomeReturn.Event.BACK_HOME) postHomePrompt();
        else if (e == HomeReturn.Event.LEFT_AGAIN) cancelHomeNotification(); // proposition restée sans réponse
    }

    private boolean canNotify() {
        return Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(this,
                Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private void createHomeChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    HOME_CHANNEL_ID, "Retour au point de départ", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("Propose d'arrêter la marche quand tu reviens là où tu l'as commencée.");
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 250, 200, 250});
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    private PendingIntent openAppIntent() {
        Intent open = new Intent(this, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** « 5,2 km · 1 h 04 » : distance et durée de la marche. */
    static String walkSummary(JSONObject m) {
        if (m == null) return "";
        double km = m.optDouble("distanceM", 0) / 1000.0;
        long min = Math.max(0, (System.currentTimeMillis() - m.optLong("startedAt", System.currentTimeMillis())) / 60_000L);
        String time = min >= 60 ? String.format(Locale.FRANCE, "%d h %02d", min / 60, min % 60) : min + " min";
        return String.format(Locale.FRANCE, "%.1f km · %s", km, time);
    }

    /** « Retour au point de départ » : vibre, passe par-dessus tout, avec « Oui, arrêter » / « Non, je continue ». */
    private void postHomePrompt() {
        if (!canNotify()) return;
        createHomeChannel();
        PendingIntent yes = PendingIntent.getService(this, 2,
                new Intent(this, TrackingService.class).setAction(ACTION_HOME_STOP),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent no = PendingIntent.getService(this, 3,
                new Intent(this, TrackingService.class).setAction(ACTION_HOME_DISMISS),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String text = "Tu es revenu là où tu as commencé (" + walkSummary(meta) + "). On arrête la marche ?";
        Notification n = new NotificationCompat.Builder(this, HOME_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("🏁 Retour au point de départ")
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setVibrate(new long[]{0, 250, 200, 250})
                .setContentIntent(openAppIntent())
                .addAction(0, "Oui, arrêter", yes)
                .addAction(0, "Non, je continue", no)
                .setAutoCancel(true)
                .build();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(HOME_NOTIFICATION_ID, n);
    }

    /** Après « Oui, arrêter » : confirmation discrète ; un tap ouvre l'appli et son récap pas encore vu. */
    private void postStoppedNotice(JSONObject m) {
        if (!canNotify()) return;
        createHomeChannel();
        Notification n = new NotificationCompat.Builder(this, HOME_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("✓ Marche arrêtée")
                .setContentText(walkSummary(m) + ". Touche pour voir ton récap.")
                .setSilent(true)
                .setContentIntent(openAppIntent())
                .setAutoCancel(true)
                .build();
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(HOME_NOTIFICATION_ID, n);
    }

    private void cancelHomeNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(HOME_NOTIFICATION_ID);
    }

    /** Arrêt demandé alors que le service ne tourne plus (tué puis relancé) : on clôt la marche restée ouverte. */
    private void finalizeIfNotRunning() {
        if (meta != null) return;
        String walkId = currentWalkIdFromPrefs(this);
        if (walkId != null) finalizeOrphan(walkId);
    }

    /** Trésors connus de l'utilisateur (treasures-state.json, écrit par l'appli), ou null. */
    private JSONObject readTreasureState() {
        File state = new File(getFilesDir(), "treasures-state.json");
        if (!state.isFile()) return null;
        try (InputStream in = new java.io.FileInputStream(state)) {
            return new JSONObject(readAll(in)).optJSONObject("byId");
        } catch (Exception e) {
            Log.w(TAG, "État des trésors illisible", e);
            return null;
        }
    }

    private static String readAll(InputStream in) throws java.io.IOException {
        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }

    private void vibrate() {
        try {
            Vibrator v = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                    ? ((VibratorManager) getSystemService(Context.VIBRATOR_MANAGER_SERVICE)).getDefaultVibrator()
                    : (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            long[] pattern = {0, 250, 200, 250};
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
            else v.vibrate(pattern, -1);
        } catch (Exception e) {
            Log.w(TAG, "Vibration impossible", e);
        }
    }

    private void stopWalk() {
        stopSensors();
        if (callback != null) {
            locationClient.removeLocationUpdates(callback);
            callback = null;
        }
        synchronized (this) {
            try {
                if (writer != null) writer.close();
            } catch (Exception ignored) {
            }
            writer = null;
            if (meta != null) {
                try {
                    if (stepBaseline >= 0) meta.put("steps", stepsBefore + steps);
                    if (!Double.isNaN(smoothAlt)) {
                        meta.put("ascentM", round(ascent, 1));
                        meta.put("descentM", round(descent, 1));
                    }
                    meta.put("status", WalkStore.STATUS_FINISHED);
                    meta.put("endedAt", System.currentTimeMillis());
                    store.writeMeta(meta);
                } catch (Exception e) {
                    Log.e(TAG, "Finalisation de la marche impossible", e);
                }
            }
            meta = null;
            lastAccepted = null;
            treasures = null;
            home = null;
        }
        cancelHomeNotification(); // une proposition « Retour au départ » n'a plus lieu d'être
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(PREF_CURRENT_WALK).apply();
        running = null;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
        notifyState();
    }

    /** Marche restée « recording » alors que plus rien ne l'enregistre : on la clôt. */
    void finalizeOrphan(String walkId) {
        finalizeOrphan(this, store, walkId);
    }

    static void finalizeOrphan(Context context, WalkStore store, String walkId) {
        JSONObject orphan = store.readMeta(walkId);
        if (orphan != null && WalkStore.STATUS_RECORDING.equals(orphan.optString("status"))) {
            try {
                orphan.put("status", WalkStore.STATUS_FINISHED);
                orphan.put("endedAt", System.currentTimeMillis());
                orphan.put("interrupted", true);
                store.writeMeta(orphan);
            } catch (Exception e) {
                Log.e(TAG, "Clôture de la marche interrompue impossible", e);
            }
        }
        context.getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(PREF_CURRENT_WALK).apply();
    }

    private void startForegroundCompat() {
        createChannel();
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0;
        ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type);
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Enregistrement des marches", NotificationManager.IMPORTANCE_LOW);
            channel.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Intent stop = new Intent(this, TrackingService.class).setAction(ACTION_STOP);
        PendingIntent stopIntent = PendingIntent.getService(this, 1, stop,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String text = "Démarrage…";
        JSONObject m = meta;
        long startedAt = m != null ? m.optLong("startedAt", 0) : 0;
        if (m != null) {
            text = String.format(Locale.FRANCE, "%.2f km parcourus", m.optDouble("distanceM", 0) / 1000.0);
        }
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentTitle("Run Tolosa enregistre ta marche")
                .setContentText(text);
        // Temps de marche : chronomètre d'Android, qui avance seul à la seconde depuis le départ.
        if (startedAt > 0) b.setWhen(startedAt).setShowWhen(true).setUsesChronometer(true);
        return b
                .setContentIntent(contentIntent)
                .addAction(0, "Arrêter", stopIntent)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
    }

    private void updateNotification() {
        if (meta == null) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this,
                Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIFICATION_ID, buildNotification());
    }

    private void notifyState() {
        Listener l = listener;
        if (l != null) l.onStateChanged();
    }

    private static double round(double value, int decimals) {
        double f = Math.pow(10, decimals);
        return Math.round(value * f) / f;
    }

    @Override
    public void onDestroy() {
        stopSensors();
        if (callback != null) {
            locationClient.removeLocationUpdates(callback);
            callback = null;
        }
        synchronized (this) {
            try {
                if (writer != null) writer.close();
            } catch (Exception ignored) {
            }
            writer = null;
            if (meta != null) {
                try {
                    store.writeMeta(meta); // reste « recording » : reprise possible au redémarrage
                } catch (Exception ignored) {
                }
            }
        }
        if (running == this) running = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
