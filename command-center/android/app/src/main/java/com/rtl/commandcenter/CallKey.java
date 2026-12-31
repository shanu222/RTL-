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
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** This phone's own key for talking on the call screen. It sits in Android's key store and can't be read back out. */
class CallKey {
    private static final String NAME = "rtl_call_talk";
    private static final byte[] AAD = "rtl-call/v1".getBytes(StandardCharsets.UTF_8);

    private static KeyStore store() throws Exception { KeyStore k = KeyStore.getInstance("AndroidKeyStore"); k.load(null); return k; }

    static boolean has() { try { return store().containsAlias(NAME); } catch (Exception e) { return false; } }
    static void forget() { try { store().deleteEntry(NAME); } catch (Exception ignored) {} }

    /** Makes a new key and returns it once, for the encrypted vault. */
    static String make() throws Exception {
        byte[] raw = new byte[32]; new SecureRandom().nextBytes(raw);
        store().setEntry(NAME, new KeyStore.SecretKeyEntry(new SecretKeySpec(raw, "AES")), new KeyProtection.Builder(KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        String s = Base64.encodeToString(raw, Base64.NO_WRAP); Arrays.fill(raw, (byte) 0); return s;
    }

    static String seal(String text) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, (SecretKey) store().getKey(NAME, null)); c.updateAAD(AAD);
        byte[] iv = c.getIV(), ct = c.doFinal(text.getBytes(StandardCharsets.UTF_8)), out = Arrays.copyOf(iv, iv.length + ct.length);
        System.arraycopy(ct, 0, out, iv.length, ct.length); return Base64.encodeToString(out, Base64.NO_WRAP);
    }

    static String open(String data) throws Exception {
        byte[] b = Base64.decode(data, Base64.NO_WRAP);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, (SecretKey) store().getKey(NAME, null), new GCMParameterSpec(128, b, 0, 12)); c.updateAAD(AAD);
        return new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8);
    }
}
