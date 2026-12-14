package com.virtualnamp.app;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Puente entre la app web y Android:
 * - scanAudio: lista las canciones del teléfono (MediaStore) con permiso de lectura de audio.
 * - updateNowPlaying / stopNowPlaying: notificación con controles y servicio en primer plano para
 *   que la música siga sonando con la pantalla apagada.
 * - minimize: el botón "atrás" deja la app en segundo plano (sin cortar la música).
 */
@CapacitorPlugin(
    name = "NampMedia",
    permissions = {
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "storage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class NampMediaPlugin extends Plugin {

    private static NampMediaPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        // La actividad se cerró: sin WebView no hay audio, así que se quita la notificación.
        PlaybackService.stopNow(getContext());
        if (instance == this) instance = null;
    }

    /** Envía a la app web una acción de la notificación o de los auriculares. */
    static void emitAction(String action, Double positionSeconds) {
        NampMediaPlugin p = instance;
        if (p == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        if (positionSeconds != null) data.put("position", positionSeconds);
        p.notifyListeners("mediaAction", data, true);
    }

    private String audioAlias() {
        return Build.VERSION.SDK_INT >= 33 ? "audio" : "storage";
    }

    // ---------------------------------------------------------------------
    // Música del teléfono
    // ---------------------------------------------------------------------

    @PluginMethod
    public void scanAudio(PluginCall call) {
        if (getPermissionState(audioAlias()) != PermissionState.GRANTED) {
            requestPermissionForAlias(audioAlias(), call, "audioPermissionCallback");
            return;
        }
        scanInBackground(call);
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        if (getPermissionState(audioAlias()) == PermissionState.GRANTED) {
            scanInBackground(call);
        } else {
            call.reject("Permiso denegado para leer la música del teléfono", "PERMISSION_DENIED");
        }
    }

    private void scanInBackground(PluginCall call) {
        final boolean musicFolderOnly = Boolean.TRUE.equals(call.getBoolean("musicFolderOnly", false));
        new Thread(() -> {
            try {
                JSObject ret = new JSObject();
                ret.put("tracks", queryAudio(getContext(), musicFolderOnly));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("No se pudo leer la música: " + e.getMessage(), e);
            }
        }, "namp-scan").start();
    }

    private static JSArray queryAudio(Context ctx, boolean musicFolderOnly) {
        final boolean q = Build.VERSION.SDK_INT >= 29;
        Uri collection = q
            ? MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL)
            : MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

        List<String> projection = new ArrayList<>(
            Arrays.asList(
                MediaStore.Audio.Media._ID,
                MediaStore.Audio.Media.TITLE,
                MediaStore.Audio.Media.ARTIST,
                MediaStore.Audio.Media.ALBUM,
                MediaStore.Audio.Media.DURATION,
                MediaStore.Audio.Media.SIZE,
                MediaStore.Audio.Media.DISPLAY_NAME,
                MediaStore.Audio.Media.DATE_MODIFIED
            )
        );
        String folderColumn = q ? MediaStore.Audio.Media.RELATIVE_PATH : MediaStore.Audio.Media.DATA;
        projection.add(folderColumn);
        if (Build.VERSION.SDK_INT >= 30) projection.add(MediaStore.Audio.Media.BITRATE);

        String selection = MediaStore.Audio.Media.IS_MUSIC + " != 0";
        String[] args = null;
        if (musicFolderOnly) {
            selection += " AND " + folderColumn + " LIKE ?";
            args = new String[] { q ? "Music/%" : "%/Music/%" };
        }

        JSArray out = new JSArray();
        try (
            Cursor c = ctx
                .getContentResolver()
                .query(collection, projection.toArray(new String[0]), selection, args, MediaStore.Audio.Media.TITLE + " ASC")
        ) {
            if (c == null) return out;
            int iId = c.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
            int iTitle = c.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
            int iArtist = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
            int iAlbum = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
            int iDuration = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
            int iSize = c.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE);
            int iName = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
            int iModified = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DATE_MODIFIED);
            int iFolder = c.getColumnIndexOrThrow(folderColumn);
            int iBitrate = Build.VERSION.SDK_INT >= 30 ? c.getColumnIndex(MediaStore.Audio.Media.BITRATE) : -1;

            while (c.moveToNext()) {
                long id = c.getLong(iId);
                String name = nonNull(c.getString(iName));
                String folder = nonNull(c.getString(iFolder));
                if (!q) folder = relativeFolder(folder, name);

                JSObject t = new JSObject();
                t.put("id", String.valueOf(id));
                t.put("uri", ContentUris.withAppendedId(collection, id).toString());
                t.put("name", name);
                t.put("title", nonNull(c.getString(iTitle)));
                t.put("artist", nonNull(c.getString(iArtist)));
                t.put("album", nonNull(c.getString(iAlbum)));
                t.put("duration", c.getLong(iDuration));
                t.put("size", c.getLong(iSize));
                t.put("folder", folder);
                t.put("modified", c.getLong(iModified));
                if (iBitrate >= 0 && !c.isNull(iBitrate)) t.put("bitrate", c.getLong(iBitrate));
                out.put(t);
            }
        }
        return out;
    }

    /** "/storage/emulated/0/Music/Salsa/x.mp3" → "Music/Salsa/". */
    private static String relativeFolder(String data, String name) {
        String dir = data.endsWith(name) ? data.substring(0, data.length() - name.length()) : data;
        int k = dir.indexOf("/0/");
        if (k >= 0) dir = dir.substring(k + 3);
        else if (dir.startsWith("/")) dir = dir.substring(1);
        return dir;
    }

    private static String nonNull(String s) {
        return s == null ? "" : s;
    }

    // ---------------------------------------------------------------------
    // Notificación y reproducción en segundo plano
    // ---------------------------------------------------------------------

    @PluginMethod
    public void updateNowPlaying(PluginCall call) {
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        boolean live = Boolean.TRUE.equals(call.getBoolean("live", false));
        Double duration = call.getDouble("duration", 0.0);
        Double position = call.getDouble("position", 0.0);
        long durationMs = duration == null ? 0 : (long) (duration * 1000);
        long positionMs = position == null ? 0 : (long) (position * 1000);

        PlaybackService running = PlaybackService.get();
        try {
            if (running != null) {
                running.update(title, artist, album, playing, live, durationMs, positionMs);
            } else if (playing) {
                // Solo se arranca al empezar a sonar (la app está en pantalla en ese momento).
                Intent i = new Intent(getContext(), PlaybackService.class);
                i.setAction(PlaybackService.ACTION_UPDATE);
                i.putExtra("title", title);
                i.putExtra("artist", artist);
                i.putExtra("album", album);
                i.putExtra("playing", true);
                i.putExtra("live", live);
                i.putExtra("duration", durationMs);
                i.putExtra("position", positionMs);
                ContextCompat.startForegroundService(getContext(), i);
            }
        } catch (Exception e) {
            // Nunca romper la reproducción por la notificación.
        }
        call.resolve();
    }

    @PluginMethod
    public void stopNowPlaying(PluginCall call) {
        PlaybackService.stopNow(getContext());
        call.resolve();
    }

    @PluginMethod
    public void minimize(PluginCall call) {
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
        call.resolve();
    }
}
