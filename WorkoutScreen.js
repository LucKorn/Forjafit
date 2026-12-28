import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  TextInput,
  StyleSheet,
  Alert, Modal,
} from 'react-native';
import * as Icons from 'lucide-react-native';
import { useThemeStyles } from './Theme';
import * as FeedbackMod from './feedback';
import {estimateStrength,INTENSITIES} from './energy';
import IsometricTimer from './IsometricTimer';
import {dateKey} from './rpg';

const BackIcon = Icons.ArrowLeft || View;
const CheckIcon = Icons.Check || View;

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
      'repsCount','defaultReps',
    ]);
    const timed=ex?.isIsometric===true||ex?.type==='time';
    const defaultReps = timed?String(ex.durationSeconds||ex.target||exReps||30):(exReps != null ? String(exReps) : '10-12');

    const exWeight = pickFirstDefined(ex, [
      'weight',
      'weightKg',
      'load',
      'loadKg',
      'kg',
      'carga','defaultWeight',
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
        done: false,
      };
    });

    return {
      id: ex?.id || `ex-${idx}`,
      name: ex?.name || ex?.title || `Exercício ${idx + 1}`,
      targetSets,
      isIsometric:timed,
      durationSeconds:timed?Number(defaultReps)||30:0,
      reps: defaultReps,
      restSec: Number.isFinite(parsedRest) && parsedRest > 0 ? parsedRest : null,
      sets,
    };
  });
};

