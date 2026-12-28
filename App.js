import React, { useState, useEffect, useCallback, useRef, Component } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, StatusBar, SafeAreaView, ScrollView, Alert, AppState,
} from 'react-native';
import * as Icons from 'lucide-react-native';
import { ThemeContext,paletteFor } from './Theme';
import RpgScreen from './RpgScreen';
import ManualCardio from './ManualCardio';
import { rpgStats } from './rpg';
import {recoverGpsDraft,discardGps} from './gpsTracking';
import {getDriveConfig,syncDriveBackup} from './googleDriveAuth';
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
    const { styles }=this.props;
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
  const COLORS=paletteFor(appData.theme),styles=React.useMemo(()=>makeStyles(COLORS),[COLORS]);
  const [manualCardio,setManualCardio]=useState(false);
  const [driveConfig,setDriveConfig]=useState(null),[driveError,setDriveError]=useState('');
  const [activeTab, setActiveTab] = useState('treinos');
  const [activeWorkout, setActiveWorkout] = useState(null);
  const [autoOpenNewSheet, setAutoOpenNewSheet] = useState(false);
  const [restSeconds, setRestSeconds] = useState(null);
  const [restTotal, setRestTotal] = useState(60);
  const [restInstance,setRestInstance]=useState(0);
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
      try{setDriveConfig(await getDriveConfig());}catch(e){setDriveError('Não foi possível carregar a conta Google.');}
      try {const gps=await recoverGpsDraft();if(gps){if(next.history.some(h=>h.id===gps.id)){await discardGps();}else setActiveWorkout({...gps.workout,id:gps.workout?.id||'cardio-gps',type:'cardio'});}}catch(e){Alert.alert('Atividade GPS','Não foi possível recuperar o registro anterior. Abra Cardio para tentar novamente.');}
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

  const updateDrive=(snapshot)=>{
    // Network backups never block local saves. Authorization is rechecked for every upload.
    syncDriveBackup(snapshot).then(c=>{setDriveConfig(c);setDriveError('');}).catch(e=>setDriveError(e.message||'Backup Google pendente.'));
  };
  useEffect(()=>{
    if(!ready||!driveConfig?.enabled)return;
    const resume=()=>persistQueue.current.catch(()=>false).then(ok=>{if(ok!==false&&!localError)updateDrive(dataRef.current);});
    const sub=AppState.addEventListener('change',state=>{if(state==='active')resume();});
    resume();return()=>sub.remove();
  },[ready,driveConfig?.enabled,localError]);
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
      updateDrive(nextData);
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
    updateDrive(nextData);
    await updateAuto(nextData);
  };

  const defaultRestSeconds = Number(appData?.defaultRestSeconds) || 60;

  const handleSetDefaultRest = (sec) => {
    const parsed = parseInt(String(sec ?? '').replace(/\D/g, ''), 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const safe = Math.max(1, Math.min(3600, parsed));
    if(dataRef.current.defaultRestSeconds!==safe)persist({ ...dataRef.current, defaultRestSeconds: safe });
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

  const handleFinishWorkout = async (sessionRecord) => {
    const current=dataRef.current;
    const already=current.history.some(x=>x.id===sessionRecord.id);
    const previous=rpgStats(current);
    const next=already?current:{...current,workouts:sessionRecord.type==='cardio'?current.workouts:rotateWorkoutsQueue(current.workouts,sessionRecord,activeWorkout),history:[sessionRecord,...current.history]};
    const nextStats=rpgStats(next);
    const gps=sessionRecord.source==='gps';
    const ok=await persist(next);
    if(gps&&!ok)return false; // keep the persistent draft and enable retry
    if(gps&&ok){try{await discardGps();}catch(e){Alert.alert('Atividade salva','Histórico gravado, mas o rascunho não foi limpo. Ao reabrir, ele será reconhecido pelo ID.');}}
    setActiveWorkout(null);setRestSeconds(null);setActiveTab('evolucao');setManualCardio(false);
    const delta=nextStats.total-previous.total;
    if(ok&&delta>0)Alert.alert(nextStats.lv>previous.lv?'Novo nível!':'Forja RPG','+'+delta+' XP • Nível '+nextStats.lv+(nextStats.lv>previous.lv?' — Parabéns!':''));
    return ok;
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
    const {id,timestamp,monthLabel,date,bmi,...measurements}=record;
    const nextProfile={...(dataRef.current?.bodyProfile||{}),...Object.fromEntries(Object.entries(measurements).filter(([,v])=>v!=null))};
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
    setRestInstance(v=>v+1);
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
    <ThemeContext.Provider value={COLORS}><ErrorBoundary onReset={resetToHome} styles={styles}>
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle={appData.theme==='light'?'dark-content':'light-content'} backgroundColor={COLORS.bg} />
        <View style={styles.body}>
          {activeWorkout ? (
            activeWorkout.type === 'cardio' ? (
              <GpsCardioScreen
                key={activeWorkout.id || 'active-cardio'}
                workout={activeWorkout}
                userWeightKg={appData?.bodyProfile?.weightKg}
                onFinish={handleFinishWorkout}
                onCancel={() => { setActiveWorkout(null); setRestSeconds(null); }}
              />
            ) : (
              <WorkoutScreen
                key={activeWorkout.id || 'active-workout'}
                workout={activeWorkout}
                userWeightKg={appData?.bodyProfile?.weightKg}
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
                    <Text style={[styles.accountEmail, (autoError || localError || driveError) && {color: COLORS.amber}]} numberOfLines={2}>
                      {localError ? 'Dados ainda não salvos' : (autoError||driveError) ? 'Verificar backup automático' : driveConfig?.enabled?'Backup Google ativo':autoConfig ? 'Cópia automática ativa' : 'Fichas, histórico, rotas e medidas'}
                    </Text>
                  </View>
                  <TouchableOpacity accessibilityLabel="Alternar tema" style={styles.themeBtn} onPress={()=>persist({...dataRef.current,theme:appData.theme==='light'?'dark':'light'})}>{appData.theme==='light'?<Icons.Moon color={COLORS.text} size={20}/>:<Icons.Sun color={COLORS.text} size={20}/>}</TouchableOpacity>
                  <TouchableOpacity style={styles.loginBtn} onPress={() => setBackupOpen(true)}>
                    <Text style={styles.loginText}>Backup</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {activeTab === 'treinos' && (
                <HomeScreen
                  workouts={appData?.workouts || INITIAL_DATA.workouts}
                  history={appData?.history || []}
                  rpgData={appData}
                  onOpenRpg={()=>setActiveTab('rpg')}
                  onManualCardio={()=>setManualCardio(true)}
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
              {activeTab==='rpg' && <RpgScreen data={appData} onSaveGoals={(goal,cardioGoal)=>persist({...dataRef.current,goal,cardioGoal})}/>}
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
            key={restInstance}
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
            onTick={seconds => setRestSeconds(seconds)}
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
            <TouchableOpacity style={styles.tabItem} onPress={()=>setActiveTab('rpg')}><Icons.Trophy size={20} color={activeTab==='rpg'?COLORS.orange:COLORS.textMuted}/><Text style={[styles.tabText, activeTab==='rpg'&&styles.tabTextActive]}>RPG</Text></TouchableOpacity>
            <TouchableOpacity style={styles.tabItem} onPress={() => setActiveTab('corpo')}>
              <UserIcon size={20} color={activeTab === 'corpo' ? COLORS.orange : COLORS.textMuted} />
              <Text style={[styles.tabText, activeTab === 'corpo' && styles.tabTextActive]}>Corpo</Text>
            </TouchableOpacity>
          </View>
        )}
        {manualCardio&&<ManualCardio onClose={()=>setManualCardio(false)} onSave={handleFinishWorkout}/>}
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
          driveConfig={driveConfig} driveError={driveError} onDriveConfig={setDriveConfig} onDriveError={setDriveError}
        />}
      </SafeAreaView>
    </ErrorBoundary></ThemeContext.Provider>
  );
}

const makeStyles = COLORS => StyleSheet.create({
  themeBtn:{padding:7,borderRadius:8,borderColor:COLORS.borderLight,borderWidth:1},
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
