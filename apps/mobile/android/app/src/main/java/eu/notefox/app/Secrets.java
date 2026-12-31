package eu.notefox.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Login id and token of the account: encrypted with a key which never leaves the Android Keystore, and outside the backups. */
final class Secrets {

    static final String FILE = "account";
    private static final String KEY = "notefox-account";
    private static final String CIPHER = "AES/GCM/NoPadding";
    private static final int IV = 12;

    private final SharedPreferences preferences;

    Secrets(Context context) {
        preferences = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    private static SecretKey getKey() throws GeneralSecurityException, java.io.IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.getKey(KEY, null) instanceof SecretKey key) return key;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(
            new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return generator.generateKey();
    }

    String get(String name) {
        String saved = preferences.getString(name, null);
        if (saved == null) return null;
        try {
            byte[] data = Base64.decode(saved, Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, getKey(), new GCMParameterSpec(128, data, 0, IV));
            return new String(cipher.doFinal(data, IV, data.length - IV), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | java.io.IOException | IllegalArgumentException error) {
            // The key of the device was lost: the user signs in again, the notes are not touched
            remove(name);
            return null;
        }
    }

    void set(String name, String value) throws GeneralSecurityException, java.io.IOException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, getKey());
        byte[] text = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
        byte[] data = new byte[IV + text.length];
        System.arraycopy(cipher.getIV(), 0, data, 0, IV);
        System.arraycopy(text, 0, data, IV, text.length);
        if (!preferences.edit().putString(name, Base64.encodeToString(data, Base64.NO_WRAP)).commit()) throw new java.io.IOException("Not written");
    }

    void remove(String name) {
        preferences.edit().remove(name).commit();
    }
}
