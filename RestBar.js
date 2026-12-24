import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, Vibration } from 'react-native';
import { COLORS } from './colors';
import * as FeedbackMod from './feedback';

let AudioMod = null;
try { AudioMod = require('expo-audio'); } catch (e) {}
let ExpoAvMod = null;
try { ExpoAvMod = require('expo-av'); } catch (e) {}

const bytesToBase64 = (bytes) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? chars[((b1 & 15) << 2) | (b2 >> 6)] : '=';
    out += i + 2 < bytes.length ? chars[b2 & 63] : '=';
  }
  return out;
};

const createBeepWavUri = (freq = 1046, durationSec = 0.28, sampleRate = 8000) => {
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buf = new Uint8Array(44 + dataSize);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) buf[off + i] = str.charCodeAt(i);
  };
  const writeU32 = (off, v) => {
    buf[off] = v & 255;
    buf[off + 1] = (v >> 8) & 255;
    buf[off + 2] = (v >> 16) & 255;
    buf[off + 3] = (v >> 24) & 255;
  };
  const writeU16 = (off, v) => {
    buf[off] = v & 255;
    buf[off + 1] = (v >> 8) & 255;
  };

  writeStr(0, 'RIFF');
  writeU32(4, 36 + dataSize);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  writeU32(16, 16);
  writeU16(20, 1);
  writeU16(22, 1);
  writeU32(24, sampleRate);
  writeU32(28, sampleRate * 2);
  writeU16(32, 2);
  writeU16(34, 16);
  writeStr(36, 'data');
  writeU32(40, dataSize);

  for (let i = 0; i < numSamples; i++) {
    const env = Math.min(1, i / 160, (numSamples - i) / 240);
    const sample = Math.sin((2 * Math.PI * freq * i) / sampleRate) * env * 0.85;
    const val = Math.max(-32768, Math.min(32767, Math.floor(sample * 32767)));
    const off = 44 + i * 2;
    buf[off] = val & 255;
    buf[off + 1] = (val >> 8) & 255;
  }

  return `data:audio/wav;base64,${bytesToBase64(buf)}`;
};

const BEEP_URI = createBeepWavUri(1046, 0.32, 8000);

const playBeepSound = async () => {
  try {
    if (ExpoAvMod?.Audio?.Sound) {
      await ExpoAvMod.Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
      const { sound } = await ExpoAvMod.Audio.Sound.createAsync(
        { uri: BEEP_URI },
        { shouldPlay: true, volume: 1.0 }
      );
      setTimeout(() => {
        sound.unloadAsync?.().catch(() => {});
      }, 1500);
      return;
    }
  } catch (e) {}

  try {
    if (typeof AudioMod?.createAudioPlayer === 'function') {
      const player = AudioMod.createAudioPlayer({ uri: BEEP_URI });
      player.play?.();
      setTimeout(() => {
        try { player.remove?.(); } catch (e) {}
      }, 1500);
    }
  } catch (e) {}
};

const formatSec = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(t / 60);
  return `${m}:${String(t % 60).padStart(2, '0')}`;
};

const triggerRestCompleteAlert = () => {
  try {
    Vibration.cancel();
    Vibration.vibrate([0, 350, 180, 350, 180, 500]);
  } catch (e) {}

  try {
    if (typeof FeedbackMod?.triggerSuccessTap === 'function') {
      FeedbackMod.triggerSuccessTap();
    }
    if (typeof FeedbackMod?.playRestDoneSound === 'function') {
      FeedbackMod.playRestDoneSound();
    }
  } catch (e) {}

  playBeepSound();
  setTimeout(() => playBeepSound(), 480);
};

export default function RestBar({
  secondsLeft = 0,
  totalSeconds = 60,
  onSetSeconds,
  onDismiss,
  onTick,
}) {
  const [customSec, setCustomSec] = useState(String(totalSeconds || 60));
  const alertedZeroRef = useRef(false);

  useEffect(() => {
    setCustomSec(String(totalSeconds || 60));
    if (secondsLeft > 0) {
      alertedZeroRef.current = false;
    }
  }, [totalSeconds, secondsLeft]);

  useEffect(() => {
    if (secondsLeft > 0) {
      const id = setInterval(() => onTick?.(), 1000);
      return () => clearInterval(id);
    }
    if (!alertedZeroRef.current) {
      alertedZeroRef.current = true;
      triggerRestCompleteAlert();
    }
  }, [secondsLeft, onTick]);

  const ratio = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;

  const applyCustomSeconds = () => {
    const parsed = parseInt(String(customSec || '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    alertedZeroRef.current = false;
    onSetSeconds?.(Math.min(3600, parsed));
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.label}>DESCANSO</Text>
          <Text style={styles.timer}>{formatSec(secondsLeft)}</Text>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
          </View>

          <Text style={styles.inputLabel}>Definir segundos</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={customSec}
              onChangeText={(v) => setCustomSec(String(v || '').replace(/\D/g, ''))}
              keyboardType="number-pad"
              placeholder="Ex: 75"
              placeholderTextColor={COLORS.textMuted}
              maxLength={4}
            />
            <TouchableOpacity style={styles.applyBtn} onPress={applyCustomSeconds}>
              <Text style={styles.applyText}>Aplicar</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.closeBtn} onPress={onDismiss}>
            <Text style={styles.closeText}>
              {secondsLeft <= 0 ? 'Continuar treino' : 'Pular descanso'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.cardElevated,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: COLORS.orange,
    padding: 22,
    alignItems: 'center',
  },
  label: { color: COLORS.orange, fontSize: 12, fontWeight: '900', letterSpacing: 1.2 },
  timer: { color: COLORS.text, fontSize: 48, fontWeight: '900', marginTop: 4, marginBottom: 14 },
  progressTrack: {
    width: '100%',
    height: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 18,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.orange },
  inputLabel: {
    alignSelf: 'flex-start',
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },
  inputRow: { flexDirection: 'row', gap: 8, width: '100%', marginBottom: 14 },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    borderWidth: 1.5,
    borderColor: COLORS.borderLight,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  applyBtn: {
    backgroundColor: COLORS.orange,
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyText: { color: '#fff', fontSize: 13, fontWeight: '900' },
  closeBtn: {
    width: '100%',
    backgroundColor: 'rgba(239,68,68,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  closeText: { color: '#fca5a5', fontSize: 14, fontWeight: '800' },
});
