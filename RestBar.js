import React, { useEffect } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { COLORS } from './colors';

const PRESETS = [60, 90, 120];

const formatSec = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(t / 60);
  return `${m}:${String(t % 60).padStart(2, '0')}`;
};

export default function RestBar({
  secondsLeft = 0,
  totalSeconds = 60,
  onAddTime,
  onSetSeconds,
  onDismiss,
  onTick,
}) {
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = setInterval(() => onTick?.(), 1000);
    return () => clearInterval(id);
  }, [secondsLeft, onTick]);

  const ratio = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.label}>DESCANSO</Text>
          <Text style={styles.timer}>{formatSec(secondsLeft)}</Text>

          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
          </View>

          <View style={styles.stepRow}>
            <TouchableOpacity style={styles.stepBtn} onPress={() => onAddTime?.(-15)}>
              <Text style={styles.stepText}>-15s</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stepBtn} onPress={() => onAddTime?.(15)}>
              <Text style={styles.stepText}>+15s</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stepBtn} onPress={() => onAddTime?.(30)}>
              <Text style={styles.stepText}>+30s</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.presetRow}>
            {PRESETS.map((sec) => (
              <TouchableOpacity
                key={sec}
                style={[styles.presetBtn, totalSeconds === sec && styles.presetActive]}
                onPress={() => onSetSeconds?.(sec)}
              >
                <Text style={[styles.presetText, totalSeconds === sec && styles.presetTextActive]}>
                  {sec}s
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={styles.closeBtn} onPress={onDismiss}>
            <Text style={styles.closeText}>Pular descanso</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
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
    marginBottom: 16,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.orange },
  stepRow: { flexDirection: 'row', gap: 8, width: '100%', marginBottom: 10 },
  stepBtn: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  stepText: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  presetRow: { flexDirection: 'row', gap: 8, width: '100%', marginBottom: 14 },
  presetBtn: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  presetActive: { borderColor: COLORS.orange, backgroundColor: 'rgba(249,115,22,0.16)' },
  presetText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '800' },
  presetTextActive: { color: COLORS.orange },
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
