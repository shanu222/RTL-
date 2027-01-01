package com.rtl.commandcenter;

import android.security.keystore.KeyProperties;
import android.security.keystore.KeyProtection;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

/** Locks recordings the moment a piece is finished, also without internet. Only the encrypted vault has the other copy of the key. */
class RecKey {
    private static final String NAME = "rtl_recordings";

    private static KeyStore store() throws Exception { KeyStore k = KeyStore.getInstance("AndroidKeyStore"); k.load(null); return k; }

    static boolean has() { try { return store().containsAlias(NAME); } catch (Exception e) { return false; } }

    static String make() throws Exception {
        byte[] raw = new byte[32]; new SecureRandom().nextBytes(raw);
        store().setEntry(NAME, new KeyStore.SecretKeyEntry(new SecretKeySpec(raw, "AES")), new KeyProtection.Builder(KeyProperties.PURPOSE_ENCRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        String s = Base64.encodeToString(raw, Base64.NO_WRAP); Arrays.fill(raw, (byte) 0); return s;
    }

    /** [12-byte IV][ciphertext+tag], bound to the piece's own id. */
    static byte[] seal(byte[] data, String id) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, (SecretKey) store().getKey(NAME, null)); c.updateAAD(("rtl-rec/v1:" + id).getBytes(StandardCharsets.UTF_8));
        byte[] iv = c.getIV(), ct = c.doFinal(data), out = Arrays.copyOf(iv, iv.length + ct.length);
        System.arraycopy(ct, 0, out, iv.length, ct.length); return out;
    }
}
