import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import * as Icons from 'lucide-react-native';
import { useThemeStyles } from './Theme';
import {RpgSummary} from './RpgScreen';

const PlayIcon = Icons.Play || View;
const PlusIcon = Icons.Plus || View;
const MapPinIcon = Icons.MapPin || Icons.Navigation || View;
const FlameIcon = Icons.Flame || View;

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export default function HomeScreen({
  workouts = [],
  history = [],
  onStartWorkout,
  onOpenNewWorkout,
  rpgData,onOpenRpg,onManualCardio,
}) {
  const {colors:COLORS,styles}=useThemeStyles(makeStyles);
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const monthSessions = (Array.isArray(history) ? history : []).filter((item) => {
    const d = new Date(item?.timestamp || 0);
    return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
  });

  const strengthList = (Array.isArray(workouts) ? workouts : []).filter(
    (w) => w && w.type !== 'cardio'
  );
  const featuredWorkout = strengthList[0] || null;
  const otherWorkouts = strengthList.slice(1);
  const lastSession = Array.isArray(history) && history.length > 0 ? history[0] : null;

  const handleStartCardio = () => {
    const savedCardio = (Array.isArray(workouts) ? workouts : []).find(
      (w) => w && w.type === 'cardio'
    );
    onStartWorkout?.({
      id: savedCardio?.id || 'cardio-gps',
      code: savedCardio?.code || 'Cardio',
      name: savedCardio?.name || 'Caminhada / Corrida',
      type: 'cardio',
      targetDistanceKm: savedCardio?.targetDistanceKm || 6.5,
      exercises: [],
    });
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.dateLabel}>
            {WEEKDAYS[now.getDay()]}, {now.getDate()} de {MONTHS[currentMonth].replace('Jan', 'Janeiro').replace('Fev', 'Fevereiro').replace('Mar', 'Março').replace('Abr', 'Abril').replace('Mai', 'Maio').replace('Jun', 'Junho').replace('Jul', 'Julho').replace('Ago', 'Agosto').replace('Set', 'Setembro').replace('Out', 'Outubro').replace('Nov', 'Novembro').replace('Dez', 'Dezembro')}
          </Text>
          <View style={styles.brandRow}>
            <Text style={styles.brandForja}>Forja</Text>
            <Text style={styles.brandFit}>Fit</Text>
          </View>
        </View>
        <View style={styles.monthBadge}>
          <Text style={styles.monthBadgeTitle}>{MONTHS[currentMonth].toUpperCase()}</Text>
          <Text style={styles.monthBadgeValue}>{monthSessions.length} treinos</Text>
        </View>
      </View>

      {/* ATALHO DIRETO DE CARDIO / GPS NA TELA PRINCIPAL */}
      <TouchableOpacity style={styles.cardioBanner} onPress={handleStartCardio} activeOpacity={0.88}>
        <View style={styles.cardioIconBox}>
          <MapPinIcon size={22} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardioTag}>GPS • ROTA EM TELA CHEIA</Text>
          <Text style={styles.cardioTitle}>Iniciar Cardio / Caminhada</Text>
          <Text style={styles.cardioSub}>Mapa, pace, elevação e parciais por km</Text>
        </View>
        <View style={styles.cardioPlayBtn}>
          <PlayIcon size={16} color="#fff" />
        </View>
      </TouchableOpacity>

      <TouchableOpacity onPress={onManualCardio} style={{padding:10,borderColor:COLORS.borderLight,borderWidth:1,borderRadius:10,marginBottom:12,alignItems:'center'}}><Text style={{color:COLORS.text,fontWeight:'700'}}>+ Registrar cardio manual</Text></TouchableOpacity>
      {/* PRÓXIMO DA FILA (MUSCULAÇÃO) */}
      <View style={styles.queueHeader}>
        <Text style={styles.queueLabel}>● PRÓXIMO DA FILA</Text>
        <Text style={styles.queueHint}>Rotação automática</Text>
      </View>

      {featuredWorkout ? (
        <View style={styles.featuredCard}>
          <View style={styles.featuredBadge}>
            <Text style={styles.featuredBadgeText}>EM DESTAQUE</Text>
          </View>
          <Text style={styles.featuredTitle}>{featuredWorkout.name}</Text>
          <Text style={styles.featuredMeta}>
            {(featuredWorkout.exercises?.length || 0)} exercícios • ~40 min
          </Text>

          {(featuredWorkout.exercises || []).slice(0, 3).map((ex, i) => (
            <View key={ex.id || `${i}`} style={styles.exChip}>
              <Text style={styles.exChipText}>{ex.name || ex}</Text>
            </View>
          ))}

          <TouchableOpacity
            style={styles.startBtn}
            onPress={() => onStartWorkout?.(featuredWorkout)}
            activeOpacity={0.88}
          >
            <Text style={styles.startBtnText}>Iniciar Treino  →</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>Nenhuma ficha de musculação cadastrada.</Text>
        </View>
      )}

      {/* OUTROS TREINOS */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>OUTROS TREINOS</Text>
        <TouchableOpacity style={styles.newSheetBtn} onPress={onOpenNewWorkout}>
          <PlusIcon size={14} color={COLORS.orange} />
          <Text style={styles.newSheetBtnText}>Novo Treino</Text>
        </TouchableOpacity>
      </View>

      {otherWorkouts.map((w, idx) => (
        <TouchableOpacity
          key={w.id || `${idx}`}
          style={styles.otherCard}
          onPress={() => onStartWorkout?.(w)}
          activeOpacity={0.85}
        >
          <View style={styles.orderBox}>
            <Text style={styles.orderText}>{idx + 2}º</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.otherTitle}>{w.code || w.name}</Text>
            <Text style={styles.otherSub}>
              {(w.exercises?.length || 0)} exercícios • ~40 min
            </Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      ))}

      {/* ÚLTIMA SESSÃO */}
      {lastSession && (
        <View style={styles.lastSessionCard}>
          <FlameIcon size={18} color={COLORS.orange} />
          <View style={{ flex: 1 }}>
            <Text style={styles.lastLabel}>ÚLTIMA SESSÃO REGISTRADA</Text>
            <Text style={styles.lastValue}>
              {lastSession.workoutName || 'Treino'} • {lastSession.dateLabel || ''}
            </Text>
          </View>
          <Text style={styles.lastMetric}>
            {lastSession.type === 'cardio'
              ? `${Number(lastSession.distanceKm || 0).toFixed(2).replace('.', ',')} km`
              : `${lastSession.volumeKg || 0} kg`}
          </Text>
        </View>
      )}
      {!!rpgData&&<RpgSummary data={rpgData} onOpen={onOpenRpg}/>}
    </ScrollView>
  );
}

