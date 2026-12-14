package com.virtualnamp.app;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioManager;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Servicio en primer plano mientras hay algo cargado: mantiene viva la app con la pantalla apagada,
 * muestra la notificación con controles (también en la pantalla de bloqueo) y recibe los botones de
 * auriculares y Bluetooth. El audio lo reproduce el WebView; aquí solo se reenvían las acciones.
 */
public class PlaybackService extends Service {

    static final String ACTION_UPDATE = "com.virtualnamp.app.UPDATE";
    static final String ACTION_PLAY = "com.virtualnamp.app.PLAY";
    static final String ACTION_PAUSE = "com.virtualnamp.app.PAUSE";
    static final String ACTION_NEXT = "com.virtualnamp.app.NEXT";
    static final String ACTION_PREV = "com.virtualnamp.app.PREV";
    static final String ACTION_CLOSE = "com.virtualnamp.app.CLOSE";

    private static final String CHANNEL_ID = "namp_playback";
    private static final int NOTIFICATION_ID = 4201;

    private static PlaybackService instance;

    private MediaSessionCompat session;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private boolean noisyRegistered = false;
    private boolean foreground = false;

    private String title = "";
    private String artist = "";
    private String album = "";
    private boolean playing = false;
    private boolean live = false;
    private long durationMs = 0;
    private long positionMs = 0;

