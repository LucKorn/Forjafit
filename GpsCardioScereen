import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert, Modal,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as Icons from 'lucide-react-native';
import { COLORS } from './colors';
import { triggerLightTap } from './feedback';

const BackIcon = Icons.ArrowLeft || View;
const PlayIcon = Icons.Play || View;
const PauseIcon = Icons.Pause || View;
const StopIcon = Icons.Square || View;
const LayersIcon = Icons.Layers || View;
const MaximizeIcon = Icons.Maximize2 || View;
const XIcon = Icons.X || View;

let KeepAwakeMod = null;
try { KeepAwakeMod = require('expo-keep-awake'); } catch (e) {}

let LocationMod = null;
try { LocationMod = require('expo-location'); } catch (e) {}

const haversineMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const a =
    Math.sin(toRad(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(toRad(lon2 - lon1) / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const formatHMS = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const formatPace = (secPerKm) => {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) return '--:-- /km';
  const m = Math.floor(secPerKm / 60);
  return `${m}:${String(Math.round(secPerKm % 60)).padStart(2, '0')} /km`;
};

const buildMapHtml = (coords, satellite) => {
  const list = Array.isArray(coords) ? coords : [];
  const c = list.length ? list[list.length - 1] : { latitude: -29.6875, longitude: -51.1328 };
  const tileUrl = satellite
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><style>html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#0b0f17}.leaflet-control-attribution{display:none}</style></head><body><div id="map"></div><script>const coords=${JSON.stringify(list)};const map=L.map('map',{zoomControl:true}).setView([${c.latitude},${c.longitude}],15);L.tileLayer('${tileUrl}',{maxZoom:19}).addTo(map);if(coords.length){const ll=coords.map(p=>[p.latitude,p.longitude]);L.circleMarker(ll[0],{radius:7,color:'#fff',fillColor:'#22c55e',fillOpacity:1}).addTo(map);if(ll.length>1){const poly=L.polyline(ll,{color:'#f97316',weight:5}).addTo(map);map.fitBounds(poly.getBounds(),{padding:[24,24]});}}</script></body></html>`;
};
export default function GpsCardioScreen({ workout, userWeightKg = 78, onFinish, onCancel }) {
  const watchSubRef = useRef(null);
  const lastPointRef = useRef(null);
  const lastAltRef = useRef(null);
  const lastSplitDistRef = useRef(0);
  const lastSplitTimeRef = useRef(0);

  const [status, setStatus] = useState('idle');
  const [satellite, setSatellite] = useState(true);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [showSplits, setShowSplits] = useState(true);
  const [interruptions, setInterruptions] = useState(0);
  const [routeCoords, setRouteCoords] = useState([]);
  const [elevationPoints, setElevationPoints] = useState([]);
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [elevGain, setElevGain] = useState(0);
  const [elevLoss, setElevLoss] = useState(0);
  const [splits, setSplits] = useState([]);

  const safeWeight = Number(userWeightKg) > 0 ? Number(userWeightKg) : 78;

  useEffect(() => {
    KeepAwakeMod?.activateKeepAwakeAsync?.('forjafit-gps').catch(() => {});
    return () => {
      try { KeepAwakeMod?.deactivateKeepAwake?.('forjafit-gps'); } catch (e) {}
      try { watchSubRef.current?.remove?.(); } catch (e) {}
      watchSubRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (status !== 'tracking') return;
    const id = setInterval(() => setElapsedSec((p) => p + 1), 1000);
    return () => clearInterval(id);
  }, [status]);

  const distanceKm = distanceMeters / 1000;
  const avgSpeedKmh = elapsedSec > 0 ? distanceKm / (elapsedSec / 3600) : 0;
  const avgPaceSecPerKm = distanceKm > 0.05 ? elapsedSec / distanceKm : 0;
  const met = avgSpeedKmh >= 7.5 ? 8.3 : avgSpeedKmh >= 5.5 ? 4.3 : 3.3;
  const caloriesTotal = Math.round(met * safeWeight * (elapsedSec / 3600));
  const caloriesActive = Math.round(Math.max(0, (met - 1) * safeWeight * (elapsedSec / 3600)));

  const startTracking = async () => {
    triggerLightTap();
    if (!LocationMod) {
      Alert.alert('GPS indisponível', 'Confirme expo-location no package.json e gere um novo build.');
      return;
    }
    const { status: perm } = await LocationMod.requestForegroundPermissionsAsync();
    if (perm !== 'granted') {
      Alert.alert('Permissão necessária', 'Ative a localização para rastrear o treino.');
      return;
    }
    setStatus('tracking');
    try {
      const cur = await LocationMod.getCurrentPositionAsync({ accuracy: LocationMod.Accuracy.High });
      if (cur?.coords && !lastPointRef.current) {
        const pt = { latitude: cur.coords.latitude, longitude: cur.coords.longitude };
        lastPointRef.current = pt;
        setRouteCoords([pt]);
        if (typeof cur.coords.altitude === 'number') {
          lastAltRef.current = cur.coords.altitude;
          setElevationPoints([cur.coords.altitude]);
        }
      }
    } catch (e) {}

    watchSubRef.current = await LocationMod.watchPositionAsync(
      { accuracy: LocationMod.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 3 },
      (loc) => {
        const c = loc?.coords;
        if (!c || (c.accuracy && c.accuracy > 25)) return;
        const pt = { latitude: c.latitude, longitude: c.longitude };
        if (lastPointRef.current) {
          const step = haversineMeters(lastPointRef.current.latitude, lastPointRef.current.longitude, pt.latitude, pt.longitude);
          if (step < 1.5 || step > 150) return;
          setDistanceMeters((prev) => {
            const total = prev + step;
            const prevKm = Math.floor(lastSplitDistRef.current / 1000);
            const nextKm = Math.floor(total / 1000);
            if (nextKm > prevKm) {
              setElapsedSec((curT) => {
                const splitSec = Math.max(1, curT - lastSplitTimeRef.current);
                setSplits((s) => [...s, { km: nextKm, timeSec: splitSec, paceStr: formatPace(splitSec) }]);
                lastSplitTimeRef.current = curT;
                return curT;
              });
              lastSplitDistRef.current = total;
            }
            return total;
          });
        }
        lastPointRef.current = pt;
        setRouteCoords((p) => [...p, pt]);
        if (typeof c.altitude === 'number') {
          setElevationPoints((p) => [...p, c.altitude]);
          if (lastAltRef.current !== null) {
            const diff = c.altitude - lastAltRef.current;
            if (Math.abs(diff) >= 2) {
              if (diff > 0) setElevGain((g) => g + diff);
              else setElevLoss((l) => l + Math.abs(diff));
              lastAltRef.current = c.altitude;
            }
          } else lastAltRef.current = c.altitude;
        }
      }
    );
  };

  const pauseTracking = () => {
    triggerLightTap();
    try { watchSubRef.current?.remove?.(); } catch (e) {}
    watchSubRef.current = null;
    setInterruptions((n) => n + 1);
    setStatus('paused');
  };

  const finishTracking = () => {
    triggerLightTap();
    try { watchSubRef.current?.remove?.(); } catch (e) {}
    watchSubRef.current = null;
    setStatus('finished');
  };

  const saveAndExit = () => {
    triggerLightTap();
    const now = new Date();
    const months = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    onFinish?.({
      id: `cardio-${Date.now()}`,
      workoutId: workout?.id || 'cardio-gps',
      workoutName: workout?.name || 'Caminhada / Corrida',
      workoutCode: workout?.code || 'Cardio',
      type: 'cardio',
      timestamp: now.getTime(),
      dateLabel: `${String(now.getDate()).padStart(2, '0')} ${months[now.getMonth()]}`,
      volumeKg: 0,
      distanceKm: Number(distanceKm.toFixed(2)),
      durationMin: Math.max(1, Math.round(elapsedSec / 60)),
      elapsedSec, avgPace: formatPace(avgPaceSecPerKm), avgSpeedKmh: Number(avgSpeedKmh.toFixed(1)),
      elevationGain: Math.round(elevGain), elevationLoss: Math.round(elevLoss),
      caloriesActive, caloriesTotal, weightUsedKg: safeWeight, interruptions, splits, routeCoords, elevationPoints,
      summaryText: `${distanceKm.toFixed(2).replace('.', ',')} km • ${formatHMS(elapsedSec)} • ${formatPace(avgPaceSecPerKm)}`,
    });
  };

  const elevBars = useMemo(() => {
    const pts = elevationPoints.length ? elevationPoints : [40, 44, 48, 52, 46, 42];
    const minE = Math.min(...pts), maxE = Math.max(...pts), span = Math.max(1, maxE - minE);
    const sampled = pts.length > 36 ? pts.filter((_, i) => i % Math.ceil(pts.length / 36) === 0) : pts;
    return { minE: Math.round(minE), maxE: Math.round(maxE), bars: sampled.map((v) => Math.max(12, Math.round(((v - minE) / span) * 100))) };
  }, [elevationPoints]);

  const mapHtml = useMemo(() => buildMapHtml(routeCoords, satellite), [routeCoords.length, satellite]);
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={onCancel}>
          <BackIcon size={18} color={COLORS.text} /><Text style={styles.headerBtnText}>Voltar</Text>
        </TouchableOpacity>
        <View style={styles.brandRow}>
          <Text style={styles.brandForja}>Forja</Text><Text style={styles.brandFit}>Fit</Text>
        </View>
        <TouchableOpacity style={styles.headerBtn} onPress={() => setFullMapOpen(true)}>
          <MaximizeIcon size={14} color={COLORS.text} /><Text style={styles.headerBtnText}>Ampliar</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {status === 'finished' && (
          <View style={styles.doneBanner}>
            <Text style={styles.doneTitle}>✓ Caminhada concluída!</Text>
            <Text style={styles.doneSub}>{formatHMS(elapsedSec)} • {interruptions} interrupção(ões)</Text>
          </View>
        )}

        <View style={styles.mapWrap}>
          <WebView originWhitelist={['*']} source={{ html: mapHtml }} style={styles.map} javaScriptEnabled domStorageEnabled />
          <TouchableOpacity style={styles.mapTypeBtn} onPress={() => setSatellite((s) => !s)}>
            <LayersIcon size={13} color="#fff" />
            <Text style={styles.mapTypeText}>{satellite ? 'Ruas' : 'Satélite'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.grid}>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Distância</Text><Text style={[styles.metricValue, { color: COLORS.orange }]}>{distanceKm.toFixed(2).replace('.', ',')} km</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Tempo ativo</Text><Text style={styles.metricValue}>{formatHMS(elapsedSec)}</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Pace médio</Text><Text style={styles.metricValue}>{formatPace(avgPaceSecPerKm)}</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Ganho elevação</Text><Text style={[styles.metricValue, { color: '#4ade80' }]}>+{Math.round(elevGain)} m</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Perda elevação</Text><Text style={[styles.metricValue, { color: '#facc15' }]}>-{Math.round(elevLoss)} m</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Vel. média</Text><Text style={styles.metricValue}>{avgSpeedKmh.toFixed(1).replace('.', ',')} km/h</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Calorias ativas</Text><Text style={[styles.metricValue, { color: COLORS.orange }]}>{caloriesActive} kcal</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Calorias totais</Text><Text style={styles.metricValue}>{caloriesTotal} kcal</Text></View>
          <View style={styles.metricCard}><Text style={styles.metricLabel}>Peso usado</Text><Text style={styles.metricValue}>{safeWeight} kg</Text></View>
        </View>

        <View style={styles.panelCard}>
          <View style={styles.elevHeader}>
            <Text style={styles.panelTitle}>Perfil de elevação (estimado)</Text>
            <Text style={styles.elevBounds}>{elevBars.minE}m – {elevBars.maxE}m</Text>
          </View>
          <View style={styles.elevChart}>
            {elevBars.bars.map((pct, i) => <View key={i} style={[styles.elevBar, { height: `${pct}%` }]} />)}
          </View>
        </View>

        {showSplits && (
          <View style={styles.panelCard}>
            <Text style={styles.panelTitle}>Parciais por quilômetro</Text>
            <View style={styles.splitHeader}>
              <Text style={[styles.splitTh, { flex: 1 }]}>Parcial</Text>
              <Text style={[styles.splitTh, { flex: 1, textAlign: 'center' }]}>Tempo</Text>
              <Text style={[styles.splitTh, { flex: 1, textAlign: 'right' }]}>Pace</Text>
            </View>
            {splits.length === 0 ? (
              <Text style={styles.emptySplits}>As parciais aparecem a cada 1 km concluído.</Text>
            ) : splits.map((sp) => (
              <View key={`km-${sp.km}`} style={styles.splitRow}>
                <Text style={[styles.splitTd, { flex: 1 }]}>Km {sp.km}</Text>
                <Text style={[styles.splitTd, { flex: 1, textAlign: 'center' }]}>{formatHMS(sp.timeSec)}</Text>
                <Text style={[styles.splitTd, { flex: 1, textAlign: 'right' }]}>{sp.paceStr}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setShowSplits((v) => !v)}>
            <Text style={styles.secondaryBtnText}>{showSplits ? 'Ocultar parciais' : 'Mostrar parciais'}</Text>
          </TouchableOpacity>
          {status === 'idle' && <TouchableOpacity style={styles.primaryBtn} onPress={startTracking}><PlayIcon size={16} color="#fff" /><Text style={styles.primaryBtnText}>Iniciar GPS</Text></TouchableOpacity>}
          {status === 'tracking' && <><TouchableOpacity style={styles.pauseBtn} onPress={pauseTracking}><PauseIcon size={16} color="#fff" /><Text style={styles.primaryBtnText}>Pausar</Text></TouchableOpacity><TouchableOpacity style={styles.stopBtn} onPress={finishTracking}><StopIcon size={15} color="#fff" /><Text style={styles.primaryBtnText}>Encerrar</Text></TouchableOpacity></>}
          {status === 'paused' && <><TouchableOpacity style={styles.primaryBtn} onPress={startTracking}><PlayIcon size={16} color="#fff" /><Text style={styles.primaryBtnText}>Retomar</Text></TouchableOpacity><TouchableOpacity style={styles.stopBtn} onPress={finishTracking}><StopIcon size={15} color="#fff" /><Text style={styles.primaryBtnText}>Encerrar</Text></TouchableOpacity></>}
          {status === 'finished' && <TouchableOpacity style={styles.primaryBtn} onPress={saveAndExit}><Text style={styles.primaryBtnText}>Salvar no histórico</Text></TouchableOpacity>}
        </View>
      </ScrollView>

      <Modal visible={fullMapOpen} animationType="slide">
        <View style={styles.fullMapContainer}>
          <WebView originWhitelist={['*']} source={{ html: mapHtml }} style={StyleSheet.absoluteFillObject} javaScriptEnabled domStorageEnabled />
          <TouchableOpacity style={styles.closeFullMapBtn} onPress={() => setFullMapOpen(false)}>
            <XIcon size={20} color="#fff" /><Text style={styles.headerBtnText}>Fechar mapa</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, backgroundColor: COLORS.card, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  headerBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.borderLight, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  headerBtnText: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  brandRow: { flexDirection: 'row', alignItems: 'baseline' },
  brandForja: { color: COLORS.text, fontSize: 20, fontWeight: '900', letterSpacing: 1 },
  brandFit: { color: COLORS.orange, fontSize: 20, fontWeight: '900', letterSpacing: 1 },
  scrollContent: { padding: 12, paddingBottom: 32 },
  doneBanner: { backgroundColor: 'rgba(16,185,129,0.14)', borderWidth: 1, borderColor: COLORS.green, borderRadius: 12, padding: 12, marginBottom: 10 },
  doneTitle: { color: '#4ade80', fontSize: 16, fontWeight: '900' },
  doneSub: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  mapWrap: { height: 270, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.borderLight, marginBottom: 12 },
  map: { flex: 1 },
  mapTypeBtn: { position: 'absolute', right: 10, top: 10, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(17,24,39,0.92)', borderWidth: 1, borderColor: COLORS.borderLight, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10 },
  mapTypeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  metricCard: { width: '31.5%', backgroundColor: COLORS.card, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 10 },
  metricLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '700' },
  metricValue: { color: COLORS.text, fontSize: 14, fontWeight: '900', marginTop: 4 },
  panelCard: { backgroundColor: COLORS.card, borderRadius: 14, borderWidth: 1, borderColor: COLORS.border, padding: 12, marginBottom: 12 },
  elevHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  panelTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  elevBounds: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '700' },
  elevChart: { height: 64, flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingTop: 6 },
  elevBar: { flex: 1, backgroundColor: '#22c55e', borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  splitHeader: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 6, marginBottom: 6 },
  splitTh: { color: COLORS.textMuted, fontSize: 11, fontWeight: '800' },
  splitRow: { flexDirection: 'row', paddingVertical: 6 },
  splitTd: { color: COLORS.text, fontSize: 13, fontWeight: '700' },
  emptySplits: { color: COLORS.textSecondary, fontSize: 12, paddingVertical: 6 },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  secondaryBtn: { backgroundColor: COLORS.cardElevated, borderWidth: 1, borderColor: COLORS.borderLight, paddingVertical: 13, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  primaryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: COLORS.orange, paddingVertical: 13, paddingHorizontal: 14, borderRadius: 12 },
  pauseBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#d97706', paddingVertical: 13, borderRadius: 12 },
  stopBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#dc2626', paddingVertical: 13, borderRadius: 12 },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '900' },
  fullMapContainer: { flex: 1, backgroundColor: COLORS.bg },
  closeFullMapBtn: { position: 'absolute', top: 44, left: 16, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(17,24,39,0.92)', borderWidth: 1, borderColor: COLORS.borderLight, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
});
