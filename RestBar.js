
import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';

import { useThemeStyles } from './Theme';
import { triggerRestFinishedFeedback } from './feedback';

const formatSec = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(t / 60);

  return `${m}:${String(t % 60).padStart(2, '0')}`;
};

export default function RestBar({
  secondsLeft = 0,
  totalSeconds = 60,
  onSetSeconds,
  onDismiss,
  onTick,
}) {
  const { colors: COLORS, styles } =
    useThemeStyles(makeStyles);

  const [localSecondsLeft, setLocalSecondsLeft] =
    useState(Number(secondsLeft) || 0);

  const [localTotalSeconds, setLocalTotalSeconds] =
    useState(Number(totalSeconds) || 60);

  const [customSec, setCustomSec] =
    useState(String(totalSeconds || 60));

  const isEditingRef = useRef(false);
  const completedRef = useRef(false);

  const deadline = useRef(
    Date.now() + Math.max(0, Number(secondsLeft) || 0) * 1000
  );

  const tickRef = useRef(onTick);
  tickRef.current = onTick;

  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  const lastLeft = useRef(
    Math.max(0, Number(secondsLeft) || 0)
  );

  const intervalRef = useRef(null);

  useEffect(() => {
    const nextTotal = Math.max(
      1,
      Number(totalSeconds) || 60
    );

    setLocalTotalSeconds(nextTotal);

    if (!isEditingRef.current) {
      setCustomSec(String(nextTotal));
    }
  }, [totalSeconds]);

  const stopInterval = () => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const dismissManually = () => {
    if (completedRef.current) return;

    completedRef.current = true;

    stopInterval();

    dismissRef.current?.();
  };

  useEffect(() => {
    const tick = () => {
      if (completedRef.current) return;

      const value = Math.max(
        0,
        Math.ceil((deadline.current - Date.now()) / 1000)
      );

      if (value === 0) {
        completedRef.current = true;

        stopInterval();

        lastLeft.current = 0;
        setLocalSecondsLeft(0);

        triggerRestFinishedFeedback().catch(() => {});

        dismissRef.current?.();

        return;
      }

      if (value !== lastLeft.current) {
        lastLeft.current = value;
        setLocalSecondsLeft(value);
        tickRef.current?.(value);
      }
    };

    intervalRef.current = setInterval(tick, 200);

    tick();

    return () => stopInterval();
  }, []);

  const ratio = localTotalSeconds > 0
    ? Math.max(
        0,
        Math.min(1, localSecondsLeft / localTotalSeconds)
      )
    : 0;

  const applyCustomSeconds = () => {
    if (completedRef.current) return;

    const parsed = parseInt(
      String(customSec || '').replace(/\D/g, ''),
      10
    );

    if (!Number.isFinite(parsed) || parsed <= 0) {
      return;
    }

    const clamped = Math.min(3600, parsed);

    isEditingRef.current = false;

    deadline.current = Date.now() + clamped * 1000;
    lastLeft.current = clamped;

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
      onRequestClose={dismissManually}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>

          <Text style={styles.label}>
            DESCANSO
          </Text>

          <Text style={styles.timer}>
            {formatSec(localSecondsLeft)}
          </Text>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${ratio * 100}%` },
              ]}
            />
          </View>

          <Text style={styles.inputLabel}>
            Definir segundos
          </Text>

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

                setCustomSec(
                  String(v || '').replace(/\D/g, '')
                );
              }}
              keyboardType="number-pad"
              placeholder="Ex: 75"
              placeholderTextColor={COLORS.textMuted}
              maxLength={4}
            />

            <TouchableOpacity
              style={styles.applyBtn}
              onPress={applyCustomSeconds}
            >
              <Text style={styles.applyText}>
                Aplicar
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.closeBtn}
            onPress={dismissManually}
          >
            <Text style={styles.closeText}>
              Pular descanso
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

  label: {
    color: COLORS.orange,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 1.2,
  },

  timer: {
    color: COLORS.text,
    fontSize: 48,
    fontWeight: '900',
    marginTop: 4,
    marginBottom: 14,
  },

  progressTrack: {
    width: '100%',
    height: 6,
    backgroundColor: COLORS.borderLight,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 18,
  },

  progressFill: {
    height: '100%',
    backgroundColor: COLORS.orange,
  },

  inputLabel: {
    alignSelf: 'flex-start',
    color: COLORS.textSecondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
  },

  inputRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginBottom: 14,
  },

  input: {
    flex: 1,
    minWidth: 0,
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

  applyText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '900',
  },

  closeBtn: {
    width: '100%',
    backgroundColor: 'rgba(239,68,68,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.45)',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },

  closeText: {
    color: COLORS.red,
    fontSize: 14,
    fontWeight: '800',
  },
});
