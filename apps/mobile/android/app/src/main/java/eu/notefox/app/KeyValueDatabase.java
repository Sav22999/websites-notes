package eu.notefox.app;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.database.sqlite.SQLiteStatement;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Notes, screenshots and settings of this device: one table of texts. Several changes are written together or not at all. */
final class KeyValueDatabase extends SQLiteOpenHelper {

    static final String FILE = "notefox.sqlite";

    /** A row of a cursor cannot be larger than 2 MB: long texts are read in parts */
    private static final int PART = 250_000;

    /** true the first time the app is opened after it was installed */
    final boolean isNew;

    KeyValueDatabase(Context context) {
        super(context, FILE, null, 1);
        isNew = !context.getDatabasePath(FILE).exists();
        setWriteAheadLoggingEnabled(true);
    }

    @Override
    public void onCreate(SQLiteDatabase database) {
        database.execSQL("CREATE TABLE entries (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase database, int from, int to) {}

    Map<String, String> read(List<String> keys) {
        SQLiteDatabase database = getReadableDatabase();
        Map<String, String> values = new HashMap<>();
        // All the keys at the same moment, also while another change is being written
        database.beginTransactionNonExclusive();
        try {
            for (String key : keys) {
                String value = read(database, key);
                if (value != null) values.put(key, value);
            }
            database.setTransactionSuccessful();
        } finally {
            database.endTransaction();
        }
        return values;
    }

    private String read(SQLiteDatabase database, String key) {
        StringBuilder text = new StringBuilder();
        for (int start = 1; ; start += PART) {
            try (Cursor cursor = database.rawQuery("SELECT substr(value, " + start + ", " + PART + "), length(value) FROM entries WHERE key = ?", new String[] { key })) {
                if (!cursor.moveToNext()) return null;
                text.append(cursor.getString(0));
                if (start + PART > cursor.getLong(1)) return text.toString();
            }
        }
    }

    void write(Map<String, String> set, List<String> remove) {
        SQLiteDatabase database = getWritableDatabase();
        database.beginTransaction();
        try (
            SQLiteStatement insert = database.compileStatement("INSERT OR REPLACE INTO entries (key, value) VALUES (?, ?)");
            SQLiteStatement delete = database.compileStatement("DELETE FROM entries WHERE key = ?")
        ) {
            for (Map.Entry<String, String> entry : set.entrySet()) {
                insert.bindString(1, entry.getKey());
                insert.bindString(2, entry.getValue());
                insert.executeInsert();
            }
            for (String key : remove) {
                delete.bindString(1, key);
                delete.executeUpdateDelete();
            }
            database.setTransactionSuccessful();
        } finally {
            database.endTransaction();
        }
    }
}
