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
import { triggerLightTap, triggerSuccessTap } from './feedback';

const BackIcon = Icons.ArrowLeft || View;
const CheckIcon = Icons.Check || View;
const TimerIcon = Icons.Timer || Icons.Clock || View;

let KeepAwakeMod = null;
try { KeepAwakeMod = require('expo-keep-awake'); } catch (e) {}

const REST_PRESETS = [45, 60, 90, 120];

const normalizeExercises = (workout) => {
  const raw = Array.isArray(workout?.exercises) ? workout.exercises : [];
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
    const targetSets = Math.max(1, Number(ex?.targetSets || ex?.sets?.length || 3));
    const existingSets = Array.isArray(ex?.sets) ? ex.sets : [];
    const sets = Array.from({ length: targetSets }, (_, sIdx) => ({
      weight: existingSets[sIdx]?.weight != null ? String(existingSets[sIdx].weight) : '',
      reps: existingSets[sIdx]?.reps != null ? String(existingSets[sIdx].reps) : '',
      done: Boolean(existingSets[sIdx]?.done),
    }));
    return {
      id: ex?.id || `ex-${idx}`,
      name: ex?.name || `Exercício ${idx + 1}`,
      targetSets,
      reps: ex?.reps || '10-12',
      restSec: ex?.restSec != null ? Number(ex.restSec) : null,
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
  const [exercises, setExercises] = useState(() => normalizeExercises(workout));
  const [restSeconds, setRestSeconds] = useState(Number(defaultRestSeconds) || 60);
  const [startedAt] = useState(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    setExercises(normalizeExercises(workout));
  }, [workout?.id]);

  useEffect(() => {
    if (Number(defaultRestSeconds) > 0) {
      setRestSeconds(Number(defaultRestSeconds));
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

  const updateRestSetting = (nextSec) => {
    const safe = Math.max(15, Math.min(600, Number(nextSec) || 60));
    triggerLightTap();
    setRestSeconds(safe);
    onChangeDefaultRest?.(safe);
  };

  const handleSetChange = (exIdx, setIdx, field, value) => {
    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const nextSets = ex.sets.map((s, j) => (j === setIdx ? { ...s, [field]: value } : s));
        return { ...ex, sets: nextSets };
      })
    );
  };

  const handleToggleDone = (exIdx, setIdx) => {
    const targetEx = exercises[exIdx];
    const currentSet = targetEx?.sets?.[setIdx];
    const nextDone = !currentSet?.done;

    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const nextSets = ex.sets.map((s, j) => (j === setIdx ? { ...s, done: nextDone } : s));
        return { ...ex, sets: nextSets };
      })
    );

    if (nextDone) {
      triggerSuccessTap();
      const chosenRest = Number(targetEx?.restSec) > 0 ? Number(targetEx.restSec) : restSeconds;
      onStartRest?.(chosenRest);
    } else {
      triggerLightTap();
    }
  };

  const totalVolumeKg = useMemo(() => {
    let sum = 0;
    exercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        if (!s.done) return;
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
      ex.sets.forEach((s) => {
        if (s.done) count += 1;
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
            triggerSuccessTap();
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

      {/* AJUSTE DE DESCANSO DENTRO DO TREINO */}
      <View style={styles.restConfigCard}>
        <View style={styles.restConfigTop}>
          <View style={styles.restTitleRow}>
            <TimerIcon size={15} color={COLORS.orange} />
            <Text style={styles.restTitle}>Descanso padrão: {restSeconds}s</Text>
          </View>
          <View style={styles.restStepGroup}>
            <TouchableOpacity style={styles.stepBtn} onPress={() => updateRestSetting(restSeconds - 15)}>
              <Text style={styles.stepText}>-15s</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.stepBtn} onPress={() => updateRestSetting(restSeconds + 15)}>
              <Text style={styles.stepText}>+15s</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.testBtn} onPress={() => onStartRest?.(restSeconds)}>
              <Text style={styles.testText}>Abrir popup</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.presetRow}>
          {REST_PRESETS.map((sec) => (
            <TouchableOpacity
              key={sec}
              style={[styles.presetBtn, restSeconds === sec && styles.presetActive]}
              onPress={() => updateRestSetting(sec)}
            >
              <Text style={[styles.presetText, restSeconds === sec && styles.presetTextActive]}>
                {sec}s
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {exercises.map((ex, exIdx) => (
          <View key={ex.id} style={styles.exCard}>
            <View style={styles.exHeader}>
              <Text style={styles.exName}>{ex.name}</Text>
              <Text style={styles.exMeta}>Meta: {ex.reps} • Desc: {ex.restSec || restSeconds}s</Text>
            </View>

            {ex.sets.map((s, setIdx) => (
              <View key={`${ex.id}-s-${setIdx}`} style={[styles.setRow, s.done && styles.setRowDone]}>
                <Text style={styles.setNum}>Série {setIdx + 1}</Text>
                <TextInput
                  style={styles.input}
                  placeholder="kg"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="numeric"
                  value={s.weight}
                  onChangeText={(v) => handleSetChange(exIdx, setIdx, 'weight', v)}
                />
                <TextInput
                  style={styles.input}
                  placeholder="reps"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="numeric"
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
          </View>
        ))}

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
  },
  restConfigTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  restTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  restTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  restStepGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  stepText: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  testBtn: {
    backgroundColor: 'rgba(249,115,22,0.18)',
    borderWidth: 1,
    borderColor: COLORS.orange,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  testText: { color: COLORS.orange, fontSize: 12, fontWeight: '800' },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  presetBtn: {
    flex: 1,
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
  },
  presetActive: { borderColor: COLORS.orange, backgroundColor: 'rgba(249,115,22,0.18)' },
  presetText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '800' },
  presetTextActive: { color: COLORS.orange },
  list: { padding: 14, paddingBottom: 36 },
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
  setNum: { width: 58, color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  checkBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBtnDone: { backgroundColor: '#10b981' },
  finishBottomBtn: {
    backgroundColor: COLORS.orange,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
  },
  finishBottomText: { color: '#fff', fontSize: 14, fontWeight: '900' },
});