export default function WorkoutScreen({
  workout,
  defaultRestSeconds = 60,
  userWeightKg,
  onChangeDefaultRest,
  onFinish,
  onCancel,
  onStartRest,
}) {
  const {colors:COLORS,styles}=useThemeStyles(makeStyles);
  const workoutSignature = useMemo(() => {
    try {
      return `${workout?.id || ''}|${JSON.stringify(workout?.exercises || [])}`;
    } catch (e) {
      return String(workout?.id || '');
    }
  }, [workout?.id, workout?.exercises]);

  const [exercises, setExercises] = useState(() => normalizeExercises(workout));
  const [startedAt] = useState(() => Date.now());
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isStartingRest, setIsStartingRest] = useState(false);
  const [finishDraft,setFinishDraft]=useState(null);
  const [energyWeight,setEnergyWeight]=useState(String(userWeightKg??''));
  const [intensity,setIntensity]=useState('moderate');
  const savedRef=useRef(false);
  const [timingSet,setTimingSet]=useState(null);

  useEffect(() => {
    setExercises(normalizeExercises(workout));
  }, [workoutSignature]);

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

  const fallbackRestSeconds = useMemo(() => {
    const parsed = Number(defaultRestSeconds);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(3600, parsed) : 60;
  }, [defaultRestSeconds]);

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
        onChangeDefaultRest?.(sec);
        onStartRest?.(sec);
      } finally {
        setTimeout(() => setIsStartingRest(false), 350);
      }
    });
  };

  const handleToggleDone = (exIdx, setIdx, seconds) => {
    const targetEx = exercises[exIdx];
    const currentSet = targetEx?.sets?.[setIdx];
    if (!currentSet) return;

    const nextDone = !currentSet.done;

    setExercises((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const nextSets = (ex.sets || []).map((s, j) =>
          j === setIdx ? { ...s, done: nextDone, ...(targetEx.isIsometric?{seconds:nextDone?(seconds??(Number(s.reps)||targetEx.durationSeconds)):0}:{}) } : s
        );
        return { ...ex, sets: nextSets };
      })
    );

    if (nextDone) {
      safeTap(FeedbackMod?.triggerSuccessTap);
      const chosenRest =
        Number(targetEx?.restSec) > 0 ? Number(targetEx.restSec) : fallbackRestSeconds;
      triggerRestSafely(chosenRest);
    } else {
      safeTap(FeedbackMod?.triggerLightTap);
    }
  };

  const totalVolumeKg = useMemo(() => {
    let sum = 0;
    exercises.forEach((ex) => {
      if(ex.isIsometric)return;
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
    if(savedRef.current||finishDraft)return;
    if(timingSet!==null)return Alert.alert('Série em execução','Encerre a série por tempo antes de finalizar.');
    if(!completedSetsCount)return Alert.alert('Treino sem séries','Conclua ao menos uma série para registrar o treino.');
    const open=()=>{const end=Date.now();setFinishDraft({end,seconds:Math.max(1,Math.floor((end-startedAt)/1000))});};
    if(exercises.some(ex=>ex.sets.some(s=>!s.done)))Alert.alert('Séries pendentes','Salvar somente as séries realizadas?',[{text:'Continuar treino',style:'cancel'},{text:'Finalizar',onPress:open}]);else open();
  };
  const commitWorkout=withEnergy=>{
    if(savedRef.current||!finishDraft)return;
    const energy=withEnergy?estimateStrength(finishDraft.seconds,energyWeight,intensity):null;
    if(withEnergy&&!energy)return Alert.alert('Peso inválido','Informe seu peso corporal para calcular a estimativa.');
    savedRef.current=true;
    const now=new Date(finishDraft.end),durationMin=Math.max(1,Math.round(finishDraft.seconds/60));
    safeTap(FeedbackMod?.triggerSuccessTap);
    onFinish?.({id:'workout-'+finishDraft.end,workoutId:workout?.id||null,workoutCode:workout?.code||'',workoutName:workout?.name||'Treino',type:'strength',timestamp:finishDraft.end,date:dateKey(startedAt),startedAt,endedAt:finishDraft.end,dateLabel:now.toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}),volumeKg:totalVolumeKg,elapsedSec:finishDraft.seconds,durationMin,completedSets:completedSetsCount,exercises,
      ...(energy?{energyEstimate:energy,caloriesActive:energy.activeKcal,caloriesTotal:energy.totalKcal,weightUsedKg:energy.weightKg}:{}),summaryText:totalVolumeKg+' kg • '+completedSetsCount+' séries • '+durationMin+' min'});
  };
  const preview=finishDraft?estimateStrength(finishDraft.seconds,energyWeight,intensity):null;

  const mins = Math.floor(elapsedSec / 60);
  const secs = elapsedSec % 60;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={()=>timingSet!==null?Alert.alert('Série em execução','Cancele ou conclua a série antes de sair.'):Alert.alert('Sair do treino?','As séries desta sessão ainda não foram salvas.',[{text:'Continuar',style:'cancel'},{text:'Sair',style:'destructive',onPress:onCancel}])}>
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
                  {(ex.sets || []).length} séries • Meta: {ex.reps} {ex.isIsometric?'s':'reps'} • Descanso: {ex.restSec || fallbackRestSeconds}s
                </Text>
              </View>

              {!ex.isIsometric&&<View style={styles.colHeader}>
                <Text style={[styles.colText, { width: 62 }]}>Série</Text>
                <Text style={[styles.colText, { flex: 1, textAlign: 'center' }]}>Peso (kg)</Text>
                <Text style={[styles.colText, { flex: 1, textAlign: 'center' }]}>Reps</Text>
                <Text style={[styles.colText, { width: 42, textAlign: 'center' }]}>OK</Text>
              </View>}

              {(ex.sets || []).map((s, setIdx) => ex.isIsometric? (
                <View key={ex.id+'-iso-'+setIdx} style={styles.setRow}><Text style={styles.setNum}>#{setIdx+1}</Text><IsometricTimer targetSeconds={s.reps} done={s.done} active={timingSet===ex.id+'-'+setIdx} locked={timingSet!==null&&timingSet!==ex.id+'-'+setIdx} onActiveChange={v=>setTimingSet(v?ex.id+'-'+setIdx:null)} onComplete={sec=>handleToggleDone(exIdx,setIdx,sec)}/></View>
              ) : (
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
                    onPress={() => timingSet===null&&handleToggleDone(exIdx, setIdx)}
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
      <Modal visible={!!finishDraft} transparent animationType="fade" onRequestClose={()=>setFinishDraft(null)}>
        <View style={styles.energyBackdrop}><ScrollView contentContainerStyle={styles.energyContainer} keyboardShouldPersistTaps="handled"><View style={styles.energyCard}>
          <Text style={styles.energyTitle}>Concluir treino</Text><Text style={styles.energyText}>Tempo total: {finishDraft?Math.floor(finishDraft.seconds/60)+' min '+finishDraft.seconds%60+' s':''}</Text>
          <Text style={styles.energyText}>Peso corporal (kg)</Text><TextInput style={styles.energyInput} keyboardType="decimal-pad" value={energyWeight} onChangeText={setEnergyWeight}/>
          <Text style={styles.energyText}>Intensidade da sessão inteira</Text>{Object.entries(INTENSITIES).map(([key,item])=><TouchableOpacity key={key} style={[styles.energyChoice,key===intensity&&{borderColor:COLORS.orange,backgroundColor:COLORS.orangeDim}]} onPress={()=>setIntensity(key)}><Text style={styles.energyText}>{item.label}</Text></TouchableOpacity>)}
          {preview&&<Text style={styles.energyTitle}>{preview.activeKcal} kcal ativas · {preview.totalKcal} kcal totais</Text>}
          <Text style={styles.energyText}>Estimativa por MET, não uma medição direta. Inclui os intervalos.</Text>
          <TouchableOpacity style={styles.finishBottomBtn} onPress={()=>commitWorkout(true)}><Text style={styles.finishBottomText}>Salvar com estimativa</Text></TouchableOpacity>
          <TouchableOpacity style={styles.energyChoice} onPress={()=>commitWorkout(false)}><Text style={styles.energyText}>Salvar sem calorias</Text></TouchableOpacity>
          <TouchableOpacity style={styles.energyChoice} onPress={()=>setFinishDraft(null)}><Text style={styles.energyText}>Voltar ao treino</Text></TouchableOpacity>
        </View></ScrollView></View>
      </Modal>
    </View>
  );
}

const makeStyles = COLORS => StyleSheet.create({
  energyBackdrop:{flex:1,backgroundColor:'rgba(0,0,0,0.7)'},energyContainer:{flexGrow:1,justifyContent:'center',padding:18},energyCard:{backgroundColor:COLORS.card,borderRadius:18,padding:18,gap:9},energyTitle:{color:COLORS.text,fontSize:19,fontWeight:'800'},energyText:{color:COLORS.textSecondary,fontSize:14},energyInput:{color:COLORS.text,backgroundColor:COLORS.bg,borderColor:COLORS.borderLight,borderWidth:1,borderRadius:9,padding:10,fontSize:18},energyChoice:{padding:10,borderRadius:9,borderColor:COLORS.borderLight,borderWidth:1},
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
