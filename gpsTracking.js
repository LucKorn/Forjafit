import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import {Platform,PermissionsAndroid} from 'react-native';
export const GPS_TASK='forjafit-location-v2';
const KEY='@forjafit_gps_draft_v2';
let queue=Promise.resolve(),watch=null;
const maxRoute=6500;
export const gpsElapsed=(d,at=Date.now())=>Math.max(0,Math.round((d?.activeMs||0)+(d?.status==='tracking'?Math.max(0,at-d.activeStartedAt):0))/1000);
function serial(fn){const next=queue.catch(()=>{}).then(fn);queue=next;return next;}
export async function readGpsDraft(){const raw=await AsyncStorage.getItem(KEY);return raw?JSON.parse(raw):null;}
async function write(d){await AsyncStorage.setItem(KEY,JSON.stringify(d));return d;}
const rad=x=>x*Math.PI/180;
function distance(a,b){const q=Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;return 6371000*2*Math.atan2(Math.sqrt(Math.min(1,q)),Math.sqrt(Math.max(0,1-q)));}
export function appendLocations(d,locations){
  if(!d||d.status!=='tracking')return d;
  for(const loc of [...(locations||[])].sort((a,b)=>a.timestamp-b.timestamp)){
    const c=loc.coords,t=Number(loc.timestamp);
    if(!c||!Number.isFinite(t)||t<d.activeStartedAt||t<=(d.lastTimestamp||0)||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude)||Math.abs(c.latitude)>90||Math.abs(c.longitude)>180||!Number.isFinite(c.accuracy)||c.accuracy>35)continue;
    const prev=d.lastPoint,dt=prev?(t-prev.timestamp)/1000:0,pt={latitude:c.latitude,longitude:c.longitude,altitude:typeof c.altitude==='number'&&Number.isFinite(c.altitude)?c.altitude:null,segment:d.segment,timestamp:t};
    const step=prev?distance(prev,pt):0;
    if(prev&&dt<=0)continue;
    // A long signal gap starts a segment, avoiding artificial straight-line distance.
    if(prev&&dt>35){d.segment++;pt.segment=d.segment;d.interruptions++;d.lastAlt=null;}
    else if(prev&&step<2){continue;}
    else if(prev&&step/dt>15){continue;}
    else if(prev){
      const old=d.distanceMeters;d.distanceMeters+=step;
      const a=Math.floor(old/1000),b=Math.floor(d.distanceMeters/1000),active=gpsElapsed(d,t);
      for(let i=a+1;i<=b;i++){const fraction=(i*1000-old)/step,splitEnd=Math.max(0,active-dt*(1-fraction)),timeSec=Math.max(1,Math.round(splitEnd-d.lastSplitTime));d.splits.push({km:i,timeSec,distanceKm:1});d.lastSplitTime=splitEnd;}
    }
    d.lastPoint=pt;d.lastTimestamp=t;
    if(pt.altitude!==null){if(d.lastAlt!==null&&d.lastAlt!==undefined){const diff=pt.altitude-d.lastAlt;if(Math.abs(diff)>=3){if(diff>0)d.elevGain+=diff;else d.elevLoss-=diff;d.lastAlt=pt.altitude;}}else d.lastAlt=pt.altitude;}
    pt.meters=d.distanceMeters;pt.seconds=gpsElapsed(d,t);
    d.routeCoords.push(pt);
    // Retain segment endpoints and newest points when large; metrics remain exact for accepted steps.
    if(d.routeCoords.length>maxRoute){const r=d.routeCoords,tail=r.slice(-500),head=r.slice(0,-500),reduced=head.filter((p,i)=>i%2===0||i===head.length-1||(i>0&&p.segment!==head[i-1].segment)||(i<head.length-1&&p.segment!==head[i+1].segment));d.routeCoords=[...reduced,...tail];if(d.routeCoords.length>maxRoute)d.routeCoords=d.routeCoords.filter((p,i)=>i===0||i===d.routeCoords.length-1||i%2===0);d.simplified=true;}
  }
  return d;
}
export function receiveLocations(locations){return serial(async()=>{const d=await readGpsDraft();if(d?.status!=='tracking')return d;return write(appendLocations(d,locations));});}
if(!TaskManager.isTaskDefined(GPS_TASK))TaskManager.defineTask(GPS_TASK,async({data,error})=>{if(error){await serial(async()=>{const d=await readGpsDraft();if(d?.status==='tracking')await write({...d,error:'GPS interrompido: '+(error.message||'sinal indisponível')});});return;}if(data?.locations?.length)await receiveLocations(data.locations);});
async function stopNative(){if(watch){watch.remove();watch=null;}if(await Location.hasStartedLocationUpdatesAsync(GPS_TASK))await Location.stopLocationUpdatesAsync(GPS_TASK);}
export async function recoverGpsDraft(){
  const d=await readGpsDraft();if(!d||d.status!=='tracking')return d;
  const running=await Location.hasStartedLocationUpdatesAsync(GPS_TASK).catch(()=>false);
  if(running&&d.background)return d;
  if(watch)return d;
  return serial(async()=>{const current=await readGpsDraft();if(current?.status!=='tracking')return current;const end=Math.max(current.activeStartedAt,current.lastTimestamp||current.activeStartedAt);return write({...current,status:'paused',activeMs:current.activeMs+Math.max(0,end-current.activeStartedAt),activeStartedAt:0,lastPoint:null,lastAlt:null,interruptions:current.interruptions+1,error:'Registro recuperado. Retome a atividade para continuar.'});});
}
export async function startGps({workout,weight,mode,background}){
  const fg=await Location.requestForegroundPermissionsAsync();if(!fg.granted)throw new Error('Autorize a localização durante o uso do ForjaFit.');
  if(background&&Platform.OS!=='android')throw new Error('Segundo plano configurado para Android.');
  const pre=await readGpsDraft();
  if(pre?.status==='tracking'||pre?.status==='finished')throw new Error('Encerre ou salve a atividade anterior primeiro.');
  if(background&&Platform.OS==='android'&&Number(Platform.Version)>=33&&PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS){
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(()=>{});
  }
  await stopNative();
  const d=await serial(async()=>{const old=await readGpsDraft();if(old?.status==='finished')throw new Error('Salve ou descarte a atividade anterior.');
    if(old?.status==='tracking')throw new Error('Já existe um GPS em andamento.');
    const now=Date.now(),base=old||{id:'cardio-'+now,workout,weight,mode,startedAt:now,activeMs:0,routeCoords:[],distanceMeters:0,elevGain:0,elevLoss:0,lastAlt:null,segment:-1,interruptions:0,splits:[],lastSplitTime:0};
    return write({...base,status:'tracking',background:!!background,activeStartedAt:now,segment:base.segment+1,lastPoint:null,lastAlt:null,error:''});});
  try{
    const options={accuracy:Location.Accuracy.BestForNavigation,timeInterval:2000,distanceInterval:3};
    if(background)await Location.startLocationUpdatesAsync(GPS_TASK,{...options,foregroundService:{notificationTitle:'ForjaFit · GPS ativo',notificationBody:'Seu treino está sendo registrado. Abra o ForjaFit para pausar ou encerrar.',notificationColor:'#f97316',killServiceOnDestroy:false}});
    else watch=await Location.watchPositionAsync(options,loc=>receiveLocations([loc]).catch(()=>{}));
    return d;
  }catch(e){await stopGps('paused').catch(()=>{});throw e;}
}
export async function stopGps(status='paused'){
  // Stop the native source first; do not present a successful stop if it failed.
  await stopNative();
  return serial(async()=>{const d=await readGpsDraft();if(!d)return null;if(d.status==='finished')return d;
    const now=Date.now(),activeMs=d.status==='tracking'?d.activeMs+Math.max(0,now-d.activeStartedAt):d.activeMs;
    return write({...d,status,activeMs,activeStartedAt:0,lastPoint:null,lastAlt:null,interruptions:d.interruptions+(status==='paused'&&d.status==='tracking'?1:0),endedAt:status==='finished'?now:undefined});});
}
export async function discardGps(){await stopNative();return serial(()=>AsyncStorage.removeItem(KEY));}
