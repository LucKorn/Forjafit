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
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const [selectedSession, setSelectedSession] = useState(null);
  const [satellite, setSatellite] = useState(true);
  const [showSplits, setShowSplits] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [viewAllMonths, setViewAllMonths] = useState(false);

  const items = useMemo(
    () =>
      (Array.isArray(history) ? history : [])
        .slice()
        .sort((a, b) => (Number(b?.timestamp) || 0) - (Number(a?.timestamp) || 0)),
    [history]
  );

  const filteredItems = useMemo(() => {
    if (viewAllMonths) return items;
    return items.filter((it) => {
      const d = new Date(it?.timestamp || 0);
      return d.getMonth() === selectedMonth && d.getFullYear() === selectedYear;
    });
  }, [items, viewAllMonths, selectedMonth, selectedYear]);

  const monthItems = useMemo(
    () =>
      items.filter((item) => {
        const d = new Date(item?.timestamp || 0);
        return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
      }),
    [items, currentMonth, currentYear]
  );

  const goPrevMonth = () => {
    setViewAllMonths(false);
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setViewAllMonths(false);
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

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
    const pts = Array.isArray(selectedSession?.elevationPoints) ? selectedSession.
