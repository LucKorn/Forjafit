import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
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
    <View style={styles.wrap}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
      </View>

      <View style={styles.topRow}>
        <View>
          <Text style={styles.label}>DESCANSO</Text>
          <Text style={styles.timer}>{formatSec(secondsLeft)}</Text>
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
          <TouchableOpacity style={styles.closeBtn} onPress={onDismiss}>
            <Text style={styles.closeText}>Pular</Text>
          </TouchableOpacity>
        </View>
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
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: COLORS.cardElevated,
    borderTopWidth: 1.5,
    borderTopColor: COLORS.orange,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
  },
  progressTrack: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: { height: '100%', backgroundColor: COLORS.orange },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { color: COLORS.orange, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  timer: { color: COLORS.text, fontSize: 22, fontWeight: '900' },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  stepText: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  closeBtn: {
    backgroundColor: 'rgba(239,68,68,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  closeText: { color: '#fca5a5', fontSize: 12, fontWeight: '800' },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  presetBtn: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 6,
    alignItems: 'center',
  },
  presetActive: { borderColor: COLORS.orange, backgroundColor: 'rgba(249,115,22,0.16)' },
  presetText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '800' },
  presetTextActive: { color: COLORS.orange },
});
