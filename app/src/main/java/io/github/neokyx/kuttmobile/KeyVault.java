package io.github.neokyx.kuttmobile;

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

/** Garde la clé API chiffrée par une clé AES qui ne quitte pas le Keystore du téléphone. */
final class KeyVault implements KuttApi.Store {

    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "kutt-session";
    private static final String CIPHER = "AES/GCM/NoPadding";

    private final SharedPreferences prefs;

    KeyVault(Context context) {
        prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE);
    }

    @Override
    public synchronized String baseUrl() {
        return prefs.getString("base", null);
    }

    @Override
    public synchronized String email() {
        return prefs.getString("email", null);
    }

    @Override
    public synchronized String apiKey() {
        String iv = prefs.getString("iv", null);
        String sealed = prefs.getString("key", null);
        if (iv == null || sealed == null) return null;
        try {
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.DECRYPT_MODE, secret(),
                    new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(sealed, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (Exception e) {
            // Keystore réinitialisé (restauration, changement de verrouillage…) : il faudra se reconnecter.
            prefs.edit().remove("iv").remove("key").apply();
            return null;
        }
    }

    @Override
    public synchronized void save(String baseUrl, String apiKey, String email) throws KuttApi.Failure {
        try {
            Cipher cipher = Cipher.getInstance(CIPHER);
            cipher.init(Cipher.ENCRYPT_MODE, secret());
            byte[] sealed = cipher.doFinal(apiKey.getBytes(StandardCharsets.UTF_8));
            prefs.edit()
                    .putString("base", baseUrl)
                    .putString("email", email)
                    .putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                    .putString("key", Base64.encodeToString(sealed, Base64.NO_WRAP))
                    .apply();
        } catch (Exception e) {
            throw new KuttApi.Failure("vault", String.valueOf(e.getMessage()));
        }
    }

    /** Oublie la clé et l'e-mail, mais garde l'adresse du serveur pour préremplir la reconnexion. */
    @Override
    public synchronized void clear() {
        prefs.edit().remove("iv").remove("key").remove("email").apply();
    }

    private static SecretKey secret() throws GeneralSecurityException, java.io.IOException {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        KeyStore.Entry entry = store.getEntry(ALIAS, null);
        if (entry instanceof KeyStore.SecretKeyEntry) return ((KeyStore.SecretKeyEntry) entry).getSecretKey();

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }
}
