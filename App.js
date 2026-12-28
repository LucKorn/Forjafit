import React, { useState, useEffect, useCallback, useRef, Component } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar, SafeAreaView, ScrollView, Alert,
} from 'react-native';
import * as Icons from 'lucide-react-native';
import { COLORS } from './colors';
import { INITIAL_DATA } from './initialData';
import { loadAppData, saveAppData, getAutoBackupConfig, syncAutomaticBackup, preserveBeforeRestore } from './storage';
import BackupPanel from './BackupPanel';
import HomeScreen from './HomeScreen';
import WorkoutScreen from './WorkoutScreen';
import GpsCardioScreen from './GpsCardioScreen';
import EvolutionScreen from './EvolutionScreen';
import SheetsScreen from './SheetsScreen';
import BodyScreen from './BodyScreen';
import RestBar from './RestBar';

let KeepAwakeMod = null;
try { KeepAwakeMod = require('expo-keep-awake'); } catch (e) {}

const ZapIcon = Icons.Zap || View;
const ChartIcon = Icons.BarChart2 || Icons.TrendingUp || View;
const FileIcon = Icons.FileText || Icons.ClipboardList || View;
const UserIcon = Icons.User || View;

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Erro inesperado na tela' };
  }
  componentDidCatch(error, info) {
    console.log('ForjaFit ErrorBoundary:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.safe}>
          <ScrollView contentContainerStyle={styles.errBox}>
            <Text style={styles.errTitle}>Ops! Ocorreu um erro na tela</Text>
            <Text style={styles.errMsg}>{this.state.errorMessage}</Text>
            <TouchableOpacity
              style={styles.errBtn}
              onPress={() => {
                this.setState({ hasError: false, errorMessage: '' });
                this.props.onReset?.();
              }}
            >
              <Text style={styles.errBtnText}>VOLTAR PARA TREINOS</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [appData, setAppData] = useState(INITIAL_DATA);
  const [activeTab, setActiveTab] = useState('treinos');
  const [activeWorkout, setActiveWorkout] = useState(null);
  const [autoOpenNewSheet, setAutoOpenNewSheet] = useState(false);
  const [restSeconds, setRestSeconds] = useState(null);
  const [restTotal, setRestTotal] = useState(60);
  const [backupOpen, setBackupOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [localError, setLocalError] = useState('');
  const [autoConfig, setAutoConfig] = useState(null);
  const [autoError, setAutoError] = useState('');
  const dataRef = useRef(INITIAL_DATA);
  const generation = useRef(0);
  // Serialize local changes and their external backup, including restore.
  const persistQueue = useRef(Promise.resolve());


  useEffect(() => {
    KeepAwakeMod?.activateKeepAwakeAsync?.('forjafit-always-on').catch(() => {});
    return () => {
      try { KeepAwakeMod?.deactivateKeepAwake?.('forjafit-always-on'); } catch (e) {}
    };
  }, []);

  const syncFromStorage = useCallback(async () => {
    setReady(false);
    setLoadError('');
    try {
      const loaded = await loadAppData();
      const next = loaded || INITIAL_DATA;
      dataRef.current = next;
      setAppData(next);
      try {
        setAutoConfig(await getAutoBackupConfig());
        setAutoError('');
      } catch (e) {
        setAutoError('Não foi possível ler a configuração do backup automático.');
      }
      setReady(true);
    } catch (e) {
      setLoadError('Não foi possível ler seus dados. Nenhum dado foi substituído. ' + (e?.message || ''));
    }
  }, []);

  useEffect(() => { syncFromStorage(); }, [syncFromStorage]);

  const updateAuto = async (snapshot) => {
    try {
      const config = await syncAutomaticBackup(snapshot);
      setAutoConfig(config);
      setAutoError('');
    } catch (e) {
      setAutoError('Cópia automática não atualizada. Confira a pasta e tente novamente.');
    }
  };

  const persist = (nextData) => {
    dataRef.current = nextData;
    setAppData(nextData);
    const currentGeneration = ++generation.current;
    const task = persistQueue.current.catch(() => {}).then(async () => {
      try {
        await saveAppData(nextData);
        if (currentGeneration === generation.current) setLocalError('');
      } catch (e) {
        if (currentGeneration === generation.current) {
          setLocalError('Não foi possível salvar os dados no aparelho. Exporte uma cópia antes de fechar o app.');
          Alert.alert('Dados ainda não salvos', 'Abra Backup para exportar uma cópia dos seus dados ou tentar salvar novamente.');
        }
        return false;
      }
      await updateAuto(nextData);
      return true;
    });
    persistQueue.current = task;
    return task;
  };

  const handleRestore = async (nextData) => {
    await persistQueue.current.catch(() => {});
    // The old state stays active until the new state has been saved locally.
    await preserveBeforeRestore(dataRef.current);
    await saveAppData(nextData);
    dataRef.current = nextData;
    setAppData(nextData);
    generation.current++;
    setLocalError('');
    await updateAuto(nextData);
  };

  const defaultRestSeconds = Number(appData?.defaultRestSeconds) || 60;

  const handleSetDefaultRest = (sec) => {
    const parsed = parseInt(String(sec ?? '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const safe = Math.max(1, Math.min(3600, parsed));
    persist({ ...dataRef.current, defaultRestSeconds: safe });
    if (restSeconds !== null) {
      setRestTotal(safe);
      setRestSeconds(safe);
    }
  };

  const rotateWorkoutsQueue = (workouts, finishedSession, activeWorkoutRef) => {
    const list = Array.isArray(workouts) ? [...workouts] : [];
    if (list.length <= 1) return list;

    const candidates = [
      finishedSession?.workoutId,
      activeWorkoutRef?.id,
      finishedSession?.workoutCode,
      activeWorkoutRef?.code,
      finishedSession?.workoutName,
      activeWorkoutRef?.name,
    ].filter(Boolean);

    let foundIndex = -1;
    for (const candidate of candidates) {
      foundIndex = list.findIndex(
        (w) =>
          w &&
          (w.id === candidate ||
            (w.code && String(w.code).toLowerCase() === String(candidate).toLowerCase()) ||
            (w.name && String(w.name).toLowerCase() === String(candidate).toLowerCase()))
      );
      if (foundIndex !== -1) break;
    }

    if (foundIndex === -1) return list;
    const [doneItem] = list.splice(foundIndex, 1);
    list.push(doneItem);
    return list;
  };

  const handleFinishWorkout = (sessionRecord) => {
    const currentHistory = Array.isArray(dataRef.current?.history) ? dataRef.current.history : [];
    const nextWorkouts = rotateWorkoutsQueue(dataRef.current?.workouts, sessionRecord, activeWorkout);

    persist({
      ...dataRef.current,
      workouts: nextWorkouts,
      history: [sessionRecord, ...currentHistory],
    });
    setActiveWorkout(null);
    setRestSeconds(null);
    setActiveTab('evolucao');
  };

  const handleDeleteSession = (sessionId) => {
    const currentHistory = Array.isArray(dataRef.current?.history) ? dataRef.current.history : [];
    persist({ ...dataRef.current, history: currentHistory.filter((item) => item.id !== sessionId) });
  };

  const handleClearMonthHistory = (month, year) => {
    const currentHistory = Array.isArray(dataRef.current?.history) ? dataRef.current.history : [];
    persist({
      ...dataRef.current,
      history: currentHistory.filter((item) => {
        const d = new Date(item?.timestamp || 0);
        return !(d.getMonth() === month && d.getFullYear() === year);
      }),
    });
  };

  const handleSaveBodyMonth = (record) => {
    const currentBody = Array.isArray(dataRef.current?.bodyHistory) ? dataRef.current.bodyHistory : [];
    const nextProfile = {
      ...(dataRef.current?.bodyProfile || INITIAL_DATA.bodyProfile),
      heightCm: record.heightCm,
      weightKg: record.weightKg,
      armCm: record.armCm,
      chestCm: record.chestCm,
      waistCm: record.waistCm,
      abdomenCm: record.abdomenCm,
      thighCm: record.thighCm,
      calfCm: record.calfCm,
    };
    persist({ ...dataRef.current, bodyProfile: nextProfile, bodyHistory: [record, ...currentBody] });
  };

  const handleDeleteBodyRecord = (entryId) => {
    const currentBody = Array.isArray(dataRef.current?.bodyHistory) ? dataRef.current.bodyHistory : [];
    persist({ ...dataRef.current, bodyHistory: currentBody.filter((item) => item.id !== entryId) });
  };

  const handleClearBodyHistory = () => persist({ ...dataRef.current, bodyHistory: [] });

  const startRest = (sec) => {
    const parsed = parseInt(String(sec ?? '').replace(/\D/g, ''), 10);
    const safe = Number.isFinite(parsed) && parsed > 0 ? Math.min(3600, parsed) : defaultRestSeconds;
    setRestTotal(safe);
    setRestSeconds(safe);
  };

  const resetToHome = () => {
    setActiveWorkout(null);
    setRestSeconds(null);
    setActiveTab('treinos');
  };

  if (!ready) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.errBox}>
          <Text style={styles.errTitle}>{loadError ? 'Atenção aos seus dados' : 'Carregando ForjaFit…'}</Text>
          {!!loadError && <>
            <Text style={styles.errMsg}>{loadError}</Text>
            <TouchableOpacity style={styles.errBtn} onPress={syncFromStorage}><Text style={styles.errBtnText}>TENTAR NOVAMENTE</Text></TouchableOpacity>
          </>}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <ErrorBoundary onReset={resetToHome}>
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
        <View style={styles.body}>
          {activeWorkout ? (
            activeWorkout.type === 'cardio' ? (
              <GpsCardioScreen
                key={activeWorkout.id || 'active-cardio'}
                workout={activeWorkout}
                userWeightKg={appData?.bodyProfile?.weightKg || 78}
                onFinish={handleFinishWorkout}
                onCancel={() => { setActiveWorkout(null); setRestSeconds(null); }}
              />
            ) : (
              <WorkoutScreen
                key={activeWorkout.id || 'active-workout'}
                workout={activeWorkout}
                defaultRestSeconds={defaultRestSeconds}
                onChangeDefaultRest={handleSetDefaultRest}
                onFinish={handleFinishWorkout}
                onCancel={() => { setActiveWorkout(null); setRestSeconds(null); }}
                onStartRest={startRest}
              />
            )
          ) : (
            <>
              <View style={styles.accountWrap}>
                <View style={styles.accountBar}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.accountLabel}>BACKUP DOS TREINOS</Text>
                    <Text style={[styles.accountEmail, (autoError || localError) && {color: COLORS.amber}]} numberOfLines={2}>
                      {localError ? 'Dados ainda não salvos' : autoError ? 'Verificar backup automático' : autoConfig ? 'Cópia automática ativa' : 'Fichas, histórico, rotas e medidas'}
                    </Text>
                  </View>
                  <TouchableOpacity style={styles.loginBtn} onPress={() => setBackupOpen(true)}>
                    <Text style={styles.loginText}>Backup</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {activeTab === 'treinos' && (
                <HomeScreen
                  workouts={appData?.workouts || INITIAL_DATA.workouts}
                  history={appData?.history || []}
                  onStartWorkout={(w) => { if (w && typeof w === 'object') setActiveWorkout(w); }}
                  onOpenNewWorkout={() => { setAutoOpenNewSheet(true); setActiveTab('fichas'); }}
                />
              )}
              {activeTab === 'evolucao' && (
                <EvolutionScreen
                  history={appData?.history || []}
                  onDeleteSession={handleDeleteSession}
                  onClearMonthHistory={handleClearMonthHistory}
                />
              )}
              {activeTab === 'fichas' && (
                <SheetsScreen
                  appData={appData}
                  onUpdateWorkouts={(workouts) => persist({ ...dataRef.current, workouts })}
                  onOpenBackup={() => setBackupOpen(true)}
                  autoOpenNew={autoOpenNewSheet}
                  onConsumeAutoOpen={() => setAutoOpenNewSheet(false)}
                />
              )}
              {activeTab === 'corpo' && (
                <BodyScreen
                  profile={appData?.bodyProfile || INITIAL_DATA.bodyProfile}
                  history={appData?.bodyHistory || []}
                  onSaveMonthlyRecord={handleSaveBodyMonth}
                  onDeleteRecord={handleDeleteBodyRecord}
                  onClearHistory={handleClearBodyHistory}
                />
              )}
            </>
          )}
        </View>

        {restSeconds !== null && typeof RestBar === 'function' && (
          <RestBar
            secondsLeft={restSeconds}
            totalSeconds={restTotal}
            onSetSeconds={(sec) => {
              const parsed = parseInt(String(sec ?? '').replace(/\D/g, ''), 10);
              if (!Number.isFinite(parsed) || parsed <= 0) return;
              const safe = Math.min(3600, parsed);
              setRestTotal(safe);
              setRestSeconds(safe);
              persist({ ...dataRef.current, defaultRestSeconds: safe });
            }}
            onDismiss={() => setRestSeconds(null)}
            onTick={() => setRestSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0))}
          />
        )}

        {!activeWorkout && (
          <View style={styles.tabBar}>
            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('treinos')}>
              <ZapIcon size={20} color={activeTab === 'treinos' ? COLORS.orange : COLORS.textMuted} />
              <Text style={[styles.tabText, activeTab === 'treinos' && styles.tabTextActive]}>Treinos</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('evolucao')}>
              <ChartIcon size={20} color={activeTab === 'evolucao' ? COLORS.orange : COLORS.textMuted} />
              <Text style={[styles.tabText, activeTab === 'evolucao' && styles.tabTextActive]}>Evolução</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('fichas')}>
              <FileIcon size={20} color={activeTab === 'fichas' ? COLORS.orange : COLORS.textMuted} />
              <Text style={[styles.tabText, activeTab === 'fichas' && styles.tabTextActive]}>Fichas</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('corpo')}>
              <UserIcon size={20} color={activeTab === 'corpo' ? COLORS.orange : COLORS.textMuted} />
              <Text style={[styles.tabText, activeTab === 'corpo' && styles.tabTextActive]}>Corpo</Text>
            </TouchableOpacity>
          </View>
        )}
        {backupOpen && <BackupPanel
          visible={backupOpen}
          onClose={() => setBackupOpen(false)}
          getData={() => dataRef.current}
          awaitPending={() => persistQueue.current.catch(() => {})}
          onRestore={handleRestore}
          onRetryLocal={() => persist(dataRef.current)}
          localError={localError}
          autoConfig={autoConfig}
          autoError={autoError}
          onAutoConfig={setAutoConfig}
          onAutoError={setAutoError}
        />}
      </SafeAreaView>
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { flex: 1 },
  accountWrap: { paddingHorizontal: 14, paddingTop: 10 },
  accountBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  accountLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  accountEmail: { color: COLORS.text, fontSize: 12, fontWeight: '800', marginTop: 1 },
  loginBtn: {
    backgroundColor: COLORS.orange,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  loginText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  tabBar: { flexDirection: 'row', backgroundColor: COLORS.card, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8 },
  tabItem: { flex: 1, alignItems: 'center', gap: 3 },
  tabText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '600' },
  tabTextActive: { color: COLORS.orange, fontWeight: '800' },
  errBox: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errTitle: { color: COLORS.orange, fontSize: 18, fontWeight: '800', marginBottom: 8 },
  errMsg: { color: COLORS.textSecondary, fontSize: 13, textAlign: 'center', marginBottom: 20 },
  errBtn: { backgroundColor: COLORS.orange, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 10 },
  errBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
