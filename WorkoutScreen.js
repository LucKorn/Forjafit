import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  Alert,
} from 'react-native';
import * as Icons from 'lucide-react-native';
import { COLORS } from './colors';
import * as FeedbackMod from './feedback';

const BackIcon = Icons.ArrowLeft || View;
const CheckIcon = Icons.Check || View;
const TimerIcon = Icons.Timer || Icons.Clock || View;

let KeepAwakeMod = null;
try { KeepAwakeMod = require('expo-keep-awake'); } catch (e) {}

const safeTap = (fn) => {
  try {
    if (typeof fn === 'function') fn();
  } catch (e) {}
};

const pickFirstDefined = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
};

const normalizeExercises = (workout) => {
  const raw = Array.isArray(workout?.exercises) ? workout.exercises : [];
  if (!raw.length) return [];

  return raw.map((ex, idx) => {
    if (typeof ex === 'string') {
      return {
        id: `ex-${idx}`,
        name: ex,
        targetSets: 3,
        reps: '10-12',
        restSec: null,
        sets: [
          { weight: '', reps: '', done: false },
          { weight: '', reps: '', done: false },
          { weight: '', reps: '', done: false },
        ],
      };
    }

    const existingSets = Array.isArray(ex?.sets)
      ? ex.sets
      : Array.isArray(ex?.seriesList)
        ? ex.seriesList
        : [];

    const rawSetCount = pickFirstDefined(ex, [
      'targetSets',
      'setsCount',
      'series',
      'numSets',
      'totalSets',
    ]);
    const parsedSetCount = parseInt(String(rawSetCount ?? ''), 10);
    const targetSets = Math.max(
      1,
      Number.isFinite(parsedSetCount) && parsedSetCount > 0
        ? parsedSetCount
        : existingSets.length || 3
    );

    const exReps = pickFirstDefined(ex, [
      'reps',
      'targetReps',
      'repsTarget',
      'repetitions',
      'repsCount',
    ]);
    const defaultReps = exReps != null ? String(exReps) : '10-12';

    const exWeight = pickFirstDefined(ex, [
      'weight',
      'weightKg',
      'load',
      'loadKg',
      'kg',
      'carga',
    ]);
    const defaultWeight = exWeight != null ? String(exWeight) : '';

    const exRest = pickFirstDefined(ex, [
      'restSec',
      'restSeconds',
      'rest',
      'descanso',
    ]);
    const parsedRest = exRest != null ? parseInt(String(exRest), 10) : NaN;

    const sets = Array.from({ length: targetSets }, (_, sIdx) => {
      const prev = existingSets[sIdx] || {};
      const wVal = pickFirstDefined(prev, [
        'weight',
        'weightKg',
        'load',
        'loadKg',
        'kg',
        'carga',
      ]);
      const rVal = pickFirstDefined(prev, [
        'reps',
        'targetReps',
        'repetitions',
        'repsCount',
      ]);

      return {
        weight: wVal != null ? String(wVal) : defaultWeight,
        reps: rVal != null ? String(rVal) : defaultReps,
        done: Boolean(prev.done || prev.completed),
      };
    });

    return {
      id: ex?.id || `ex-${idx}`,
      name: ex?.name || ex?.title || `Exercício ${idx + 1}`,
      targetSets,
      reps: defaultReps,
      restSec: Number.isFinite(parsedRest) && parsedRest > 0 ? parsedRest : null,
      sets,
    };
  });
};

