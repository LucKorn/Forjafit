import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Modal,
  StyleSheet,
  Alert,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as Icons from 'lucide-react-native';
import { COLORS } from './colors';

const TrashIcon = Icons.Trash2 || View;
const MapIcon = Icons.MapPin || Icons.Navigation || View;
const DumbbellIcon = Icons.Dumbbell || View;
const LayersIcon = Icons.Layers || View;
const XIcon = Icons.X || View;

const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const formatHMS = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const extractRouteCoords = (session) => {
  const candidates = [
    session?.routeCoords,
    session?.route,
    session?.coords,
    session?.points,
    session?.path,
  ];

  for (const raw of candidates) {
    let parsed = raw;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch (e) {
        parsed = null;
      }
    }
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed
        .map((p) => {
          const lat = Number(p?.latitude ?? p?.lat);
          const lng = Number(p?.longitude ?? p?.lng ?? p?.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return { ...p, latitude: lat, longitude: lng };
        })
        .filter(Boolean);
    }
  }
  return [];
};

const buildHistoryMapHtml = (coords = [], satellite = true) => {
  const list = Array.isArray(coords) ? coords : [];
  const tileUrl = satellite
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  if (!list.length) {
    return `<!DOCTYPE html><html><body style="margin:0;background:#0b0f17;color:#9ca3af;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;">Sem coordenadas GPS salvas nesta sessão</body></html>`;
  }
  const last = list[list.length - 1];
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><style>html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#0b0f17}.leaflet-control-attribution,.leaflet-control-zoom{display:none}</style></head><body><div id="map"></div><script>const coords=${JSON.stringify(list)};const map=L.map('map',{zoomControl:false}).setView([${last.latitude},${last.longitude}],16);L.tileLayer('${tileUrl}',{maxZoom:19}).addTo(map);const ll=coords.map(p=>[p.latitude,p.longitude]);L.circleMarker(ll[0],{radius:7,color:'#fff',fillColor:'#22c55e',fillOpacity:1}).addTo(map);if(ll.length>1){const poly=L.polyline(ll,{color:'#f97316',weight:5}).addTo(map);map.fitBounds(poly.getBounds(),{padding:[48,48]});}else{L.circleMarker(ll[0],{radius:7,color:'#fff',fillColor:'#f97316',fillOpacity:1}).addTo(map);}</script></body></html>`;
};

