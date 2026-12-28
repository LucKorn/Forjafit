import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS } from './colors';
import {
  useGoogleDriveAuth,
  saveGoogleSession,
  clearGoogleSession,
  fetchGoogleUserInfo,
  getGoogleUser,
} from './googleDriveAuth';

export default function GoogleAccountBar({ onAccountChanged }) {
  const [request, response, promptAsync] = useGoogleDriveAuth();
  const [user, setUser] = useState(null);

  useEffect(() => {
    getGoogleUser()
      .then((u) => {
        if (u) setUser(u);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (response?.type === 'success') {
      const token = response.authentication?.accessToken;
      if (!token) return;
      (async () => {
        const info = await fetchGoogleUserInfo(token).catch(() => null);
        await saveGoogleSession(token, info);
        setUser(info || { email: 'Conta Google conectada' });
        onAccountChanged?.(info);
      })();
    }
  }, [response, onAccountChanged]);

  const handleLogout = async () => {
    await clearGoogleSession();
    setUser(null);
    onAccountChanged?.(null);
  };

  return (
    <View style={styles.bar}>
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>Google Drive (privado)</Text>
        <Text style={styles.email} numberOfLines={1}>
          {user?.email || 'Não conectado (salvo só no celular)'}
        </Text>
      </View>

      {user ? (
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Sair</Text>
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          style={[styles.loginBtn, !request && styles.disabled]}
          disabled={!request}
          onPress={() => promptAsync()}
        >
          <Text style={styles.loginText}>Entrar com Google</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  label: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  email: { color: COLORS.text, fontSize: 13, fontWeight: '800', marginTop: 1 },
  loginBtn: {
    backgroundColor: COLORS.orange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  loginText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  logoutBtn: {
    backgroundColor: 'rgba(239,68,68,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  logoutText: { color: '#fca5a5', fontSize: 12, fontWeight: '800' },
  disabled: { opacity: 0.5 },
});