export default function WorkoutScreen({
  workout,
  defaultRestSeconds = 60,
  onChangeDefaultRest,
  onFinish,
  onCancel,
  onStartRest,
}) {
  const workoutSignature = useMemo(() => {
    try {
      return `${workout?.id || ''}|${JSON.stringify(workout?.exercises || [])}`;
    } catch (e) {
      return String(workout?.id || '');
    }
  }, [workout?.id, workout?.exercises]);

  const [exercises, setExercises] = useState(() => normalizeExercises(workout));
  const [restInput, setRestInput] = useState(String(Number(defaultRestSeconds) || 60));
  const [startedAt] = useState(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isStartingRest, setIsStartingRest] = useState(false);

  useEffect(() => {
    setExercises(normalizeExercises(workout));
  }, [workoutSignature]);

  useEffect(() => {
    if (Number(defaultRestSeconds) > 0) {
      setRestInput(String(Number(defaultRestSeconds)));
    }
  }, [defaultRestSeconds]);

  useEffect(() => {
    KeepAwakeMod?.activateKeepAwakeAsync?.('forjafit-workout').catch(() => {});
    return () => {
      try { KeepAwakeMod?.deactivateKeepAwake?.('forjafit-workout'); } catch (e) {}
    };
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  const currentRestSeconds = useMemo(() => {
    const parsed = parseInt(String(restInput || '').replace(/\D/g, ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(3600, parsed) : Number(defaultRestSeconds) || 60;
  }, [restInput, defaultRestSeconds]);

  const handleRestInputChange = (val) => {
    const digits = String(val || '').replace(/\D/g, '');
    setRestInput(digits);
    const parsed = parseInt(digits, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      onChangeDefaultRest?.(Math.min(3600, parsed));
    }
  };

  const handleSetChange = (exIdx, setIdx, field, value) => {
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const nextSets = (ex.sets || []).map((s, j) =>
          j === setIdx ? { ...s, [field]: value } : s
        );
        return { ...ex, sets: nextSets };
      })
    );
  };

  const handleAddSet = (exIdx) => {
    safeTap(FeedbackMod?.triggerLightTap);
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const last = (ex.sets || [])[ex.sets.length - 1] || {
          weight: '',
          reps: ex.reps || '',
        };
        return {
          ...ex,
          targetSets: (ex.sets || []).length + 1,
          sets: [
            ...(ex.sets || []),
            { weight: last.weight || '', reps: last.reps || ex.reps || '', done: false },
          ],
        };
      })
    );
  };

  const triggerRestSafely = (sec) => {
    if (isStartingRest) return;
    setIsStartingRest(true);
    requestAnimationFrame(() => {
      try {
        onStartRest?.(sec);
      } finally {
        setTimeout(() => setIsStartingRest(false), 350);
      }
    });
  };

  const handleToggleDone = (exIdx, setIdx) => {
    const targetEx = exercises[exIdx];
    const currentSet = targetEx?.sets?.[setIdx];
    if (!currentSet) return;

    const nextDone = !currentSet.done;

    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const nextSets = (ex.sets || []).map((s, j) =>
          j === setIdx ? { ...s, done: nextDone } : s
        );
        return { ...ex, sets: nextSets };
      })
    );

    if (nextDone) {
      safeTap(FeedbackMod?.triggerSuccessTap);
      const chosenRest =
        Number(targetEx?.restSec) > 0 ? Number(targetEx.restSec) : currentRestSeconds;
      triggerRestSafely(chosenRest);
    } else {
      safeTap(FeedbackMod?.triggerLightTap);
    }
  };

  const totalVolumeKg = useMemo(() => {
    let sum = 0;
    exercises.forEach((ex) => {
      (ex.sets || []).forEach((s) => {
        if (!s?.done) return;
        const w = parseFloat(String(s.weight || '0').replace(',', '.')) || 0;
        const r = parseFloat(String(s.reps || '0').replace(',', '.')) || 0;
        sum += w * r;
      });
    });
    return Math.round(sum);
  }, [exercises]);

  const completedSetsCount = useMemo(() => {
    let count = 0;
    exercises.forEach((ex) => {
      (ex.sets || []).forEach((s) => {
        if (s?.done) count += 1;
      });
    });
    return count;
  }, [exercises]);

  const handleFinishPress = () => {
    Alert.alert(
      'Encerrar treino',
      'Salvar esta sessão no histórico e enviar este treino para o fim da fila?',
      [
        { text: 'Continuar', style: 'cancel' },
        {
          text: 'Encerrar e salvar',
          onPress: () => {
            safeTap(FeedbackMod?.triggerSuccessTap);
            const now = new Date();
            const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
            const durationMin = Math.max(1, Math.round(elapsedSec / 60));
            onFinish?.({
              id: `workout-${Date.now()}`,
              workoutId: workout?.id || null,
              workoutCode: workout?.code || '',
              workoutName: workout?.name || 'Treino',
              type: workout?.type || 'strength',
              timestamp: now.getTime(),
              dateLabel: `${String(now.getDate()).padStart(2, '0')} ${months[now.getMonth()]}`,
              volumeKg: totalVolumeKg,
              durationMin,
              completedSets: completedSetsCount,
              exercises,
              summaryText: `${totalVolumeKg} kg • ${completedSetsCount} séries • ${durationMin} min`,
            });
          },
        },
      ]
    );
  };

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={onCancel}>
          <BackIcon size={18} color={COLORS.text} />
          <Text style={styles.backText}>Sair</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title} numberOfLines={1}>{workout?.name || 'Treino'}</Text>
          <Text style={styles.subtitle}>
            {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')} • {totalVolumeKg} kg
          </Text>
        </View>
        <TouchableOpacity style={styles.finishTopBtn} onPress={handleFinishPress}>
          <Text style={styles.finishTopText}>Concluir</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.restConfigCard}>
        <View style={styles.restTitleRow}>
          <TimerIcon size={16} color={COLORS.orange} />
          <Text style={styles.restTitle}>Descanso (s)</Text>
        </View>
        <TextInput
          style={styles.restInput}
          value={restInput}
          onChangeText={handleRestInputChange}
          keyboardType="number-pad"
          placeholder="60"
          placeholderTextColor={COLORS.textMuted}
          maxLength={4}
        />
      </View>

      <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {exercises.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>Este treino não possui exercícios cadastrados.</Text>
          </View>
        ) : (
          exercises.map((ex, exIdx) => (
            <View key={ex.id} style={styles.exCard}>
              <View style={styles.exHeader}>
                <Text style={styles.exName}>{ex.name}</Text>
                <Text style={styles.exMeta}>
                  {(ex.sets || []).length} séries • Meta: {ex.reps} reps • Descanso: {ex.restSec || currentRestSeconds}s
                </Text>
              </View>

              <View style={styles.colHeader}>
                <Text style={[styles.colText, { width: 62 }]}>Série</Text>
                <Text style={[styles.colText, { flex: 1, textAlign: 'center' }]}>Peso (kg)</Text>
                <Text style={[styles.colText, { flex: 1, textAlign: 'center' }]}>Reps</Text>
                <Text style={[styles.colText, { width: 42, textAlign: 'center' }]}>OK</Text>
              </View>

              {(ex.sets || []).map((s, setIdx) => (
                <View key={`${ex.id}-s-${setIdx}`} style={[styles.setRow, s.done && styles.setRowDone]}>
                  <Text style={styles.setNum}>#{setIdx + 1}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="0"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="decimal-pad"
                    value={s.weight}
                    onChangeText={(v) => handleSetChange(exIdx, setIdx, 'weight', v)}
                  />
                  <TextInput
                    style={styles.input}
                    placeholder={String(ex.reps || '10')}
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="number-pad"
                    value={s.reps}
                    onChangeText={(v) => handleSetChange(exIdx, setIdx, 'reps', v)}
                  />
                  <TouchableOpacity
                    style={[styles.checkBtn, s.done && styles.checkBtnDone]}
                    onPress={() => handleToggleDone(exIdx, setIdx)}
                  >
                    <CheckIcon size={16} color="#fff" />
                  </TouchableOpacity>
                </View>
              ))}

              <TouchableOpacity style={styles.addSetBtn} onPress={() => handleAddSet(exIdx)}>
                <Text style={styles.addSetText}>+ Adicionar série</Text>
              </TouchableOpacity>
            </View>
          ))
        )}

        <TouchableOpacity style={styles.finishBottomBtn} onPress={handleFinishPress}>
          <Text style={styles.finishBottomText}>ENCERRAR TREINO E ROTACIONAR FILA</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  headerCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  title: { color: COLORS.text, fontSize: 16, fontWeight: '900' },
  subtitle: { color: COLORS.orange, fontSize: 12, fontWeight: '700', marginTop: 1 },
  finishTopBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  finishTopText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  restConfigCard: {
    margin: 14,
    marginBottom: 4,
    padding: 12,
    borderRadius: 14,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  restTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  restTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  restInput: {
    width: 96,
    backgroundColor: COLORS.bg,
    color: COLORS.orange,
    borderWidth: 1.5,
    borderColor: COLORS.orange,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
    fontWeight: '900',
    textAlign: 'center',
  },
  list: { padding: 14, paddingBottom: 36 },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
    marginBottom: 12,
  },
  emptyText: { color: COLORS.textSecondary, fontSize: 13 },
  exCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  exHeader: { marginBottom: 10 },
  exName: { color: COLORS.text, fontSize: 16, fontWeight: '900' },
  exMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  colHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
    paddingHorizontal: 6,
  },
  colText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '800' },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
    padding: 6,
    borderRadius: 10,
    backgroundColor: COLORS.cardElevated,
  },
  setRowDone: { borderWidth: 1, borderColor: 'rgba(16,185,129,0.5)' },
  setNum: { width: 54, color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  checkBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtnDone: { backgroundColor: '#10b981' },
  addSetBtn: {
    marginTop: 4,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.borderLight,
    alignItems: 'center',
  },
  addSetText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '800' },
  finishBottomBtn: {
    backgroundColor: COLORS.orange,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
  },
  finishBottomText: { color: '#fff', fontSize: 14, fontWeight: '900' },
});
