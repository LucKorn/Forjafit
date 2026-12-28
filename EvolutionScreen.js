
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Modal,
  StyleSheet,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as Icons from 'lucide-react-native';
import { useThemeStyles } from './Theme';

const TrashIcon = Icons.Trash2 || View;
const MapIcon = Icons.MapPin || Icons.Navigation || View;
const DumbbellIcon = Icons.Dumbbell || View;
const LayersIcon = Icons.Layers || View;
const XIcon = Icons.X || View;
const BackIcon = Icons.ArrowLeft || View;
const FitIcon = Icons.Maximize || View;

const MONTHS = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
];

const formatHMS = (s) => {
  const t = Math.max(0, Math.floor(Number(s) || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const fmt = (v, decimals = 0) =>
  v == null || v === '' || !Number.isFinite(Number(v))
    ? '—'
    : Number(v).toLocaleString('pt-BR', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

const duration = item =>
  item?.elapsedSec != null
    ? formatHMS(item.elapsedSec)
    : item?.durationMin != null
      ? fmt(item.durationMin) + ' min'
      : '—';

const dateLabel = item => {
  const t = Number(item?.timestamp);
  return t > 0 && Number.isFinite(t)
    ? new Date(t).toLocaleDateString('pt-BR')
    : item?.dateLabel || 'Data não informada';
};

const extractRouteCoords = session => {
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

    if (!Array.isArray(parsed) || !parsed.length) continue;

    const coords = parsed.map(p => {
      const rawLat = Array.isArray(p)
        ? p[0]
        : p?.latitude ?? p?.lat;

      const rawLng = Array.isArray(p)
        ? p[1]
        : p?.longitude ?? p?.lng ?? p?.lon;

      if (
        rawLat == null ||
        rawLng == null ||
        rawLat === '' ||
        rawLng === ''
      ) return null;

      const latitude = Number(rawLat);
      const longitude = Number(rawLng);
      const segment = Number(
        Array.isArray(p) ? p[3] : p?.segment
      );

      return Number.isFinite(latitude) &&
        Math.abs(latitude) <= 90 &&
        Number.isFinite(longitude) &&
        Math.abs(longitude) <= 180
        ? {
            latitude,
            longitude,
            segment: Number.isFinite(segment) ? segment : 0,
          }
        : null;
    }).filter(Boolean);

    if (coords.length) return coords;
  }

  return [];
};

const buildHistoryMapHtml = (coords = [], satellite = true) => {
  const tileUrl = satellite
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

  const attribution = satellite
    ? 'Tiles &copy; Esri'
    : '&copy; OpenStreetMap contributors';

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
html,body,#map {
  margin:0;
  padding:0;
  width:100%;
  height:100%;
  background:#0b0f17;
}
.leaflet-control-attribution {
  font-size:9px;
}
.leaflet-tooltip {
  font-weight:bold;
}
#mapError {
  position:absolute;
  top:45%;
  left:10%;
  right:10%;
  color:#fff;
  text-align:center;
  font-family:sans-serif;
}
</style>
</head>
<body>
<div id="map"></div>
<div id="mapError" style="display:none">
Mapa indisponível. Confira sua conexão.
</div>
<script>
try {
  const coords = ${JSON.stringify(coords)};
  const ll = coords.map(p => [p.latitude,p.longitude]);

  if (!ll.length) {
    document.getElementById('mapError').textContent =
      'Sem coordenadas GPS registradas.';
    document.getElementById('mapError').style.display = 'block';
  } else {
    const map = L.map('map', {
      zoomControl:false,
      maxZoom:19
    }).setView(ll[0],16);

    L.tileLayer('${tileUrl}', {
      maxZoom:19,
      attribution:'${attribution}'
    }).addTo(map);

    const groups = [];

    coords.forEach((p,i) => {
      if (i === 0 || p.segment !== coords[i-1].segment) {
        groups.push([]);
      }
      groups[groups.length-1].push([p.latitude,p.longitude]);
    });

    groups.forEach(group => {
      if (group.length > 1) {
        L.polyline(group,{
          color:'#111827',
          weight:8,
          opacity:0.65
        }).addTo(map);

        L.polyline(group,{
          color:'#f97316',
          weight:5,
          opacity:1
        }).addTo(map);
      } else if (group.length === 1) {
        L.circleMarker(group[0],{
          radius:3,
          color:'#f97316',
          fillOpacity:1
        }).addTo(map);
      }
    });

    const first = ll[0];
    const last = ll[ll.length-1];

    const coincident =
      first[0] === last[0] &&
      first[1] === last[1];

    L.circleMarker(first,{
      radius:8,
      color:'#ffffff',
      weight:2,
      fillColor:'#22c55e',
      fillOpacity:1
    }).bindTooltip(coincident ? 'Início / fim' : 'Início')
      .addTo(map);

    if (!coincident) {
      L.circleMarker(last,{
        radius:8,
        color:'#ffffff',
        weight:2,
        fillColor:'#f97316',
        fillOpacity:1
      }).bindTooltip('Fim').addTo(map);
    }

    const bounds = L.latLngBounds(ll);

    window.fitHistoryRoute = function(top,bottom) {
      map.invalidateSize({pan:false});

      const size = map.getSize();

      if (size.x < 1 || size.y < 1) return;

      const upper = Math.min(
        Math.max(24,Number(top)||90),
        Math.floor(size.y*0.40)
      );

      const lower = Math.min(
        Math.max(24,Number(bottom)||size.y*0.30),
        Math.max(24,size.y-upper-80)
      );

      map.fitBounds(bounds,{
        paddingTopLeft:[24,upper],
        paddingBottomRight:[24,lower],
        maxZoom:ll.length === 1 || coincident &&
          bounds.getNorthEast().equals(bounds.getSouthWest())
          ? 16 : 18,
        animate:false
      });
    };

    window.historyMapZoom = function(delta) {
      map.setZoom(
        Math.max(1,Math.min(19,map.getZoom()+Number(delta||0)))
      );
    };

    window.fitHistoryRoute(100,window.innerHeight*0.32);
  }
} catch(e) {
  document.getElementById('mapError').style.display = 'block';
}
</script>
</body>
</html>`;
};

function FullHistoryMap({
  session,
  coords,
  elevation,
  splits,
  onClose,
}) {
  const { height } = useWindowDimensions();
  const webRef = useRef(null);

  const [satellite, setSatellite] = useState(true);
  const [showCards, setShowCards] = useState(true);
  const [showDetails, setShowDetails] = useState(false);
  const [topHeight, setTopHeight] = useState(70);
  const [bottomHeight, setBottomHeight] = useState(150);

  const mapHtml = useMemo(
    () => buildHistoryMapHtml(coords, satellite),
    [coords, satellite]
  );

  const source = useMemo(
    () => ({ html: mapHtml }),
    [mapHtml]
  );

  const fitRoute = useCallback(() => {
    webRef.current?.injectJavaScript(
      `if(window.fitHistoryRoute){
        window.fitHistoryRoute(${topHeight + 26},${bottomHeight + 32});
      } true;`
    );
  }, [topHeight, bottomHeight]);

  useEffect(() => {
    fitRoute();
  }, [fitRoute, mapHtml]);

  const zoom = delta => {
    webRef.current?.injectJavaScript(
      `if(window.historyMapZoom){
        window.historyMapZoom(${delta > 0 ? 1 : -1});
      } true;`
    );
  };

  const elevationText =
    session.elevationGain == null &&
    session.elevationLoss == null
      ? '—'
      : `+${fmt(session.elevationGain)} / -${fmt(session.elevationLoss)} m`;

  const caloriesText =
    session.caloriesActive != null &&
    session.caloriesTotal != null
      ? `${fmt(session.caloriesActive)} / ${fmt(session.caloriesTotal)} kcal`
      : session.caloriesActive != null
        ? `${fmt(session.caloriesActive)} kcal`
        : session.caloriesTotal != null
          ? `${fmt(session.caloriesTotal)} kcal`
          : session.caloriesReported != null
            ? `${fmt(session.caloriesReported)} kcal`
            : '—';

  const card = (label, value, accent) => (
    <View style={glass.card}>
      <Text style={glass.label}>{label}</Text>
      <Text style={[
        glass.value,
        accent ? { color: accent } : null,
      ]}>
        {value}
      </Text>
    </View>
  );

  const detail = (label, value) => (
    <View style={glass.detailRow}>
      <Text style={glass.detailLabel}>{label}</Text>
      <Text style={glass.detailValue}>{value}</Text>
    </View>
  );

  return (
    <View style={glass.container}>
      <View style={StyleSheet.absoluteFillObject}>
        <WebView
          ref={webRef}
          source={source}
          style={{ flex: 1, backgroundColor: '#0b0f17' }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          onLoadEnd={fitRoute}
          onShouldStartLoadWithRequest={r =>
            r.url === 'about:blank' ||
            r.url.startsWith('data:text/html')
          }
        />
      </View>

      <View
        style={glass.topOverlay}
        pointerEvents="box-none"
        onLayout={e => setTopHeight(e.nativeEvent.layout.height)}
      >
        <View style={glass.topRow} pointerEvents="box-none">
          <TouchableOpacity
            accessibilityLabel="Voltar ao histórico"
            style={glass.button}
            onPress={onClose}
          >
            <BackIcon size={18} color="#fff" />
            <Text style={glass.buttonText}>Voltar</Text>
          </TouchableOpacity>

          <View style={glass.titleBox} pointerEvents="none">
            <Text
              style={glass.title}
              numberOfLines={2}
            >
              {session.workoutName || 'Cardio GPS'}
            </Text>
            <Text style={glass.subtitle}>
              {dateLabel(session)}
            </Text>
          </View>

          <TouchableOpacity
            style={glass.button}
            onPress={() => setSatellite(s => !s)}
          >
            <LayersIcon size={15} color="#fff" />
            <Text style={glass.buttonText}>
              {satellite ? 'Ruas' : 'Satélite'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={glass.zoomRow} pointerEvents="box-none">
          <TouchableOpacity
            style={glass.zoomButton}
            accessibilityLabel="Aproximar mapa"
            onPress={() => zoom(1)}
          >
            <Text style={glass.zoomText}>+</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={glass.zoomButton}
            accessibilityLabel="Afastar mapa"
            onPress={() => zoom(-1)}
          >
            <Text style={glass.zoomText}>−</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={glass.zoomButton}
            accessibilityLabel="Enquadrar percurso completo"
            onPress={fitRoute}
          >
            <FitIcon size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>

      <View
        style={glass.bottomOverlay}
        pointerEvents="box-none"
        onLayout={e => setBottomHeight(e.nativeEvent.layout.height)}
      >
        {showCards && !showDetails && (
          <View style={glass.grid} pointerEvents="box-none">
            {card(
              'Distância',
              `${fmt(session.distanceKm, 2)} km`,
              '#f97316'
            )}

            {card('Tempo ativo', duration(session))}

            {card('Pace médio', session.avgPace || '—')}

            {card(
              'Vel. média',
              `${fmt(session.avgSpeedKmh, 1)} km/h`
            )}

            {card(
              'Elevação',
              elevationText,
              '#4ade80'
            )}

            {card(
              'Calorias (ativas/total)',
              caloriesText,
              '#f97316'
            )}
          </View>
        )}

        {showCards && showDetails && (
          <View style={glass.panel}>
            <ScrollView
              style={{ maxHeight: Math.min(340, height * 0.38) }}
              contentContainerStyle={{ paddingBottom: 8 }}
              showsVerticalScrollIndicator
              nestedScrollEnabled
            >
              <Text style={glass.panelTitle}>
                Resumo da atividade
              </Text>

              {detail('Distância', fmt(session.distanceKm, 2) + ' km')}
              {detail('Duração', duration(session))}
              {detail('Pace médio', session.avgPace || '—')}
              {detail(
                'Velocidade média',
                fmt(session.avgSpeedKmh, 1) + ' km/h'
              )}

              {session.startedAt
                ? detail(
                    'Início',
                    new Date(session.startedAt).toLocaleString('pt-BR')
                  )
                : null}

              {session.endedAt
                ? detail(
                    'Término',
                    new Date(session.endedAt).toLocaleString('pt-BR')
                  )
                : null}

              {detail('Ganho de elevação', fmt(session.elevationGain) + ' m')}
              {detail('Perda de elevação', fmt(session.elevationLoss) + ' m')}

              {session.caloriesActive != null &&
                detail(
                  'Calorias ativas (est.)',
                  fmt(session.caloriesActive) + ' kcal'
                )}

              {session.caloriesTotal != null &&
                detail(
                  'Calorias totais (est.)',
                  fmt(session.caloriesTotal) + ' kcal'
                )}

              {session.caloriesReported != null &&
                detail(
                  'Calorias informadas',
                  fmt(session.caloriesReported) + ' kcal'
                )}

              {session.heartRate != null &&
                detail('FC média', fmt(session.heartRate) + ' bpm')}

              {session.interruptions != null &&
                detail('Interrupções', fmt(session.interruptions))}

              <Text style={glass.sectionTitle}>
                Perfil de elevação
              </Text>

              {elevation ? (
                <>
                  <Text style={glass.subtitle}>
                    {fmt(elevation.min)} m — {fmt(elevation.max)} m
                  </Text>
                  <View style={glass.elevationRow}>
                    {elevation.bars.map((p, i) => (
                      <View
                        key={i}
                        style={[
                          glass.elevationBar,
                          { height: p + '%' },
                        ]}
                      />
                    ))}
                  </View>
                </>
              ) : (
                <Text style={glass.subtitle}>
                  Sem amostras de elevação registradas.
                </Text>
              )}

              <Text style={glass.sectionTitle}>
                Parciais por km
              </Text>

              {splits.length ? (
                <>
                  <View style={glass.splitRow}>
                    <Text style={glass.splitText}>Km</Text>
                    <Text style={glass.splitText}>Tempo</Text>
                    <Text style={glass.splitText}>Pace</Text>
                  </View>

                  {splits.map((sp, idx) => (
                    <View key={idx} style={glass.splitRow}>
                      <Text style={glass.splitText}>
                        {sp?.km ?? idx + 1}
                      </Text>
                      <Text style={glass.splitText}>
                        {sp?.timeSec == null
                          ? '—'
                          : formatHMS(sp.timeSec)}
                      </Text>
                      <Text style={glass.splitText}>
                        {sp?.paceStr || '—'}
                      </Text>
                    </View>
                  ))}
                </>
              ) : (
                <Text style={glass.subtitle}>
                  Sem parciais registradas.
                </Text>
              )}
            </ScrollView>
          </View>
        )}

        <View style={glass.actions} pointerEvents="box-none">
          <TouchableOpacity
            style={[glass.button, { flex: 1, justifyContent: 'center' }]}
            onPress={() => {
              setShowCards(true);
              setShowDetails(v => showCards ? !v : true);
            }}
          >
            <Text style={glass.buttonText}>
              {showCards && showDetails
                ? 'Voltar ao resumo'
                : 'Detalhes e parciais'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={glass.button}
            onPress={() => setShowCards(v => !v)}
          >
            <Text style={glass.buttonText}>
              {showCards ? 'Ocultar cards' : 'Mostrar cards'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

function BarChartCard({
  title,
  subtitle,
  bars,
  accentColor,
  unit = '',
}) {
  const { colors: COLORS, styles } = useThemeStyles(makeStyles);

  accentColor = accentColor || COLORS.orange;

  const safeBars = Array.isArray(bars) ? bars : [];
  const maxVal = Math.max(
    1,
    ...safeBars.map(b => Number(b.value) || 0)
  );

  return (
    <View style={styles.chartCard}>
      <View style={styles.chartHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.chartTitle}>{title}</Text>
          {subtitle
            ? <Text style={styles.chartSub}>{subtitle}</Text>
            : null}
        </View>

        <Text style={[styles.chartMax, { color: accentColor }]}>
          Máx: {
            (safeBars.length
              ? Math.max(0, ...safeBars.map(b => Number(b.value) || 0))
              : 0
            ).toFixed(unit === ' km' ? 2 : 0).replace('.', ',')
          }{unit}
        </Text>
      </View>

      {!safeBars.length ? (
        <Text style={styles.emptyChartText}>
          Sem dados suficientes para o gráfico.
        </Text>
      ) : (
        <View style={styles.barsRow}>
          {safeBars.map((bar, idx) => {
            const val = Number(bar.value) || 0;
            const pct = val > 0
              ? Math.max(10, Math.round(val / maxVal * 100))
              : 4;

            return (
              <View key={bar.key || String(idx)} style={styles.barCol}>
                <Text style={styles.barVal} numberOfLines={1}>
                  {val > 0
                    ? unit === ' km'
                      ? val.toFixed(1).replace('.', ',')
                      : Math.round(val)
                    : ''}
                </Text>

                <View style={styles.barTrack}>
                  <View style={[
                    styles.barFill,
                    {
                      height: `${pct}%`,
                      backgroundColor:
                        val > 0 ? accentColor : COLORS.border,
                    },
                  ]} />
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
  const { colors: COLORS, styles } = useThemeStyles(makeStyles);

  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const [selectedSession, setSelectedSession] = useState(null);
  const [showSplits, setShowSplits] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [viewAllMonths, setViewAllMonths] = useState(false);

  const items = useMemo(
    () => (Array.isArray(history) ? history : [])
      .slice()
      .sort((a, b) =>
        (Number(b?.timestamp) || 0) -
        (Number(a?.timestamp) || 0)
      ),
    [history]
  );

  const filteredItems = useMemo(() => {
    if (viewAllMonths) return items;

    return items.filter(it => {
      const d = new Date(it?.timestamp || 0);
      return d.getMonth() === selectedMonth &&
        d.getFullYear() === selectedYear;
    });
  }, [items, viewAllMonths, selectedMonth, selectedYear]);

  const monthItems = useMemo(
    () => items.filter(item => {
      const d = new Date(item?.timestamp || 0);
      return d.getMonth() === currentMonth &&
        d.getFullYear() === currentYear;
    }),
    [items, currentMonth, currentYear]
  );

  const goPrevMonth = () => {
    setViewAllMonths(false);

    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear(y => y - 1);
    } else {
      setSelectedMonth(m => m - 1);
    }
  };

  const goNextMonth = () => {
    setViewAllMonths(false);

    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear(y => y + 1);
    } else {
      setSelectedMonth(m => m + 1);
    }
  };

  const totalCardioKm = useMemo(
    () => filteredItems
      .filter(i => i?.type === 'cardio')
      .reduce((acc, i) => acc + (Number(i?.distanceKm) || 0), 0),
    [filteredItems]
  );

  const totalStrengthKg = useMemo(
    () => filteredItems
      .filter(i => i?.type !== 'cardio')
      .reduce((acc, i) => acc + (Number(i?.volumeKg) || 0), 0),
    [filteredItems]
  );

  const volumeBars = useMemo(() => {
    const strength = filteredItems
      .filter(i => i?.type !== 'cardio')
      .slice(0, 7)
      .reverse();

    return strength.map((s, idx) => ({
      key: s?.id || `vol-${idx}`,
      label: s?.dateLabel || `#${idx + 1}`,
      value: Number(s?.volumeKg) || 0,
    }));
  }, [filteredItems]);

  const cardioBars = useMemo(() => {
    const cardio = filteredItems
      .filter(i => i?.type === 'cardio')
      .slice(0, 7)
      .reverse();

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

      const count = items.filter(it => {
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

  const confirmDelete = session => {
    Alert.alert(
      'Excluir registro',
      `Remover "${session?.workoutName || 'Treino'}" do histórico?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () => {
            if (selectedSession?.id === session?.id) {
              setSelectedSession(null);
            }
            onDeleteSession?.(session?.id);
          },
        },
      ]
    );
  };

  const confirmClearMonth = () => {
    Alert.alert(
      'Limpar mês atual',
      'Remover todas as sessões deste mês?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Limpar',
          style: 'destructive',
          onPress: () => {
            setSelectedSession(null);
            onClearMonthHistory?.(currentMonth, currentYear);
          },
        },
      ]
    );
  };

  const elevation = useMemo(() => {
    const pts = (
      Array.isArray(selectedSession?.elevationPoints)
        ? selectedSession.elevationPoints
        : []
    )
      .map(p =>
        p && typeof p === 'object'
          ? p.altitude ?? p.elevation
          : p
      )
      .filter(v =>
        v != null &&
        v !== '' &&
        Number.isFinite(Number(v))
      )
      .map(Number);

    if (!pts.length) return null;

    const min = pts.reduce((a, b) => Math.min(a, b), Infinity);
    const max = pts.reduce((a, b) => Math.max(a, b), -Infinity);
    const n = Math.min(36, pts.length);

    return {
      min,
      max,
      bars: Array.from({ length: n }, (_, i) => {
        const value = pts[
          n === 1
            ? 0
            : Math.round(i * (pts.length - 1) / (n - 1))
        ];

        return Math.max(
          8,
          (value - min) / Math.max(1, max - min) * 100
        );
      }),
    };
  }, [selectedSession]);

  const coords = useMemo(
    () => extractRouteCoords(selectedSession),
    [selectedSession]
  );

  const open = item => {
    setShowSplits(false);
    setSelectedSession(item);
  };

  const metric = (label, value, accent = false) => (
    <View style={styles.metric}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[
        styles.metricValue,
        accent && { color: COLORS.orange },
      ]}>
        {value}
      </Text>
    </View>
  );

  const isCardio = selectedSession?.type === 'cardio';

  const splits = Array.isArray(selectedSession?.splits)
    ? selectedSession.splits
    : [];

  return (
    <>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.title}>Evolução</Text>
        <Text style={styles.muted}>Histórico e desempenho</Text>

        <View style={styles.period}>
          <TouchableOpacity
            accessibilityLabel="Mês anterior"
            style={styles.navBtn}
            onPress={goPrevMonth}
          >
            <Text style={styles.buttonText}>‹</Text>
          </TouchableOpacity>

          <Text style={styles.periodText}>
            {viewAllMonths
              ? 'Todo o histórico'
              : MONTHS[selectedMonth] + ' ' + selectedYear}
          </Text>

          <TouchableOpacity
            accessibilityLabel="Próximo mês"
            style={styles.navBtn}
            onPress={goNextMonth}
          >
            <Text style={styles.buttonText}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[
              styles.filter,
              !viewAllMonths && styles.active,
            ]}
            onPress={() => {
              setSelectedMonth(currentMonth);
              setSelectedYear(currentYear);
              setViewAllMonths(false);
            }}
          >
            <Text style={styles.buttonText}>Mês atual</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filter,
              viewAllMonths && styles.active,
            ]}
            onPress={() => setViewAllMonths(true)}
          >
            <Text style={styles.buttonText}>Todos</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.grid}>
          {metric('Sessões no período', String(filteredItems.length))}

          {metric('Volume musculação', fmt(totalStrengthKg) + ' kg')}

          {metric('Distância cardio', fmt(totalCardioKm, 2) + ' km', true)}

          {metric(
            'Tempo registrado',
            fmt(
              filteredItems.reduce(
                (sum, it) => sum + (
                  Number(it?.elapsedSec) > 0
                    ? Number(it.elapsedSec) / 60
                    : Number(it?.durationMin) || 0
                ),
                0
              )
            ) + ' min'
          )}
        </View>

        <BarChartCard
          title="Volume de treino"
          subtitle="Até 7 sessões recentes no período"
          bars={volumeBars}
          unit=" kg"
        />

        <BarChartCard
          title="Distância no cardio"
          subtitle="Até 7 atividades recentes no período"
          bars={cardioBars}
          unit=" km"
          accentColor={COLORS.green}
        />

        <BarChartCard
          title="Frequência mensal"
          subtitle="Últimos seis meses"
          bars={monthlyFrequencyBars}
          accentColor={COLORS.blue}
          unit=" treinos"
        />

        <View style={styles.sectionRow}>
          <Text style={styles.heading}>Sessões registradas</Text>

          {monthItems.length > 0 && onClearMonthHistory ? (
            <TouchableOpacity onPress={confirmClearMonth}>
              <Text style={styles.dangerText}>
                Limpar mês atual
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {!filteredItems.length && (
          <Text style={styles.emptyChartText}>
            Nenhuma sessão neste período.
          </Text>
        )}

        {filteredItems.map((item, idx) => {
          const cardio = item.type === 'cardio';
          const Icon = cardio ? MapIcon : DumbbellIcon;

          return (
            <View
              key={item.id || String(idx)}
              style={styles.sessionCard}
            >
              <TouchableOpacity
                style={styles.sessionMain}
                onPress={() => open(item)}
                activeOpacity={0.8}
              >
                <View style={styles.iconBox}>
                  <Icon
                    color={cardio ? COLORS.green : COLORS.orange}
                    size={22}
                  />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.sessionName}>
                    {item.workoutName || (cardio ? 'Cardio' : 'Treino')}
                  </Text>

                  <Text style={styles.muted}>
                    {dateLabel(item)} · {duration(item)}
                  </Text>

                  <Text style={styles.muted}>
                    {cardio
                      ? fmt(item.distanceKm, 2) + ' km'
                      : fmt(item.volumeKg) +
                        ' kg · ' +
                        fmt(item.completedSets) +
                        ' séries'}
                  </Text>
                </View>

                <Text style={styles.chevron}>›</Text>
              </TouchableOpacity>

              {onDeleteSession && item.id != null && (
                <TouchableOpacity
                  accessibilityLabel="Excluir sessão"
                  style={styles.iconButton}
                  onPress={() => confirmDelete(item)}
                >
                  <TrashIcon color={COLORS.red} size={18} />
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </ScrollView>

      <Modal
        visible={!!selectedSession}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setSelectedSession(null)}
      >
        {selectedSession && (
          isCardio && coords.length > 0 ? (
            <FullHistoryMap
              key={selectedSession.id || selectedSession.timestamp}
              session={selectedSession}
              coords={coords}
              elevation={elevation}
              splits={splits}
              onClose={() => setSelectedSession(null)}
            />
          ) : (
            <View style={styles.modal}>
              <View style={styles.detailHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heading}>
                    {selectedSession.workoutName || 'Detalhes da sessão'}
                  </Text>
                  <Text style={styles.muted}>
                    {dateLabel(selectedSession)}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.iconButton}
                  accessibilityLabel="Fechar detalhes"
                  onPress={() => setSelectedSession(null)}
                >
                  <XIcon color={COLORS.text} size={24} />
                </TouchableOpacity>
              </View>

              <ScrollView contentContainerStyle={styles.content}>
                {isCardio && (
                  <View style={styles.chartCard}>
                    <Text style={styles.muted}>
                      Sem coordenadas GPS salvas.
                    </Text>
                  </View>
                )}

                <View style={styles.grid}>
                  {metric('Duração', duration(selectedSession), true)}

                  {selectedSession.startedAt
                    ? metric(
                        'Início',
                        new Date(selectedSession.startedAt)
                          .toLocaleString('pt-BR')
                      )
                    : null}

                  {selectedSession.endedAt
                    ? metric(
                        'Término',
                        new Date(selectedSession.endedAt)
                          .toLocaleString('pt-BR')
                      )
                    : null}

                  {selectedSession.caloriesReported != null &&
                    metric(
                      'Calorias informadas',
                      fmt(selectedSession.caloriesReported) + ' kcal'
                    )}

                  {selectedSession.heartRate != null &&
                    metric(
                      'FC média',
                      fmt(selectedSession.heartRate) + ' bpm'
                    )}

                  {isCardio ? (
                    <>
                      {metric(
                        'Distância',
                        fmt(selectedSession.distanceKm, 2) + ' km',
                        true
                      )}

                      {metric(
                        'Pace médio',
                        selectedSession.avgPace || '—'
                      )}

                      {metric(
                        'Velocidade média',
                        fmt(selectedSession.avgSpeedKmh, 1) + ' km/h'
                      )}

                      {metric(
                        'Ganho de elevação',
                        fmt(selectedSession.elevationGain) + ' m'
                      )}

                      {metric(
                        'Perda de elevação',
                        fmt(selectedSession.elevationLoss) + ' m'
                      )}
                    </>
                  ) : (
                    <>
                      {metric(
                        'Volume',
                        fmt(selectedSession.volumeKg) + ' kg'
                      )}

                      {metric(
                        'Séries concluídas',
                        fmt(selectedSession.completedSets)
                      )}

                      {selectedSession.exercises &&
                        metric(
                          'Exercícios',
                          String(selectedSession.exercises.length)
                        )}
                    </>
                  )}

                  {selectedSession.caloriesActive != null &&
                    metric(
                      'Calorias ativas (est.)',
                      fmt(selectedSession.caloriesActive) + ' kcal',
                      true
                    )}

                  {selectedSession.caloriesTotal != null &&
                    metric(
                      'Calorias totais (est.)',
                      fmt(selectedSession.caloriesTotal) + ' kcal'
                    )}
                </View>

                {isCardio ? (
                  <>
                    <View style={styles.chartCard}>
                      <Text style={styles.heading}>
                        Perfil de elevação
                      </Text>

                      {elevation ? (
                        <>
                          <Text style={styles.muted}>
                            {fmt(elevation.min)} m — {fmt(elevation.max)} m
                          </Text>

                          <View style={styles.elevationRow}>
                            {elevation.bars.map((p, i) => (
                              <View
                                key={i}
                                style={[
                                  styles.elevationBar,
                                  { height: p + '%' },
                                ]}
                              />
                            ))}
                          </View>
                        </>
                      ) : (
                        <Text style={styles.emptyChartText}>
                          Sem amostras de elevação registradas.
                        </Text>
                      )}
                    </View>

                    <TouchableOpacity
                      style={styles.filter}
                      onPress={() => setShowSplits(v => !v)}
                    >
                      <Text style={styles.buttonText}>
                        {showSplits ? 'Ocultar' : 'Ver'} parciais por km
                      </Text>
                    </TouchableOpacity>

                    {showSplits && (
                      <View style={styles.chartCard}>
                        <View style={styles.splitRow}>
                          <Text style={styles.muted}>Km</Text>
                          <Text style={styles.muted}>Tempo</Text>
                          <Text style={styles.muted}>Pace</Text>
                        </View>

                        {splits.length ? splits.map((sp, idx) => (
                          <View style={styles.splitRow} key={idx}>
                            <Text style={styles.buttonText}>
                              {sp?.km ?? idx + 1}
                            </Text>
                            <Text style={styles.buttonText}>
                              {sp?.timeSec == null
                                ? '—'
                                : formatHMS(sp.timeSec)}
                            </Text>
                            <Text style={styles.buttonText}>
                              {sp?.paceStr || '—'}
                            </Text>
                          </View>
                        )) : (
                          <Text style={styles.emptyChartText}>
                            Sem parciais registradas.
                          </Text>
                        )}
                      </View>
                    )}
                  </>
                ) : (
                  Array.isArray(selectedSession.exercises)
                    ? selectedSession.exercises
                    : []
                ).map((ex, idx) => (
                  <View key={ex.id || idx} style={styles.chartCard}>
                    <Text style={styles.heading}>
                      {typeof ex === 'string'
                        ? ex
                        : ex.name || 'Exercício'}
                    </Text>

                    {(Array.isArray(ex.sets) ? ex.sets : [])
                      .map((set, j) =>
                        set.done || set.completed ? (
                          <View key={j} style={styles.splitRow}>
                            <Text style={styles.muted}>
                              Série {j + 1}
                            </Text>

                            <Text style={styles.buttonText}>
                              {ex.isIsometric
                                ? (set.seconds ?? set.reps ?? '—') + ' s'
                                : (set.weight ?? set.kg ?? '—') +
                                  ' kg × ' +
                                  (set.reps ?? set.rep ?? '—')}
                            </Text>
                          </View>
                        ) : null
                      )}
                  </View>
                ))}
              </ScrollView>
            </View>
          )
        )}
      </Modal>
    </>
  );
}

const glass = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b0f17',
  },
  topOverlay: {
    position: 'absolute',
    top: 12,
    left: 10,
    right: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  titleBox: {
    flex: 1,
    backgroundColor: 'rgba(11,15,23,0.62)',
    borderColor: 'rgba(255,255,255,0.18)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 7,
    alignItems: 'center',
  },
  title: {
    fontSize: 13,
    fontWeight: '900',
    color: '#fff',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 3,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(11,15,23,0.62)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  buttonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  zoomRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 6,
  },
  zoomButton: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(11,15,23,0.62)',
    borderColor: 'rgba(255,255,255,0.22)',
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomText: {
    fontSize: 24,
    fontWeight: '700',
    color: '#fff',
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 24,
    left: 10,
    right: 10,
    gap: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
  },
  card: {
    width: '32%',
    minHeight: 58,
    backgroundColor: 'rgba(11,15,23,0.52)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    padding: 8,
    justifyContent: 'center',
  },
  label: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 10,
    fontWeight: '700',
  },
  value: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '900',
    marginTop: 4,
  },
  panel: {
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    backgroundColor: 'rgba(11,15,23,0.72)',
  },
  panelTitle: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 6,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '900',
    marginTop: 14,
    marginBottom: 5,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.12)',
  },
  detailLabel: {
    flex: 1,
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
  },
  detailValue: {
    flex: 1,
    textAlign: 'right',
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
  elevationRow: {
    height: 45,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    marginTop: 8,
  },
  elevationBar: {
    flex: 1,
    backgroundColor: '#22c55e',
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    paddingVertical: 5,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
  },
  splitText: {
    flex: 1,
    textAlign: 'center',
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

const makeStyles = COLORS => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    padding: 14,
    paddingBottom: 28,
    gap: 12,
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: COLORS.text,
  },
  heading: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  muted: {
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  buttonText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.text,
  },
  period: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
    borderRadius: 12,
    padding: 6,
  },
  periodText: {
    flex: 1,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.text,
  },
  navBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  active: {
    borderColor: COLORS.orange,
    backgroundColor: COLORS.orangeDim,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metric: {
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 0,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.card,
  },
  metricValue: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.text,
    marginTop: 5,
  },
  chartCard: {
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.card,
    gap: 8,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chartTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  chartSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 3,
  },
  chartMax: {
    fontSize: 11,
    fontWeight: '800',
  },
  emptyChartText: {
    color: COLORS.textSecondary,
    fontSize: 12,
    paddingVertical: 12,
  },
  barsRow: {
    flexDirection: 'row',
    gap: 5,
  },
  barCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 4,
  },
  barVal: {
    fontSize: 10,
    color: COLORS.text,
    fontWeight: '700',
  },
  barTrack: {
    height: 88,
    width: '70%',
    borderRadius: 4,
    backgroundColor: COLORS.cardElevated,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    borderRadius: 4,
  },
  barLabel: {
    fontSize: 10,
    color: COLORS.textSecondary,
    maxWidth: '100%',
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dangerText: {
    fontSize: 11,
    color: COLORS.red,
    fontWeight: '800',
  },
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    padding: 10,
  },
  sessionMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    padding: 9,
    backgroundColor: COLORS.cardElevated,
    borderRadius: 10,
  },
  sessionName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 4,
  },
  iconButton: {
    padding: 10,
  },
  chevron: {
    color: COLORS.textSecondary,
    fontSize: 22,
  },
  modal: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  detailHeader: {
    padding: 14,
    paddingTop: 22,
    backgroundColor: COLORS.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  elevationRow: {
    height: 96,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
  },
  elevationBar: {
    flex: 1,
    backgroundColor: COLORS.orange,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  splitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 7,
  },
});
