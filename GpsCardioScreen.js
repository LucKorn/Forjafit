import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert,
} from 'react-native';
import { WebView } from 'react-native-webview';
import * as Icons from 'lucide-react-native';
import { COLORS } from './colors';
import { triggerLightTap } from './feedback';
import {readGpsDraft,recoverGpsDraft,startGps,stopGps,discardGps,gpsElapsed} from './gpsTracking';
import {dateKey} from './rpg';

const BackIcon = Icons.ArrowLeft || View;
const PlayIcon = Icons.Play || View;
const PauseIcon = Icons.Pause || View;
const StopIcon = Icons.Square || View;
const LayersIcon = Icons.Layers || View;

let KeepAwakeMod = null;
try { KeepAwakeMod = require('expo-keep-awake'); } catch (e) {}

const formatHMS = (s) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

const formatPace = (secPerKm) => {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) return '--:-- /km';
  const sec=Math.round(secPerKm),m=Math.floor(sec/60);
  return `${m}:${String(sec%60).padStart(2,'0')} /km`;
};

const buildMapHtml = (coords, satellite) => {
  const list = Array.isArray(coords) ? coords : [];
  const c = list.length ? list[list.length - 1] : { latitude: 0, longitude: 0 };
  const tileUrl = satellite
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  return `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script><style>html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#0b0f17}.leaflet-control-zoom{display:none}</style></head><body><div id="map"></div><script>const coords=${JSON.stringify(list)};const map=L.map('map',{zoomControl:false}).setView([${c.latitude},${c.longitude}],${list.length?16:2});L.tileLayer('${tileUrl}',{maxZoom:19,attribution:'${satellite?'Tiles &copy; Esri':'&copy; OpenStreetMap contributors'}'}).addTo(map);if(coords.length){const ll=coords.map(p=>[p.latitude,p.longitude]);L.circleMarker(ll[0],{radius:7,color:'#fff',fillColor:'#22c55e',fillOpacity:1}).addTo(map);if(ll.length>1){let groups=[];coords.forEach((p,i)=>{if(i===0||p.segment!==coords[i-1].segment)groups.push([]);groups[groups.length-1].push([p.latitude,p.longitude]);});groups.forEach(g=>{if(g.length>1)L.polyline(g,{color:'#f97316',weight:5}).addTo(map)});map.fitBounds(L.latLngBounds(ll),{padding:[40,40]});}}</script></body></html>`;
};

