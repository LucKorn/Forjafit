import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, Vibration } from 'react-native';
import { useThemeStyles } from './Theme';
import * as FeedbackMod from './feedback';

let AudioMod = null;
try { AudioMod = require('expo-audio'); } catch (e) {}
let ExpoAvMod = null;
try { ExpoAvMod = require('expo-av'); } catch (e) {}
let FileSystemMod = null;
try { FileSystemMod = require('expo-file-system'); } catch (e) {}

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

const createBeepWavBytes = (freq = 1046, durationSec = 0.28, sampleRate = 8000) => {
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
    const sample = Math.sin((2 * Math.PI * freq * i) / sampleRate) * env * 0.9;
    const val = Math.max(-32768, Math.min(32767, Math.floor(sample * 32767)));
    const off = 44 + i * 2;
    buf[off] = val & 255;
    buf[off + 1] = (val >> 8) & 255;
  }

  return buf;
};

const BEEP_BASE64 = bytesToBase64(createBeepWavBytes(1046, 0.32, 8000));
const BEEP_DATA_URI = `data:audio/wav;base64,${BEEP_BASE64}`;

let cachedBeepFileUri = null;

const getBeepUri = async () => {
  if (cachedBeepFileUri) return cachedBeepFileUri;
  const baseDir = FileSystemMod?.cacheDirectory || FileSystemMod?.documentDirectory;
  if (baseDir && typeof FileSystemMod?.writeAsStringAsync === 'function') {
    const fileUri = `${baseDir}forjafit_rest_beep.wav`;
    const encoding = FileSystemMod?.EncodingType?.Base64 || 'base64';
    await FileSystemMod.writeAsStringAsync(fileUri, BEEP_BASE64, { encoding });
    cachedBeepFileUri = fileUri;
    return fileUri;
  }
  return BEEP_DATA_URI;
};

const playBeepSound = async () => {
  let uri = BEEP_DATA_URI;
  try {
    uri = await getBeepUri();
  } catch (e) {}

  try {
    if (ExpoAvMod?.Audio?.Sound) {
      await ExpoAvMod.Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        shouldDuckAndroid: true,
        playThroughEarpieceAndroid: false,
      });
      const { sound } = await ExpoAvMod.Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true, volume: 1.0 }
      );
      setTimeout(() => {
        sound.unloadAsync?.().catch(() => {});
      }, 1500);
      return;
    }
  } catch (e) {}

  try {
    if (typeof AudioMod?.setAudioModeAsync === 'function') {
      await AudioMod.setAudioModeAsync({ playsInSilentMode: true });
    }
    if (typeof AudioMod?.createAudioPlayer === 'function') {
      const player = AudioMod.createAudioPlayer({ uri });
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
  const {colors:COLORS,styles}=useThemeStyles(makeStyles);
  const [localSecondsLeft, setLocalSecondsLeft] = useState(Number(secondsLeft) || 0);
  const [localTotalSeconds, setLocalTotalSeconds] = useState(Number(totalSeconds) || 60);
  const [customSec, setCustomSec] = useState(String(totalSeconds || 60));
  const isEditingRef = useRef(false);
  const alertedZeroRef = useRef(false);
  const deadline=useRef(Date.now()+Math.max(0,Number(secondsLeft)||0)*1000);
  const tickRef=useRef(onTick);tickRef.current=onTick;
  const lastLeft=useRef(Math.max(0,Number(secondsLeft)||0));

  useEffect(() => {
    const nextTotal = Math.max(1, Number(totalSeconds) || 60);
    setLocalTotalSeconds(nextTotal);
    if (!isEditingRef.current) {
      setCustomSec(String(nextTotal));
    }
  }, [totalSeconds]);

  useEffect(()=>{
    const tick=()=>{const value=Math.max(0,Math.ceil((deadline.current-Date.now())/1000));if(value!==lastLeft.current){lastLeft.current=value;setLocalSecondsLeft(value);tickRef.current?.(value);}
      if(value===0&&!alertedZeroRef.current){alertedZeroRef.current=true;triggerRestCompleteAlert();}};
    const interval=setInterval(tick,200);tick();return()=>clearInterval(interval);
  },[]);

  const ratio = localTotalSeconds > 0
    ? Math.max(0, Math.min(1, localSecondsLeft / localTotalSeconds))
    : 0;

  const applyCustomSeconds = () => {
    const parsed = parseInt(String(customSec || '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clamped = Math.min(3600, parsed);
    isEditingRef.current = false;
    alertedZeroRef.current = false;
    deadline.current=Date.now()+clamped*1000;lastLeft.current=clamped;
    setLocalTotalSeconds(clamped);
    setLocalSecondsLeft(clamped);
    setCustomSec(String(clamped));
    onSetSeconds?.(clamped);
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
          <Text style={styles.timer}>{formatSec(localSecondsLeft)}</Text>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
          </View>

          <Text style={styles.inputLabel}>Definir segundos</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={customSec}
              onFocus={() => {
                isEditingRef.current = true;
              }}
              onBlur={() => {
                isEditingRef.current = false;
              }}
              onChangeText={(v) => {
                isEditingRef.current = true;
                setCustomSec(String(v || '').replace(/\D/g, ''));
              }}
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
              {localSecondsLeft <= 0 ? 'Continuar treino' : 'Pular descanso'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = COLORS => StyleSheet.create({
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
    backgroundColor: COLORS.borderLight,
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
  closeText: { color: COLORS.red, fontSize: 14, fontWeight: '800' },
});
