package fr.cycledeforce.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.NonNull;

/**
 * Recherche du signal GPS avant l'enregistrement (écran Activité ouvert) : la puce GPS chauffe pendant que
 * l'utilisateur se prépare, et l'app affiche la précision et les satellites. Le réseau donne une première
 * position approximative en attendant le GPS.
 */
final class GpsWarmup {

    private static final long MIN_INTERVAL_MS = 1_000;

    private final LocationManager locations;
    private Location gps;
    private Location network;
    private int satellitesUsed = -1;
    private int satellitesVisible = -1;
    private boolean running;

    private final LocationListener gpsListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            gps = location;
        }

        @Override
        public void onProviderDisabled(@NonNull String provider) {}

        @Override
        public void onProviderEnabled(@NonNull String provider) {}

        @Override
        @SuppressWarnings("deprecation")
        public void onStatusChanged(String provider, int status, Bundle extras) {}
    };

    private final LocationListener networkListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            network = location;
        }

        @Override
        public void onProviderDisabled(@NonNull String provider) {}

        @Override
        public void onProviderEnabled(@NonNull String provider) {}

        @Override
        @SuppressWarnings("deprecation")
        public void onStatusChanged(String provider, int status, Bundle extras) {}
    };

    private final GnssStatus.Callback gnssCallback = new GnssStatus.Callback() {
        @Override
        public void onSatelliteStatusChanged(@NonNull GnssStatus status) {
            int used = 0;
            for (int i = 0; i < status.getSatelliteCount(); i++) if (status.usedInFix(i)) used++;
            satellitesUsed = used;
            satellitesVisible = status.getSatelliteCount();
        }
    };

    GpsWarmup(Context context) {
        locations = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
    }

    boolean isGpsEnabled() {
        return locations != null && locations.isProviderEnabled(LocationManager.GPS_PROVIDER);
    }

    /** Démarre l'écoute (appelant : autorisation de localisation précise déjà accordée). */
    @SuppressLint("MissingPermission")
    void start() {
        if (running || locations == null) return;
        Looper main = Looper.getMainLooper();
        locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, MIN_INTERVAL_MS, 0f, gpsListener, main);
        if (locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
            locations.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 2 * MIN_INTERVAL_MS, 0f, networkListener, main);
        }
        locations.registerGnssStatusCallback(gnssCallback, new Handler(main));
        running = true;
    }

    void stop() {
        if (!running || locations == null) return;
        locations.removeUpdates(gpsListener);
        locations.removeUpdates(networkListener);
        locations.unregisterGnssStatusCallback(gnssCallback);
        running = false;
    }

    /** Dernière position GPS si elle existe, sinon la position réseau, avec son âge réel. */
    Location best() {
        return gps != null ? gps : network;
    }

    long ageMs(Location location) {
        return (SystemClock.elapsedRealtimeNanos() - location.getElapsedRealtimeNanos()) / 1_000_000;
    }

    int satellitesUsed() {
        return satellitesUsed;
    }

    int satellitesVisible() {
        return satellitesVisible;
    }
}
