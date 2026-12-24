import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, Vibration } from 'react-native';
import { COLORS } from './colors';
import * as FeedbackMod from './feedback';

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