function BarChartCard({ title, subtitle, bars, accentColor = COLORS.orange, unit = '' }) {
  const safeBars = Array.isArray(bars) ? bars : [];
  const maxVal = Math.max(1, ...safeBars.map((b) => Number(b.value) || 0));

  return (
    <View style={styles.chartCard}>
      <View style={styles.chartHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.chartTitle}>{title}</Text>
          {subtitle ? <Text style={styles.chartSub}>{subtitle}</Text> : null}
        </View>
        <Text style={[styles.chartMax, { color: accentColor }]}>
          Máx: {maxVal.toFixed(unit === ' km' ? 2 : 0).replace('.', ',')}
          {unit}
        </Text>
      </View>

      {safeBars.length === 0 ? (
        <Text style={styles.emptyChartText}>Sem dados suficientes para o gráfico.</Text>
      ) : (
        <View style={styles.barsRow}>
          {safeBars.map((bar, idx) => {
            const val = Number(bar.value) || 0;
            const pct = val > 0 ? Math.max(10, Math.round((val / maxVal) * 100)) : 4;
            return (
              <View key={bar.key || `${idx}`} style={styles.barCol}>
                <Text style={styles.barVal} numberOfLines={1}>
                  {val > 0 ? (unit === ' km' ? val.toFixed(1).replace('.', ',') : Math.round(val)) : ''}
                </Text>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${pct}%`,
                        backgroundColor: val > 0 ? accentColor : 'rgba(255,255,255,0.08)',
                      },
                    ]}
                  />
                </View>
                <Text style={styles.barLabel} numberOfLines={1}>
                  {bar.label}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

export default function EvolutionScreen({
  history = [],
  onDeleteSession,
  onClearMonthHistory,
}) {
  const [selectedSession, setSelectedSession] = useState(null);
  const [satellite, setSatellite] = useState(true);
  const [showSplits, setShowSplits] = useState(false);
  const [selectedMonthKey, setSelectedMonthKey] = useState('all');

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const items = useMemo(
    () =>
      (Array.isArray(history) ? history : [])
        .slice()
        .sort((a, b) => (Number(b?.timestamp) || 0) - (Number(a?.timestamp) || 0)),
    [history]
  );

  const monthOptions = useMemo(() => {
    const map = new Map();
    items.forEach((it) => {
      const ts = Number(it?.timestamp) || 0;
      if (!ts) return;
      const d = new Date(ts);
      const y = d.getFullYear();
      const m = d.getMonth();
      const key = `${y}-${m}`;
      if (!map.has(key)) {
        map.set(key, { key, label: `${MONTHS[m]}/${String(y).slice(-2)}`, year: y, month: m });
      }
    });
    return Array.from(map.values()).sort((a, b) => (b.year - a.year) || (b.month - a.month));
  }, [items]);

  const filteredItems = useMemo(() => {
    if (selectedMonthKey === 'all') return items;
    const [yStr, mStr] = selectedMonthKey.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    return items.filter((it) => {
      const d = new Date(it?.timestamp || 0);
      return d.getFullYear() === y && d.getMonth() === m;
    });
  }, [items, selectedMonthKey]);

  const monthItems = useMemo(
    () =>
      items.filter((item) => {
        const d = new Date(item?.timestamp || 0);
        return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      }),
    [items, currentMonth, currentYear]
  );

  const totalCardioKm = useMemo(
    () =>
      filteredItems
        .filter((i) => i?.type === 'cardio')
        .reduce((acc, i) => acc + (Number(i?.distanceKm) || 0), 0),
    [filteredItems]
  );

  const totalStrengthKg = useMemo(
    () =>
      filteredItems
        .filter((i) => i?.type !== 'cardio')
        .reduce((acc, i) => acc + (Number(i?.volumeKg) || 0), 0),
    [filteredItems]
  );

  const volumeBars = useMemo(() => {
    const strength = filteredItems.filter((i) => i?.type !== 'cardio').slice(0, 7).reverse();
    return strength.map((s, idx) => ({
      key: s?.id || `vol-${idx}`,
      label: s?.dateLabel || `#${idx + 1}`,
      value: Number(s?.volumeKg) || 0,
    }));
  }, [filteredItems]);

  const cardioBars = useMemo(() => {
    const cardio = filteredItems.filter((i) => i?.type === 'cardio').slice(0, 7).reverse();
    return cardio.map((s, idx) => ({
      key: s?.id || `km-${idx}`,
      label: s?.dateLabel || `#${idx + 1}`,
      value: Number(s?.distanceKm) || 0,
    }));
  }, [filteredItems]);

  const monthlyFrequencyBars = useMemo(() => {
    const out = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const ref = new Date(currentYear, currentMonth - offset, 1);
      const m = ref.getMonth();
      const y = ref.getFullYear();
      const count = items.filter((it) => {
        const d = new Date(it?.timestamp || 0);
        return d.getMonth() === m && d.getFullYear() === y;
      }).length;
      out.push({
        key: `${y}-${m}`,
        label: MONTHS[m],
        value: count,
      });
    }
    return out;
  }, [items, currentMonth, currentYear]);

  const confirmDelete = (session) => {
    Alert.alert('Excluir registro', `Remover "${session?.workoutName || 'Treino'}" do histórico?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () => {
          if (selectedSession?.id === session?.id) setSelectedSession(null);
          onDeleteSession?.(session?.id);
        },
      },
    ]);
  };

  const confirmClearMonth = () => {
    Alert.alert('Limpar mês atual', 'Remover todas as sessões deste mês?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Limpar',
        style: 'destructive',
        onPress: () => {
          setSelectedSession(null);
          onClearMonthHistory?.(currentMonth, currentYear);
        },
      },
    ]);
  };

  const elevationBars = useMemo(() => {
    const pts = Array.isArray(selectedSession?.elevationPoints) ? selectedSession.elevationPoints : [];
    if (!pts.length) {
      const minE = Number(selectedSession?.elevationGain) || 44;
      return { minE, maxE: minE, bars: [50, 50, 50, 50] };
    }
    const minE = Math.min(...pts);
    const maxE = Math.max(...pts);
    const span = Math.max(1, maxE - minE);
    const sampled = pts.length > 36 ? pts.filter((_, i) => i % Math.ceil(pts.length / 36) === 0) : pts;
    return {
      minE: Math.round(minE),
      maxE: Math.round(maxE),
      bars: sampled.map((v) => Math.max(14, Math.round(((v - minE) / span) * 100))),
    };
  }, [selectedSession]);

  const selectedCoords = useMemo(
    () => extractRouteCoords(selectedSession),
    [selectedSession]
  );

  const closeModal = () => {
    setShowSplits(false);
    setSelectedSession(null);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.eyebrow}>Histórico & Métricas</Text>
          <Text style={styles.title}>Evolução</Text>
        </View>
        {monthItems.length > 0 && (
          <TouchableOpacity style={styles.clearBtn} onPress={confirmClearMonth}>
            <Text style={styles.clearBtnText}>Limpar mês</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Sessões</Text>
          <Text style={styles.summaryValue}>{filteredItems.length}</Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Cardio total</Text>
          <Text style={[styles.summaryValue, { color: COLORS.orange }]}>
            {totalCardioKm.toFixed(2).replace('.', ',')} km
          </Text>
        </View>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Volume</Text>
          <Text style={[styles.summaryValue, { color: '#38bdf8' }]}>{totalStrengthKg} kg</Text>
        </View>
      </View>

      <BarChartCard
        title="Volume de musculação"
        subtitle="Últimas 7 sessões (kg)"
        bars={volumeBars}
        accentColor="#38bdf8"
        unit=" kg"
      />

      <BarChartCard
        title="Distância de cardio / GPS"
        subtitle="Últimas 7 sessões (km)"
        bars={cardioBars}
        accentColor={COLORS.orange}
        unit=" km"
      />

      <BarChartCard
        title="Frequência mensal"
        subtitle="Treinos concluídos nos últimos 6 meses"
        bars={monthlyFrequencyBars}
        accentColor="#22c55e"
        unit=""
      />

      <Text style={styles.sectionTitle}>SESSÕES REGISTRADAS</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.monthFilterScroll}
        contentContainerStyle={styles.monthFilterRow}
      >
        <TouchableOpacity
          style={[styles.monthChip, selectedMonthKey === 'all' && styles.monthChipActive]}
          onPress={() => setSelectedMonthKey('all')}
        >
          <Text style={[styles.monthChipText, selectedMonthKey === 'all' && styles.monthChipTextActive]}>
            Todos os meses
          </Text>
        </TouchableOpacity>
        {monthOptions.map((opt) => {
          const active = selectedMonthKey === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.monthChip, active && styles.monthChipActive]}
              onPress={() => setSelectedMonthKey(opt.key)}
            >
              <Text style={[styles.monthChipText, active && styles.monthChipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filteredItems.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>Nenhum treino registrado neste período.</Text>
        </View>
      ) : (
        filteredItems.map((session, idx) => {
          const isCardio = session?.type === 'cardio';
          const routeCount = extractRouteCoords(session).length;
          return (
            <TouchableOpacity
              key={session?.id || `hist-${idx}`}
              style={[styles.sessionCard, isCardio && styles.cardioCard]}
              onPress={() => {
                setShowSplits(false);
                setSelectedSession(session);
              }}
              activeOpacity={0.85}
            >
              <View style={[styles.iconBox, isCardio ? styles.iconCardio : styles.iconStrength]}>
                {isCardio ? (
                  <MapIcon size={18} color={COLORS.orange} />
                ) : (
                  <DumbbellIcon size={18} color="#38bdf8" />
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.sessionTitle}>{session?.workoutName || 'Treino'}</Text>
                <Text style={styles.sessionMeta}>
                  {session?.dateLabel || ''} •{' '}
                  {isCardio
                    ? `${Number(session?.distanceKm || 0).toFixed(2).replace('.', ',')} km • ${session?.avgPace || '--:-- /km'}`
                    : `${session?.volumeKg || 0} kg • ${session?.durationMin || 0} min`}
                </Text>
                <Text style={styles.tapHint}>
                  {isCardio
                    ? routeCount > 0
                      ? `Toque para abrir rota em tela cheia (${routeCount} pts)`
                      : 'Toque para abrir detalhes do cardio'
                    : 'Toque para ver detalhes da sessão'}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={(e) => {
                  e.stopPropagation?.();
                  confirmDelete(session);
                }}
              >
                <TrashIcon size={16} color="#f87171" />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })
      )}

      <Modal
        visible={Boolean(selectedSession)}
        animationType="fade"
        onRequestClose={closeModal}
      >
        {selectedSession?.type === 'cardio' ? (
          <View style={styles.fullMapContainer}>
            <WebView
              originWhitelist={['*']}
              source={{ html: buildHistoryMapHtml(selectedCoords, satellite) }}
              style={StyleSheet.absoluteFillObject}
              javaScriptEnabled
              domStorageEnabled
            />

            <View style={styles.topOverlay} pointerEvents="box-none">
              <TouchableOpacity style={styles.glassBtn} onPress={closeModal}>
                <XIcon size={18} color="#fff" />
                <Text style={styles.glassBtnText}>Fechar</Text>
              </TouchableOpacity>

              <View style={styles.glassTitlePill}>
                <Text style={styles.glassTitle} numberOfLines={1}>
                  {selectedSession?.workoutName || 'Cardio'}
                </Text>
                <Text style={styles.glassSub}>{selectedSession?.dateLabel || ''}</Text>
              </View>

              <TouchableOpacity style={styles.glassBtn} onPress={() => setSatellite((s) => !s)}>
                <LayersIcon size={15} color="#fff" />
                <Text style={styles.glassBtnText}>{satellite ? 'Ruas' : 'Satélite'}</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.bottomOverlay} pointerEvents="box-none">
              <View style={styles.statsGrid}>
                <View style={styles.glassCard}>
                  <Text style={styles.metricLabel}>Distância</Text>
                  <Text style={[styles.metricValue, { color: COLORS.orange }]}>
                    {Number(selectedSession?.distanceKm || 0).toFixed(2).replace('.', ',')} km
                  </Text>
                </View>
                <View style={styles.glassCard}>
                  <Text style={styles.metricLabel}>Tempo ativo</Text>
                  <Text style={styles.metricValue}>
                    {selectedSession?.elapsedSec
                      ? formatHMS(selectedSession.elapsedSec)
                      : `${selectedSession?.durationMin || 0} min`}
                  </Text>
                </View>
                <View style={styles.glassCard}>
                  <Text style={styles.metricLabel}>Pace médio</Text>
                  <Text style={styles.metricValue}>{selectedSession?.avgPace || '--:-- /km'}</Text>
                </View>
                <View style={styles.glassCard}>
                  <Text style={styles.metricLabel}>Elevação</Text>
                  <Text style={[styles.metricValue, { color: '#4ade80' }]}>
                    +{selectedSession?.elevationGain || 0} / -{selectedSession?.elevationLoss || 0}m
                  </Text>
                </View>
                <View style={styles.glassCard}>
                  <Text style={styles.metricLabel}>Calorias</Text>
                  <Text style={[styles.metricValue, { color: COLORS.orange }]}>
                    {selectedSession?.caloriesActive || 0} / {selectedSession?.caloriesTotal || 0} kcal
                  </Text>
                </View>
                <View style={styles.glassCard}>
                  <Text style={styles.metricLabel}>Pontos GPS</Text>
                  <Text style={styles.metricValue}>{selectedCoords.length}</Text>
                </View>
              </View>

              <View style={styles.glassPanel}>
                <View style={styles.elevHeader}>
                  <Text style={styles.panelTitle}>Elevação</Text>
                  <Text style={styles.elevBounds}>
                    {elevationBars.minE}m – {elevationBars.maxE}m
                  </Text>
                </View>
                <View style={styles.elevChart}>
                  {elevationBars.bars.map((pct, i) => (
                    <View key={i} style={[styles.elevBar, { height: `${pct}%` }]} />
                  ))}
                </View>
              </View>

              {showSplits && (
                <View style={styles.glassPanel}>
                  <Text style={styles.panelTitle}>Parciais por km</Text>
                  <ScrollView style={{ maxHeight: 110 }}>
                    {!Array.isArray(selectedSession?.splits) || selectedSession.splits.length === 0 ? (
                      <Text style={styles.emptySplits}>Sem parciais de 1 km registradas.</Text>
                    ) : (
                      selectedSession.splits.map((sp) => (
                        <View key={`sp-${sp.km}`} style={styles.splitRow}>
                          <Text style={styles.splitText}>Km {sp.km}</Text>
                          <Text style={styles.splitText}>{formatHMS(sp.timeSec)}</Text>
                          <Text style={styles.splitText}>{sp.paceStr}</Text>
                        </View>
                      ))
                    )}
                  </ScrollView>
                </View>
              )}

              <View style={styles.actionsRow}>
                <TouchableOpacity style={styles.glassBtn} onPress={() => setShowSplits((v) => !v)}>
                  <Text style={styles.glassBtnText}>{showSplits ? 'Ocultar km' : 'Parciais'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.primaryBtn} onPress={closeModal}>
                  <Text style={styles.primaryBtnText}>Voltar ao histórico</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.strengthModalWrap}>
            <View style={styles.glassPanel}>
              <Text style={styles.sessionTitle}>{selectedSession?.workoutName || 'Treino'}</Text>
              <Text style={styles.sessionMeta}>
                {selectedSession?.dateLabel || ''} • Volume: {selectedSession?.volumeKg || 0} kg • Duração:{' '}
                {selectedSession?.durationMin || 0} min
              </Text>
              <TouchableOpacity style={[styles.primaryBtn, { marginTop: 14 }]} onPress={closeModal}>
                <Text style={styles.primaryBtnText}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, paddingBottom: 36 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  eyebrow: { color: COLORS.textMuted, fontSize: 12, fontWeight: '700' },
  title: { color: COLORS.text, fontSize: 26, fontWeight: '900' },
  clearBtn: {
    backgroundColor: 'rgba(239,68,68,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.4)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  clearBtnText: { color: '#fca5a5', fontSize: 12, fontWeight: '800' },
  summaryRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12,
  },
  summaryLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  summaryValue: { color: COLORS.text, fontSize: 16, fontWeight: '900', marginTop: 4 },
  chartCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 8,
  },
  chartTitle: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  chartSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  chartMax: { fontSize: 12, fontWeight: '800' },
  emptyChartText: { color: COLORS.textSecondary, fontSize: 12, paddingVertical: 10 },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    height: 112,
  },
  barCol: { flex: 1, alignItems: 'center', height: '100%', justifyContent: 'flex-end' },
  barVal: { color: COLORS.textSecondary, fontSize: 9, fontWeight: '700', marginBottom: 3 },
  barTrack: {
    width: '100%',
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 6,
    overflow: 'hidden',
  },
  barFill: { width: '100%', borderRadius: 6 },
  barLabel: { color: COLORS.textMuted, fontSize: 9, fontWeight: '700', marginTop: 4 },
  sectionTitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 4,
    marginBottom: 8,
  },
  monthFilterScroll: { marginBottom: 10 },
  monthFilterRow: { flexDirection: 'row', gap: 8, paddingRight: 8 },
  monthChip: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  monthChipActive: {
    backgroundColor: 'rgba(249,115,22,0.18)',
    borderColor: COLORS.orange,
  },
  monthChipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  monthChipTextActive: { color: COLORS.orange, fontWeight: '800' },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
  },
  emptyText: { color: COLORS.textSecondary, fontSize: 13 },
  sessionCard: {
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
  cardioCard: { borderColor: 'rgba(249,115,22,0.45)' },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  iconCardio: { backgroundColor: 'rgba(249,115,22,0.16)' },
  iconStrength: { backgroundColor: 'rgba(56,189,248,0.16)' },
  sessionTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  sessionMeta: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  tapHint: { color: COLORS.orange, fontSize: 11, fontWeight: '700', marginTop: 4 },
  deleteBtn: { padding: 8 },
  fullMapContainer: { flex: 1, backgroundColor: '#0b0f17' },
  topOverlay: {
    position: 'absolute',
    top: 16,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 16,
  },
  glassBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(11, 15, 23, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  glassBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  glassTitlePill: {
    flex: 1,
    backgroundColor: 'rgba(11, 15, 23, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    alignItems: 'center',
  },
  glassTitle: { color: '#fff', fontSize: 13, fontWeight: '900' },
  glassSub: { color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: '700' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6, marginBottom: 8 },
  glassCard: {
    width: '32%',
    backgroundColor: 'rgba(11, 15, 23, 0.55)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    padding: 8,
  },
  metricLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: '700' },
  metricValue: { color: '#fff', fontSize: 13, fontWeight: '900', marginTop: 2 },
  glassPanel: {
    backgroundColor: 'rgba(11, 15, 23, 0.55)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    padding: 10,
    marginBottom: 8,
  },
  elevHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  panelTitle: { color: '#fff', fontSize: 12, fontWeight: '800' },
  elevBounds: { color: 'rgba(255,255,255,0.78)', fontSize: 10, fontWeight: '700' },
  elevChart: { height: 42, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  elevBar: { flex: 1, backgroundColor: '#22c55e', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  splitText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  emptySplits: { color: 'rgba(255,255,255,0.75)', fontSize: 11, paddingVertical: 4 },
  actionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.orange,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '900' },
  strengthModalWrap: {
    flex: 1,
    backgroundColor: COLORS.bg,
    justifyContent: 'center',
    padding: 20,
  },
});