export default function GpsCardioScreen({ workout, userWeightKg, onFinish, onCancel }) {
  const [draft,setDraft]=useState(null),[satellite,setSatellite]=useState(true),[showSplits,setShowSplits]=useState(false);
  const [background,setBackground]=useState(true),[mode,setMode]=useState('walk'),[busy,setBusy]=useState(false),[clock,setClock]=useState(Date.now()),[error,setError]=useState('');
  const busyRef=useRef(false),mounted=useRef(true);
  const [loaded,setLoaded]=useState(false);
  useEffect(()=>{mounted.current=true;let live=true;
    KeepAwakeMod?.activateKeepAwakeAsync?.('forjafit-gps').catch(()=>{});
    recoverGpsDraft().then(d=>{if(live){setDraft(d);if(d){setBackground(d.background);setMode(d.mode);}setLoaded(true);}}).catch(e=>{if(live)setError(e.message);});
    const timer=setInterval(()=>{setClock(Date.now());if(!busyRef.current)readGpsDraft().then(d=>{if(live)setDraft(d);}).catch(e=>{if(live)setError(e.message);});},1000);
    return()=>{live=false;mounted.current=false;clearInterval(timer);try{KeepAwakeMod?.deactivateKeepAwake?.('forjafit-gps');}catch(e){}};
  },[]);
  const perform=async fn=>{if(busyRef.current)return;busyRef.current=true;setBusy(true);setError('');try{await fn();}catch(e){setError(e.message||'Falha ao acessar o GPS.');Alert.alert('GPS',e.message||'Não foi possível concluir a operação.');}finally{busyRef.current=false;if(mounted.current)setBusy(false);}};
  const status=draft?.status||'idle',routeCoords=draft?.routeCoords||[],elevationPoints=routeCoords.map(p=>p.altitude).filter(v=>v!==null&&Number.isFinite(v));
  const elapsedSec=Math.round(gpsElapsed(draft,clock)),distanceKm=(draft?.distanceMeters||0)/1000,interruptions=draft?.interruptions||0,elevGain=draft?.elevGain||0,elevLoss=draft?.elevLoss||0,splits=(draft?.splits||[]).map(s=>({...s,paceStr:formatPace(s.timeSec)}));
  const safeWeight=Number(draft?.weight??userWeightKg)>0?Number(draft?.weight??userWeightKg):null;
  const avgSpeedKmh=elapsedSec>0?distanceKm*3600/elapsedSec:0,avgPaceSecPerKm=distanceKm>0.05?elapsedSec/distanceKm:0;
  const met=avgSpeedKmh>=7.5?8.3:avgSpeedKmh>=5.5?4.3:3.3;
  const caloriesTotal=safeWeight?Math.round(met*safeWeight*elapsedSec/3600):null,caloriesActive=safeWeight?Math.round(Math.max(0,(met-1)*safeWeight*elapsedSec/3600)):null;
  const startTracking=()=>perform(async()=>{triggerLightTap();setDraft(await startGps({workout,weight:safeWeight,mode,background}));setClock(Date.now());});
  const pauseTracking=()=>perform(async()=>{setDraft(await stopGps('paused'));setClock(Date.now());});
  const finishTracking=()=>perform(async()=>{setDraft(await stopGps('finished'));setClock(Date.now());});
  const cancel=()=>{if(!draft){onCancel?.();return;}Alert.alert('Descartar atividade?','O percurso ainda não foi salvo no histórico.',[{text:'Continuar',style:'cancel'},{text:'Descartar',style:'destructive',onPress:()=>perform(async()=>{await discardGps();onCancel?.();})}]);};
  const saveAndExit=()=>perform(async()=>{const latest=await readGpsDraft();if(!latest||latest.status!=='finished')throw new Error('Encerre a atividade antes de salvar.');const sec=Math.round(gpsElapsed(latest)),km=latest.distanceMeters/1000;if(sec<=0)throw new Error('Atividade sem tempo registrado.');
    const speed=km*3600/sec,actualMet=speed>=7.5?8.3:speed>=5.5?4.3:3.3,weight=Number(latest.weight)>0?Number(latest.weight):null;
    const record={id:latest.id,workoutId:latest.workout?.id||'cardio-gps',workoutName:latest.mode==='run'?'Corrida GPS':'Caminhada GPS',activityType:latest.mode==='run'?'Corrida GPS':'Caminhada GPS',mode:latest.mode,type:'cardio',source:'gps',timestamp:latest.endedAt||Date.now(),startedAt:latest.startedAt,endedAt:latest.endedAt,date:dateKey(latest.startedAt),dateLabel:new Date(latest.startedAt).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}),volumeKg:0,distanceKm:km,elapsedSec:sec,durationMin:sec/60,avgPace:formatPace(km?sec/km:0),avgSpeedKmh:speed,elevationGain:Math.round(latest.elevGain),elevationLoss:Math.round(latest.elevLoss),interruptions:latest.interruptions,routeCoords:latest.routeCoords,elevationPoints:latest.routeCoords.map(p=>p.altitude).filter(v=>v!==null&&Number.isFinite(v)),splits:latest.splits.map(s=>({...s,paceStr:formatPace(s.timeSec)})),simplified:latest.simplified,
      ...(weight?{caloriesActive:Math.round((actualMet-1)*weight*sec/3600),caloriesTotal:Math.round(actualMet*weight*sec/3600),weightUsedKg:weight,energyEstimate:{method:'MET-gps-approx-v1',met:actualMet,weightKg:weight,activeKcal:Math.round((actualMet-1)*weight*sec/3600),totalKcal:Math.round(actualMet*weight*sec/3600)}}:{})};
    await onFinish?.(record);
  });

  const elevBars = useMemo(() => {
    const pts = elevationPoints;
    if(!pts.length)return {minE:'—',maxE:'—',bars:[]};
    const minE = Math.min(...pts);
    const maxE = Math.max(...pts);
    const span = Math.max(1, maxE - minE);
    const sampled = pts.length > 36 ? pts.filter((_, i) => i % Math.ceil(pts.length / 36) === 0) : pts;
    return {
      minE: Math.round(minE),
      maxE: Math.round(maxE),
      bars: sampled.map((v) => Math.max(12, Math.round(((v - minE) / span) * 100))),
    };
  }, [elevationPoints]);

  const mapHtml = useMemo(() => buildMapHtml(routeCoords, satellite), [routeCoords.length, routeCoords[routeCoords.length-1]?.timestamp, satellite]);
  const mapSource=useMemo(()=>({html:mapHtml}),[mapHtml]);

  return (
    <View style={styles.container}>
      <WebView
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={r=>r.url==='about:blank'||r.url.startsWith('data:text/html')}
        source={mapSource}
        style={StyleSheet.absoluteFillObject}
        javaScriptEnabled
        domStorageEnabled
      />

      <View style={styles.topOverlay} pointerEvents="box-none">
        <TouchableOpacity style={styles.glassBtn} onPress={cancel} disabled={busy}>
          <BackIcon size={18} color="#fff" />
          <Text style={styles.glassBtnText}>Voltar</Text>
        </TouchableOpacity>
        <View style={styles.brandPill}>
          <Text style={styles.brandForja}>Forja</Text>
          <Text style={styles.brandFit}>Fit</Text>
        </View>
        <TouchableOpacity style={styles.glassBtn} onPress={() => setSatellite((s) => !s)}>
          <LayersIcon size={14} color="#fff" />
          <Text style={styles.glassBtnText}>{satellite ? 'Ruas' : 'Satélite'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.bottomOverlay} pointerEvents="box-none">
        {status === 'finished' && (
          <View style={styles.doneBanner}>
            <Text style={styles.doneTitle}>✓ Atividade concluída!</Text>
            <Text style={styles.doneSub}>{formatHMS(elapsedSec)} • {interruptions} interrupção(ões)</Text>
          </View>
        )}

        <View style={styles.grid}>
          <View style={styles.glassCard}>
            <Text style={styles.metricLabel}>Distância</Text>
            <Text style={[styles.metricValue, { color: COLORS.orange }]}>{distanceKm.toFixed(2).replace('.', ',')} km</Text>
          </View>
          <View style={styles.glassCard}>
            <Text style={styles.metricLabel}>Tempo ativo</Text>
            <Text style={styles.metricValue}>{formatHMS(elapsedSec)}</Text>
          </View>
          <View style={styles.glassCard}>
            <Text style={styles.metricLabel}>Pace médio</Text>
            <Text style={styles.metricValue}>{formatPace(avgPaceSecPerKm)}</Text>
          </View>
          <View style={styles.glassCard}>
            <Text style={styles.metricLabel}>Vel. média</Text>
            <Text style={styles.metricValue}>{avgSpeedKmh.toFixed(1).replace('.', ',')} km/h</Text>
          </View>
          <View style={styles.glassCard}>
            <Text style={styles.metricLabel}>Elevação</Text>
            <Text style={[styles.metricValue, { color: '#4ade80' }]}>+{Math.round(elevGain)} / -{Math.round(elevLoss)}m</Text>
          </View>
          <View style={styles.glassCard}>
            <Text style={styles.metricLabel}>Calorias</Text>
            <Text style={[styles.metricValue, { color: COLORS.orange }]}>{safeWeight?caloriesActive+' / '+caloriesTotal+' kcal':'Peso não informado'}</Text>
          </View>
        </View>

        <View style={styles.glassPanel}>
          <View style={styles.elevHeader}>
            <Text style={styles.panelTitle}>Elevação</Text>
            <Text style={styles.elevBounds}>{elevBars.minE}m – {elevBars.maxE}m • {safeWeight?safeWeight+' kg':'Sem peso'}</Text>
          </View>
          <View style={styles.elevChart}>
            {elevBars.bars.map((pct, i) => <View key={i} style={[styles.elevBar, { height: `${pct}%` }]} />)}
          </View>
        </View>

        {showSplits && (
          <View style={styles.glassPanel}>
            <Text style={styles.panelTitle}>Parciais por km</Text>
            <ScrollView style={{ maxHeight: 110 }}>
              {splits.length === 0 ? (
                <Text style={styles.emptySplits}>As parciais aparecem a cada 1 km concluído.</Text>
              ) : splits.map((sp) => (
                <View key={`km-${sp.km}`} style={styles.splitRow}>
                  <Text style={styles.splitTd}>Km {sp.km}</Text>
                  <Text style={styles.splitTd}>{formatHMS(sp.timeSec)}</Text>
                  <Text style={styles.splitTd}>{sp.paceStr}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        )}

        {(error||draft?.error)&&<View style={styles.glassPanel}><Text style={styles.doneSub}>{error||draft.error}</Text></View>}
        {(status==='idle'||status==='paused')&&<View style={styles.glassPanel}>
          {status==='idle'&&<View style={styles.actionsRow}>{[['walk','Caminhada'],['run','Corrida']].map(([v,label])=><TouchableOpacity disabled={busy} key={v} style={[styles.glassBtn,{borderColor:mode===v?'#f97316':'#ffffff40'}]} onPress={()=>setMode(v)}><Text style={styles.glassBtnText}>{label}</Text></TouchableOpacity>)}</View>}
          <TouchableOpacity disabled={busy} onPress={()=>setBackground(b=>!b)}><Text style={styles.glassBtnText}>Segundo plano: {background?'ATIVADO':'DESATIVADO'}</Text><Text style={styles.doneSub}>{background?'Usa notificação persistente; exige autorização de localização.':'Registra somente com o app aberto.'}</Text></TouchableOpacity>
        </View>}
        {status==='tracking'&&<View style={styles.glassPanel}><Text style={styles.glassBtnText}>{draft?.background?'GPS ativo em segundo plano':'GPS ativo somente em primeiro plano'}</Text></View>}
        <View style={styles.actionsRow}>
          <TouchableOpacity style={styles.glassBtn} onPress={() => setShowSplits((v) => !v)}>
            <Text style={styles.glassBtnText}>{showSplits ? 'Ocultar km' : 'Parciais'}</Text>
          </TouchableOpacity>
          {status === 'idle' && (
            <TouchableOpacity style={styles.primaryBtn} onPress={startTracking} disabled={busy||!loaded}>
              <PlayIcon size={16} color="#fff" /><Text style={styles.primaryBtnText}>Iniciar GPS</Text>
            </TouchableOpacity>
          )}
          {status === 'tracking' && (
            <>
              <TouchableOpacity style={styles.pauseBtn} onPress={pauseTracking} disabled={busy}>
                <PauseIcon size={16} color="#fff" /><Text style={styles.primaryBtnText}>Pausar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.stopBtn} onPress={finishTracking} disabled={busy}>
                <StopIcon size={15} color="#fff" /><Text style={styles.primaryBtnText}>Encerrar</Text>
              </TouchableOpacity>
            </>
          )}
          {status === 'paused' && (
            <>
              <TouchableOpacity style={styles.primaryBtn} onPress={startTracking} disabled={busy||!loaded}>
                <PlayIcon size={16} color="#fff" /><Text style={styles.primaryBtnText}>Retomar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.stopBtn} onPress={finishTracking} disabled={busy}>
                <StopIcon size={15} color="#fff" /><Text style={styles.primaryBtnText}>Encerrar</Text>
              </TouchableOpacity>
            </>
          )}
          {status === 'finished' && (
            <TouchableOpacity style={styles.primaryBtn} onPress={saveAndExit} disabled={busy}>
              <Text style={styles.primaryBtnText}>Salvar no histórico</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0f17' },
  topOverlay: {
    position: 'absolute', top: 14, left: 12, right: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  bottomOverlay: {
    position: 'absolute', left: 10, right: 10, bottom: 14,
  },
  glassBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(11, 15, 23, 0.52)',
    borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
  },
  glassBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  brandPill: {
    flexDirection: 'row', alignItems: 'baseline',
    backgroundColor: 'rgba(11, 15, 23, 0.52)',
    borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12,
  },
  brandForja: { color: '#fff', fontSize: 17, fontWeight: '900', letterSpacing: 1 },
  brandFit: { color: COLORS.orange, fontSize: 17, fontWeight: '900', letterSpacing: 1 },
  doneBanner: {
    backgroundColor: 'rgba(16, 185, 129, 0.25)',
    borderWidth: 1, borderColor: '#22c55e',
    borderRadius: 12, padding: 10, marginBottom: 8,
  },
  doneTitle: { color: '#4ade80', fontSize: 15, fontWeight: '900' },
  doneSub: { color: '#e5e7eb', fontSize: 12, marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6, marginBottom: 8 },
  glassCard: {
    width: '32%',
    backgroundColor: 'rgba(11, 15, 23, 0.52)',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.18)',
    padding: 8,
  },
  metricLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 10, fontWeight: '700' },
  metricValue: { color: '#fff', fontSize: 13, fontWeight: '900', marginTop: 2 },
  glassPanel: {
    backgroundColor: 'rgba(11, 15, 23, 0.52)',
    borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.18)',
    padding: 9, marginBottom: 8,
  },
  elevHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  panelTitle: { color: '#fff', fontSize: 12, fontWeight: '800' },
  elevBounds: { color: 'rgba(255,255,255,0.78)', fontSize: 10, fontWeight: '700' },
  elevChart: { height: 42, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  elevBar: { flex: 1, backgroundColor: '#22c55e', borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  splitRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  splitTd: { color: '#fff', fontSize: 12, fontWeight: '700' },
  emptySplits: { color: 'rgba(255,255,255,0.75)', fontSize: 11, paddingVertical: 4 },
  actionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  primaryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: COLORS.orange, paddingVertical: 12, borderRadius: 12 },
  pauseBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#d97706', paddingVertical: 12, borderRadius: 12 },
  stopBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#dc2626', paddingVertical: 12, borderRadius: 12 },
  primaryBtnText: { color: '#fff', fontSize: 13, fontWeight: '900' },
});
