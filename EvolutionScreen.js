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
const XIcon = Icons.X || View;

const formatHMS = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const buildHistoryMapHtml = (coords = []) => {
  const list = Array.isArray(coords) ? coords : [];
  if (!list.length) {
    return `<!DOCTYPE html><html><body style="margin:0;background:#0b0f17;color:#9ca3af;display:flex;align-items:center;justify-content:center;height:100vh;font-family:sans-serif;">Sem coordenadas GPS salvas nesta sessão</body></html>`;
  }
  const last = list[list.length - 1];
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><style>html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#0b0f17}.leaflet-control-attribution,.leaflet-control-zoom{display:none}</style></head><body><div id="map"></div><script>const coords=${JSON.stringify(list)};const map=L.map('map',{zoomControl:false}).setView([${last.latitude},${last.longitude}],15);L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19}).addTo(map);const ll=coords.map(p=>[p.latitude,p.longitude]);L.circleMarker(ll[0],{radius:7,color:'#fff',fillColor:'#22c55e',fillOpacity:1}).addTo(map);if(ll.length>1){const poly=L.polyline(ll,{color:'#f97316',weight:5}).addTo(map);map.fitBounds(poly.getBounds(),{padding:[32,32]});}else{L.circleMarker(ll[0],{radius:7,color:'#fff',fillColor:'#f97316',fillOpacity:1}).addTo(map);}</script></body></html>`;
};

export default function EvolutionScreen({
  history = [],
  onDeleteSession,
  onClearMonthHistory,
}) {
  const [selectedSession, setSelectedSession] = useState(null);

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const items = Array.isArray(history) ? history : [];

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
      items
        .filter((i) => i?.type === 'cardio')
        .reduce((acc, i) => acc + (Number(i?.distanceKm) || 0), 0),
    [items]
  );

  const totalStrengthKg = useMemo(
    () =>
      items
        .filter((i) => i?.type !== 'cardio')
        .reduce((acc, i) => acc + (Number(i?.volumeKg) || 0), 0),
    [items]
  );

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
    if (!pts.length) return null;
    const minE = Math.min(...pts);
    const maxE = Math.max(...pts);
    const span = Math.max(1, maxE - minE);
    const sampled = pts.length > 36 ? pts.filter((_, i) => i % Math.ceil(pts.length / 36) === 0) : pts;
    return {
      minE: Math.round(minE),
      maxE: Math.round(maxE),
      bars: sampled.map((v) => Math.max(12, Math.round(((v - minE) / span) * 100))),
    };
  }, [selectedSession]);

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
          <Text style={styles.summaryValue}>{items.length}</Text>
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

      {items.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>Nenhum treino registrado ainda.</Text>
        </View>
      ) : (
        items.map((session, idx) => {
          const isCardio = session?.type === 'cardio';
          const routeCount = Array.isArray(session?.routeCoords) ? session.routeCoords.length : 0;
          return (
            <TouchableOpacity
              key={session?.id || `hist-${idx}`}
              style={[styles.sessionCard, isCardio && styles.cardioCard]}
              onPress={() => setSelectedSession(session)}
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
                      ? `Toque para ver rota GPS (${routeCount} pts) e parciais`
                      : 'Toque para ver detalhes do cardio'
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
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedSession(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{selectedSession?.workoutName || 'Detalhes'}</Text>
                <Text style={styles.modalSub}>{selectedSession?.dateLabel || ''}</Text>
              </View>
              <TouchableOpacity style={styles.closeModalBtn} onPress={() => setSelectedSession(null)}>
                <XIcon size={18} color="#fff" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalBody}>
              {selectedSession?.type === 'cardio' ? (
                <>
                  <View style={styles.mapBox}>
                    <WebView
                      originWhitelist={['*']}
                      source={{ html: buildHistoryMapHtml(selectedSession?.routeCoords) }}
                      style={{ flex: 1 }}
                      javaScriptEnabled
                      domStorageEnabled
                    />
                  </View>

                  <View style={styles.statsGrid}>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Distância</Text>
                      <Text style={[styles.statVal, { color: COLORS.orange }]}>
                        {Number(selectedSession?.distanceKm || 0).toFixed(2).replace('.', ',')} km
                      </Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Tempo</Text>
                      <Text style={styles.statVal}>
                        {selectedSession?.elapsedSec
                          ? formatHMS(selectedSession.elapsedSec)
                          : `${selectedSession?.durationMin || 0} min`}
                      </Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Pace</Text>
                      <Text style={styles.statVal}>{selectedSession?.avgPace || '--:-- /km'}</Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Elevação</Text>
                      <Text style={[styles.statVal, { color: '#4ade80' }]}>
                        +{selectedSession?.elevationGain || 0} / -{selectedSession?.elevationLoss || 0}m
                      </Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Calorias</Text>
                      <Text style={[styles.statVal, { color: COLORS.orange }]}>
                        {selectedSession?.caloriesActive || 0} / {selectedSession?.caloriesTotal || 0} kcal
                      </Text>
                    </View>
                    <View style={styles.statBox}>
                      <Text style={styles.statLabel}>Pontos GPS</Text>
                      <Text style={styles.statVal}>
                        {Array.isArray(selectedSession?.routeCoords) ? selectedSession.routeCoords.length : 0}
                      </Text>
                    </View>
                  </View>

                  {elevationBars && (
                    <View style={styles.detailPanel}>
                      <Text style={styles.panelTitle}>
                        Elevação ({elevationBars.minE}m – {elevationBars.maxE}m)
                      </Text>
                      <View style={styles.elevChart}>
                        {elevationBars.bars.map((pct, i) => (
                          <View key={i} style={[styles.elevBar, { height: `${pct}%` }]} />
                        ))}
                      </View>
                    </View>
                  )}

                  {Array.isArray(selectedSession?.splits) && selectedSession.splits.length > 0 && (
                    <View style={styles.detailPanel}>
                      <Text style={styles.panelTitle}>Parciais por km</Text>
                      {selectedSession.splits.map((sp) => (
                        <View key={`sp-${sp.km}`} style={styles.splitRow}>
                          <Text style={styles.splitText}>Km {sp.km}</Text>
                          <Text style={styles.splitText}>{formatHMS(sp.timeSec)}</Text>
                          <Text style={styles.splitText}>{sp.paceStr}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <View style={styles.detailPanel}>
                  <Text style={styles.panelTitle}>Resumo da musculação</Text>
                  <Text style={styles.statVal}>Volume total: {selectedSession?.volumeKg || 0} kg</Text>
                  <Text style={styles.sessionMeta}>
                    Duração: {selectedSession?.durationMin || 0} min • Séries: {selectedSession?.completedSets || 0}
                  </Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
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
  summaryRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.78)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    maxHeight: '90%',
    backgroundColor: COLORS.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1.5,
    borderColor: COLORS.orange,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: { color: COLORS.text, fontSize: 18, fontWeight: '900' },
  modalSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  closeModalBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.cardElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 14, paddingBottom: 32 },
  mapBox: {
    height: 230,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 12,
    backgroundColor: '#0b0f17',
  },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8, marginBottom: 12 },
  statBox: {
    width: '32%',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 10,
  },
  statLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  statVal: { color: COLORS.text, fontSize: 13, fontWeight: '900', marginTop: 3 },
  detailPanel: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  panelTitle: { color: COLORS.text, fontSize: 13, fontWeight: '800', marginBottom: 8 },
  elevChart: { height: 56, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  elevBar: { flex: 1, backgroundColor: '#22c55e', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  splitText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
});