const makeStyles = COLORS => StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  dateLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  brandRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: 2 },
  brandForja: { color: COLORS.text, fontSize: 30, fontWeight: '900' },
  brandFit: { color: COLORS.orange, fontSize: 30, fontWeight: '900' },
  monthBadge: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  monthBadgeTitle: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800' },
  monthBadgeValue: { color: COLORS.orange, fontSize: 14, fontWeight: '900', marginTop: 2 },
  cardioBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.45)',
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
  },
  cardioIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(249,115,22,0.18)',
    borderWidth: 1,
    borderColor: COLORS.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardioTag: { color: COLORS.orange, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  cardioTitle: { color: COLORS.text, fontSize: 16, fontWeight: '900', marginTop: 1 },
  cardioSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  cardioPlayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  queueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  queueLabel: { color: COLORS.orange, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  queueHint: { color: COLORS.textMuted, fontSize: 12, fontWeight: '600' },
  featuredCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.orange,
    borderRadius: 18,
    padding: 18,
    marginBottom: 18,
  },
  featuredBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(249,115,22,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(249,115,22,0.4)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 10,
  },
  featuredBadgeText: { color: COLORS.orange, fontSize: 11, fontWeight: '900' },
  featuredTitle: { color: COLORS.text, fontSize: 22, fontWeight: '900' },
  featuredMeta: { color: COLORS.textSecondary, fontSize: 13, marginTop: 4, marginBottom: 12 },
  exChip: {
    backgroundColor: COLORS.cardElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
  },
  exChipText: { color: COLORS.text, fontSize: 13, fontWeight: '600' },
  startBtn: {
    backgroundColor: COLORS.orange,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
  },
  startBtnText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: { color: COLORS.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  newSheetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  newSheetBtnText: { color: COLORS.orange, fontSize: 12, fontWeight: '800' },
  otherCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  orderBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderText: { color: '#34d399', fontSize: 13, fontWeight: '900' },
  otherTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  otherSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  chevron: { color: COLORS.textMuted, fontSize: 22, fontWeight: '700' },
  lastSessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 14,
    marginTop: 6,
  },
  lastLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800' },
  lastValue: { color: COLORS.text, fontSize: 13, fontWeight: '800', marginTop: 2 },
  lastMetric: { color: '#38bdf8', fontSize: 15, fontWeight: '900' },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 16,
  },
  emptyText: { color: COLORS.textSecondary, fontSize: 13 },
});
