// Google Drive app-specific backups. OAuth is authorized through Android Google Play Services.
// No client secret, password or access token is stored in the ForjaFit database.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Platform} from 'react-native';
import {GoogleSignin} from '@react-native-google-signin/google-signin';
import * as Crypto from 'expo-crypto';
import {createBackupPayload,validateBackup} from './storage';
const SCOPE='https://www.googleapis.com/auth/drive.appdata';
const KEY='@forjafit_drive_config_v2',DEVICE_KEY='@forjafit_drive_device_v2',BOUND_KEY='@forjafit_drive_owner_v2';
const API='https://www.googleapis.com/drive/v3/files',UPLOAD='https://www.googleapis.com/upload/drive/v3/files';
let configured=false,queue=Promise.resolve();
export const driveAvailable=()=>Platform.OS==='android'&&process.env.EXPO_PUBLIC_FORJAFIT_GOOGLE_SIGNING_READY==='true';
function configure(){if(!driveAvailable())throw new Error('Google Drive requer o APK Android com assinatura privada configurada no GitHub Actions. O backup local continua disponível.');if(!configured){GoogleSignin.configure({scopes:[SCOPE],offlineAccess:false});configured=true;}}
function serial(fn){const task=queue.catch(()=>{}).then(fn);queue=task;return task;}
export async function getDriveConfig(){const raw=await AsyncStorage.getItem(KEY);if(!raw)return null;const c=JSON.parse(raw);if(typeof c.accountId!=='string'||typeof c.email!=='string')throw new Error('Configuração Google inválida. Reconecte sua conta.');return c;}
async function saveConfig(c){await AsyncStorage.setItem(KEY,JSON.stringify(c));return c;}
async function assertOwner(account,claim=false){
  const bound=await AsyncStorage.getItem(BOUND_KEY);
  if(bound&&bound!==account.accountId)throw new Error('Este ForjaFit está vinculado a outra conta Google. Reconecte a conta original. Os dados locais não foram alterados.');
  if(!bound&&claim)await AsyncStorage.setItem(BOUND_KEY,account.accountId);
}
async function deviceId(){let id=await AsyncStorage.getItem(DEVICE_KEY);if(!id){id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);await AsyncStorage.setItem(DEVICE_KEY,id);}return id;}
function identity(user){return user?.user?.id&&user.user.email?{accountId:String(user.user.id),email:user.user.email}:null;}
async function auth(expected){configure();let user=GoogleSignin.getCurrentUser();if(!user){const response=await GoogleSignin.signInSilently();if(response.type!=='success')throw new Error('Conecte novamente sua conta Google.');user=response.data;}
  const account=identity(user);if(!account||account.accountId!==expected.accountId)throw new Error('Conta Google diferente da autorizada. Nenhum dado foi enviado.');
  await assertOwner(account);
  if(!user.scopes?.includes(SCOPE))throw new Error('Autorize o acesso aos backups do ForjaFit no Google Drive.');
  const {accessToken}=await GoogleSignin.getTokens();if(!accessToken)throw new Error('Autorização Google indisponível.');return accessToken;}