    /** Se desconectaron los audífonos: se pausa, como cualquier reproductor. */
    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                NampMediaPlugin.emitAction("pause", null);
            }
        }
    };

    @Nullable
    static PlaybackService get() {
        return instance;
    }

    static void stopNow(Context ctx) {
        PlaybackService s = instance;
        if (s != null) s.shutdown();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        createChannel();
        session = new MediaSessionCompat(this, "VirtualNamp");
        session.setCallback(
            new MediaSessionCompat.Callback() {
                @Override
                public void onPlay() {
                    NampMediaPlugin.emitAction("play", null);
                }

                @Override
                public void onPause() {
                    NampMediaPlugin.emitAction("pause", null);
                }

                @Override
                public void onSkipToNext() {
                    NampMediaPlugin.emitAction("next", null);
                }

                @Override
                public void onSkipToPrevious() {
                    NampMediaPlugin.emitAction("prev", null);
                }

                @Override
                public void onStop() {
                    NampMediaPlugin.emitAction("stop", null);
                }

                @Override
                public void onSeekTo(long pos) {
                    NampMediaPlugin.emitAction("seek", pos / 1000.0);
                }
            }
        );
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        session.setSessionActivity(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_UPDATE.equals(action)) {
            title = nonNull(intent.getStringExtra("title"));
            artist = nonNull(intent.getStringExtra("artist"));
            album = nonNull(intent.getStringExtra("album"));
            playing = intent.getBooleanExtra("playing", false);
            live = intent.getBooleanExtra("live", false);
            durationMs = intent.getLongExtra("duration", 0);
            positionMs = intent.getLongExtra("position", 0);
        } else if (ACTION_PLAY.equals(action)) {
            NampMediaPlugin.emitAction("play", null);
        } else if (ACTION_PAUSE.equals(action)) {
            NampMediaPlugin.emitAction("pause", null);
        } else if (ACTION_NEXT.equals(action)) {
            NampMediaPlugin.emitAction("next", null);
        } else if (ACTION_PREV.equals(action)) {
            NampMediaPlugin.emitAction("prev", null);
        } else if (ACTION_CLOSE.equals(action)) {
            NampMediaPlugin.emitAction("pause", null);
            shutdown();
            return START_NOT_STICKY;
        }
        goForeground();
        applyState();
        return START_NOT_STICKY;
    }

    /** Actualización directa desde el plugin (mismo proceso). */
    void update(String title, String artist, String album, boolean playing, boolean live, long durationMs, long positionMs) {
        this.title = nonNull(title);
        this.artist = nonNull(artist);
        this.album = nonNull(album);
        this.playing = playing;
        this.live = live;
        this.durationMs = durationMs;
        this.positionMs = positionMs;
        applyState();
        try {
            NotificationManagerCompat.from(this).notify(NOTIFICATION_ID, buildNotification());
        } catch (SecurityException e) {
            // Sin permiso de notificaciones: el servicio sigue funcionando igual.
        }
    }

    private void goForeground() {
        int type = Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        try {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type);
            foreground = true;
        } catch (Exception e) {
            // Android no dejó pasar a primer plano (p. ej. arranque desde segundo plano): se sigue sin él.
        }
    }

    private void applyState() {
        MediaMetadataCompat.Builder meta = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, live && artist.isEmpty() ? getString(R.string.live_radio) : artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album);
        if (!live && durationMs > 0) meta.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs);
        session.setMetadata(meta.build());

        long actions =
            PlaybackStateCompat.ACTION_PLAY |
            PlaybackStateCompat.ACTION_PAUSE |
            PlaybackStateCompat.ACTION_PLAY_PAUSE |
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT |
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS |
            PlaybackStateCompat.ACTION_STOP;
        if (!live) actions |= PlaybackStateCompat.ACTION_SEEK_TO;
        session.setPlaybackState(
            new PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(
                    playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED,
                    live ? PlaybackStateCompat.PLAYBACK_POSITION_UNKNOWN : positionMs,
                    playing ? 1f : 0f
                )
                .build()
        );
        setLocks(playing);
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent content = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_namp)
            .setContentTitle(title.isEmpty() ? getString(R.string.app_name) : title)
            .setContentText(live ? (artist.isEmpty() ? getString(R.string.live_radio) : artist) : artist)
            .setSubText(album)
            .setContentIntent(content)
            .setDeleteIntent(actionIntent(ACTION_CLOSE, 5))
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setSilent(true)
            .setOngoing(playing)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .addAction(R.drawable.ic_media_prev, getString(R.string.action_prev), actionIntent(ACTION_PREV, 1))
            .addAction(
                playing ? R.drawable.ic_media_pause : R.drawable.ic_media_play,
                getString(playing ? R.string.action_pause : R.string.action_play),
                actionIntent(playing ? ACTION_PAUSE : ACTION_PLAY, 2)
            )
            .addAction(R.drawable.ic_media_next, getString(R.string.action_next), actionIntent(ACTION_NEXT, 3))
            .addAction(R.drawable.ic_media_close, getString(R.string.action_close), actionIntent(ACTION_CLOSE, 4))
            .setStyle(
                new androidx.media.app.NotificationCompat.MediaStyle()
                    .setMediaSession(session.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
            );
        return b.build();
    }

    private PendingIntent actionIntent(String action, int requestCode) {
        Intent i = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, getString(R.string.channel_name), NotificationManager.IMPORTANCE_LOW);
            ch.setDescription(getString(R.string.channel_description));
            ch.setShowBadge(false);
            ch.setSound(null, null);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    /** Mantiene CPU y Wi-Fi despiertos solo mientras suena (las radios necesitan red con la pantalla apagada). */
    @SuppressLint({ "WakelockTimeout" })
    @SuppressWarnings("deprecation")
    private void setLocks(boolean on) {
        try {
            if (on) {
                if (wakeLock == null) {
                    PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VirtualNamp:playback");
                    wakeLock.setReferenceCounted(false);
                }
                if (!wakeLock.isHeld()) wakeLock.acquire();
                if (wifiLock == null) {
                    WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
                    if (wm != null) {
                        wifiLock = wm.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "VirtualNamp:stream");
                        wifiLock.setReferenceCounted(false);
                    }
                }
                if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
                if (!noisyRegistered) {
                    ContextCompat.registerReceiver(
                        this,
                        noisyReceiver,
                        new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
                        ContextCompat.RECEIVER_NOT_EXPORTED
                    );
                    noisyRegistered = true;
                }
            } else {
                if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
                if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
                if (noisyRegistered) {
                    unregisterReceiver(noisyReceiver);
                    noisyRegistered = false;
                }
            }
        } catch (Exception e) {
            // Los bloqueos son una ayuda, no algo crítico.
        }
    }

    private void shutdown() {
        setLocks(false);
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        } catch (Exception e) {
            // ya no estaba en primer plano
        }
        foreground = false;
        stopSelf();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Se cerró la app desde "recientes": el WebView ya no existe, se quita todo.
        shutdown();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        setLocks(false);
        if (session != null) {
            session.setActive(false);
            session.release();
        }
        if (instance == this) instance = null;
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static String nonNull(String s) {
        return s == null ? "" : s;
    }
}