async function request(token,url,opts={}){
  const response=await fetch(url,{...opts,headers:{Authorization:'Bearer '+token,...opts.headers}});
  if(!response.ok){if(response.status===401){await GoogleSignin.clearCachedAccessToken(token).catch(()=>{});throw new Error('Sessão Google expirada. Tente novamente.');}if(response.status===403)throw new Error('O Drive recusou o acesso. Confira a autorização e se a API Google Drive está habilitada.');throw new Error('Google Drive indisponível (HTTP '+response.status+').');}
  return response;
}
async function list(token){
  const files=[];let pageToken;
  do{
    const query="trashed = false and name contains 'ForjaFit-backup-'";
    const url=API+'?spaces=appDataFolder&q='+encodeURIComponent(query)+'&orderBy=createdTime%20desc&pageSize=100&fields='+encodeURIComponent('nextPageToken,files(id,name,createdTime,modifiedTime,size,appProperties)')+(pageToken?'&pageToken='+encodeURIComponent(pageToken):'');
    const r=await (await request(token,url)).json();files.push(...(Array.isArray(r.files)?r.files:[]));pageToken=r.nextPageToken;
  }while(pageToken&&files.length<1000);
  return files.filter(f=>f?.id&&f?.appProperties?.forjafitFormat==='forjafit-full-v1'&&f?.appProperties?.forjafitVerified==='yes');
}
async function upload(c,data,force=false){
  const {_updatedAt,_exportedAt,_version,...stable}=data;
  const checksum=await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,JSON.stringify(stable));
  if(!force&&c.lastChecksum===checksum)return c;
  const token=await auth(c),payload=JSON.stringify(createBackupPayload(data)),device=await deviceId(),tag=new Date().toISOString().replace(/[:.]/g,'-')+'-'+Math.random().toString(36).slice(2,8),boundary='forjafit-'+tag;
  const metadata={name:'ForjaFit-backup-'+tag+'.json',parents:['appDataFolder'],mimeType:'application/json',appProperties:{forjafitFormat:'forjafit-full-v1',forjafitDevice:device}};
  const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+payload+'\r\n--'+boundary+'--\r\n';
  const created=await (await request(token,UPLOAD+'?uploadType=multipart&fields=id,name,createdTime',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body})).json();
  if(!created.id)throw new Error('Arquivo não confirmado pelo Google Drive.');
  const verified=await (await request(token,API+'/'+encodeURIComponent(created.id)+'?alt=media')).text();
  if(verified!==payload)throw new Error('Não foi possível verificar o conteúdo enviado. As cópias anteriores permanecem no Drive.');
    await request(token,API+'/'+encodeURIComponent(created.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({appProperties:{...metadata.appProperties,forjafitVerified:'yes'}})});
  const next=await saveConfig({...c,lastChecksum:checksum,lastBackup:new Date().toISOString(),lastFile:created.id});
  // Keep the newest two for this installation, never remove another device's copies.
  try{
    const files=(await list(token)).filter(f=>f.appProperties?.forjafitDevice===device);
    const keep=new Set([created.id,...files.filter(f=>f.id!==created.id).slice(0,1).map(f=>f.id)]);
    for(const f of files)if(!keep.has(f.id))await request(token,API+'/'+encodeURIComponent(f.id),{method:'DELETE'});
  }catch(e){/* Verified backup succeeded; old snapshots are not required to be deleted. */}
  return next;
}
export function connectDrive(){return serial(async()=>{
  configure();await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog:true});
  const response=await GoogleSignin.signIn();if(response.type!=='success')return null;let user=response.data;
  if(!user.scopes?.includes(SCOPE)){const added=await GoogleSignin.addScopes({scopes:[SCOPE]});if(added?.type!=='success')return null;user=added.data;}
  const account=identity(user);if(!account)throw new Error('Conta Google não identificada.');
  const c={...account,enabled:false,lastBackup:null,lastFile:null};const old=await getDriveConfig();
  try{await assertOwner(account);await list(await auth(c));}catch(e){
    // A rejected account must never become the upload destination.
    await GoogleSignin.signOut().catch(()=>{});throw e;
  }
  // One local owner per installation; the Drive permission never changes the local base.
  await assertOwner(account,true);
  return saveConfig(old?.accountId===c.accountId?{...old,enabled:false,email:c.email}:c);
});}
export function disconnectDrive(){return serial(async()=>{await AsyncStorage.removeItem(KEY);configure();await GoogleSignin.signOut();});}
export function disableDriveBackup(){return serial(async()=>{const c=await getDriveConfig();return c?saveConfig({...c,enabled:false}):null;});}
export function enableDriveBackup(data){const snapshot=JSON.parse(JSON.stringify(data));return serial(async()=>{const c=await getDriveConfig();if(!c)throw new Error('Conecte primeiro sua conta Google.');return upload({...c,enabled:true},snapshot,true);});}
export function syncDriveBackup(data,force=false){const snapshot=JSON.parse(JSON.stringify(data));return serial(async()=>{const c=await getDriveConfig();return c?.enabled?upload(c,snapshot,force):c;});}
export function listDriveBackups(){return serial(async()=>{const c=await getDriveConfig();if(!c)throw new Error('Conecte primeiro sua conta Google.');return list(await auth(c));});}
export function downloadDriveBackup(fileId){return serial(async()=>{const c=await getDriveConfig();if(!c)throw new Error('Conecte primeiro sua conta Google.');const token=await auth(c),files=await list(token);if(!files.some(f=>f.id===fileId))throw new Error('Backup não localizado nesta conta.');return validateBackup(await (await request(token,API+'/'+encodeURIComponent(fileId)+'?alt=media')).json(),true);});}
