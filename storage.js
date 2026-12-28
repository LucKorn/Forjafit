import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { INITIAL_DATA } from './initialData';
import { isLegacyBackup, convertLegacyBackup } from './migrateLegacy';

const LOCAL_KEY = '@forjafit_data_v1';
const AUTO_KEY = '@forjafit_auto_backup_v1';
const BEFORE_RESTORE_KEY = '@forjafit_before_restore_v1';
const FILE_POINTER='@forjafit_data_file_v2';
const RESTORE_POINTER='@forjafit_restore_file_v2';
const VERSION = 'forjafit-full-v1';
const encoding = FileSystem.EncodingType.UTF8;
const SAF = FileSystem.StorageAccessFramework;
let localQueue = Promise.resolve(), autoQueue = Promise.resolve();

const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const array = x => Array.isArray(x) ? x : [];
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-') + '-' + Math.random().toString(36).slice(2,7);
function requireRecords(value, label) {
  if (!Array.isArray(value) || value.some(x => !isObject(x))) throw new Error(label + ' inválido no backup.');
}
export function validateBackup(data, full = false) {
  if (!isObject(data)) throw new Error('Arquivo JSON inválido.');
  if (data._version && data._version !== VERSION) throw new Error('Versão de backup não reconhecida.');
  if (data._version === VERSION) full = true;
  requireRecords(data.workouts, 'Fichas');
  for (const w of data.workouts) {
    if (!Array.isArray(w.exercises) || w.exercises.some(e => !isObject(e))) throw new Error('Exercícios inválidos numa ficha.');
    if (w.exercises.some(e => e.sets !== undefined && (!Array.isArray(e.sets) || e.sets.some(s => !isObject(s))))) throw new Error('Séries inválidas numa ficha.');
  }
  for (const k of ['history', 'bodyHistory']) {
    if (full || Object.prototype.hasOwnProperty.call(data, k)) requireRecords(data[k], k);
  }
  if ((full || data.bodyProfile !== undefined) && !isObject(data.bodyProfile)) throw new Error('Perfil corporal inválido no backup.');
  for (const h of array(data.history)) {
    if (h.exercises !== undefined && (!Array.isArray(h.exercises) || h.exercises.some(e => !isObject(e)))) throw new Error('Histórico de exercícios inválido.');
    if (Array.isArray(h.exercises) && h.exercises.some(e => isObject(e) && e.sets !== undefined && (!Array.isArray(e.sets) || e.sets.some(s => !isObject(s))))) throw new Error('Séries inválidas no histórico.');
  }
  return data;
}
export function isCompleteBackup(data) {
  return Array.isArray(data.history) && Array.isArray(data.bodyHistory) && isObject(data.bodyProfile);
}
function clean(data) {
  const { _version, _exportedAt, ...rest } = data;
  return rest;
}
export function createBackupPayload(data) {
  validateBackup(data, true);
  return {...clean(data), _version: VERSION, _exportedAt: new Date().toISOString()};
}
function recordKey(item, prefix) {
  if (item.id != null && String(item.id)) return 'id:' + String(item.id);
  if (item.runId) return 'run:' + String(item.runId);
  // Old records lacking an ID: use the full object to avoid collapsing distinct sessions.
  const stable = v => Array.isArray(v) ? v.map(stable) : isObject(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, stable(v[k])])) : v;
  return prefix + ':' + JSON.stringify(stable(item));
}
function normalizeCoords(session) {
  for (const raw of [session?.routeCoords, session?.route, session?.coords, session?.points, session?.path]) {
    let list = raw;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_) { continue; } }
    if (Array.isArray(list) && list.length) return list;
  }
  return [];
}
function mergeSession(local, incoming) {
  const rec = {...incoming, ...local};
  const a = normalizeCoords(local), b = normalizeCoords(incoming);
  if (a.length || b.length) rec.routeCoords = a.length >= b.length ? a : b;
  for (const key of ['elevationPoints', 'splits', 'exercises']) {
    const a = array(local[key]), b = array(incoming[key]);
    if (a.length || b.length) rec[key] = a.length >= b.length ? a : b;
  }
  return rec;
}
function mergeRecords(local, incoming, prefix, resolve) {
  const map = new Map();
  for (const x of array(local)) map.set(recordKey(x, prefix), x);
  for (const x of array(incoming)) {
    const key = recordKey(x, prefix);
    map.set(key, map.has(key) ? resolve(map.get(key), x) : x);
  }
  return Array.from(map.values());
}
export function mergeAppData(local, imported) {
  validateBackup(imported);
  const incoming = clean(imported);
  if (!local) return validateBackup(incoming, true);
  // Preserve local settings and history. Imported definitions win for matching ficha IDs.
  const ret = {...incoming, ...local};
  ret.workouts = mergeRecords(local.workouts, incoming.workouts, 'ficha', (a, b) => ({...a, ...b}));
  ret.history = mergeRecords(local.history, incoming.history, 'history', mergeSession)
    .sort((a,b) => (Number(b.timestamp)||0) - (Number(a.timestamp)||0));
  ret.bodyHistory = mergeRecords(local.bodyHistory, incoming.bodyHistory, 'body', (a,b) => ({...b,...a}))
    .sort((a,b) => (Number(b.timestamp)||0) - (Number(a.timestamp)||0));
  return validateBackup(ret, true);
}
export function replaceFromBackup(imported) {
  return validateBackup(clean(validateBackup(imported, true)), true);
}
async function readLocalSnapshot(pointer,legacyKey){
  const rawPointer=await AsyncStorage.getItem(pointer);
  if(rawPointer!==null){
    const p=JSON.parse(rawPointer);
    if(![0,1].includes(p.slot))throw new Error('Índice local inválido.');
    return FileSystem.readAsStringAsync(snapshotPath(pointer,p.slot),{encoding});
  }
  return AsyncStorage.getItem(legacyKey);
}
function snapshotPath(key,slot){
  if(!FileSystem.documentDirectory)throw new Error('Armazenamento de documentos indisponível.');
  return FileSystem.documentDirectory+(key===FILE_POINTER?'forjafit-data-':'forjafit-before-restore-')+slot+'.json';
}
async function writeLocalSnapshot(pointer,serialized){
  const raw=await AsyncStorage.getItem(pointer),p=raw?JSON.parse(raw):null;
  if(p&&![0,1].includes(p.slot))throw new Error('Índice local inválido.');
  const slot=p?.slot===0?1:0;
  await writeVerified(snapshotPath(pointer,slot),serialized);
  await AsyncStorage.setItem(pointer,JSON.stringify({slot}));
}
export async function loadAppData() {
  const raw=await readLocalSnapshot(FILE_POINTER,LOCAL_KEY);
  if(raw===null)return null;
  const rawData=JSON.parse(raw);
  if(!isObject(rawData))throw new Error('Banco local inválido.');
  const data=validateBackup(clean(rawData));
  return validateBackup({...INITIAL_DATA,...data},true);
}
export function saveAppData(data) {
  const payload={...validateBackup(data,true),_updatedAt:Date.now()};
  const serialized=JSON.stringify(payload);
  const write=localQueue.catch(()=>{}).then(async()=>{await writeLocalSnapshot(FILE_POINTER,serialized);return JSON.parse(serialized);});
  localQueue=write;return write;
}
export async function preserveBeforeRestore(data) {
  await writeLocalSnapshot(RESTORE_POINTER,JSON.stringify(createBackupPayload(data)));
}
export async function exportPreviousBackup() {
  const raw=await readLocalSnapshot(RESTORE_POINTER,BEFORE_RESTORE_KEY);
  if(!raw)throw new Error('Ainda não existe uma cópia anterior a uma restauração.');
  return exportFullBackup(validateBackup(JSON.parse(raw),true));
}
async function writeVerified(uri, contents) {
  await FileSystem.writeAsStringAsync(uri, contents, {encoding});
  const stored = await FileSystem.readAsStringAsync(uri, {encoding});
  if (stored !== contents) throw new Error('Não foi possível conferir o arquivo gravado.');
}
export async function exportFullBackup(appData) {
  if (!await Sharing.isAvailableAsync()) throw new Error('Compartilhamento indisponível. Use Salvar em pasta.');
  const uri = FileSystem.cacheDirectory + 'forjafit_backup_' + stamp() + '.json';
  await writeVerified(uri, JSON.stringify(createBackupPayload(appData)));
  await Sharing.shareAsync(uri, {mimeType:'application/json', dialogTitle:'Compartilhar backup ForjaFit'});
  return uri;
}
export async function saveBackupToFolder(appData) {
  const permission = await SAF.requestDirectoryPermissionsAsync();
  if (!permission.granted) return null;
  const uri = await SAF.createFileAsync(permission.directoryUri, 'ForjaFit-backup-' + stamp(), 'application/json');
  await writeVerified(uri, JSON.stringify(createBackupPayload(appData)));
  return uri;
}
export async function pickBackup() {
  const result = await DocumentPicker.getDocumentAsync({type:['application/json','*/*'],copyToCacheDirectory:true});
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  const content = await FileSystem.readAsStringAsync(result.assets[0].uri,{encoding});
  const parsed = JSON.parse(content);
  return validateBackup(isLegacyBackup(parsed) ? convertLegacyBackup(parsed) : parsed);
}
export async function getAutoBackupConfig() {
  const raw = await AsyncStorage.getItem(AUTO_KEY);
  if (!raw) return null;
  const config = JSON.parse(raw);
  if (!isObject(config) || typeof config.directoryUri !== 'string' || typeof config.tag !== 'string' ||
      !Array.isArray(config.slots) || config.slots.length !== 2 || ![0,1].includes(config.active) ||
      typeof config.slots[config.active] !== 'string') throw new Error('Configuração de backup inválida. Escolha novamente a pasta.');
  return config;
}
function enqueueAuto(operation) {
  const next = autoQueue.catch(() => {}).then(operation);
  autoQueue = next;
  return next;
}
async function writeAuto(config, data) {
  const slot = config.active === 0 ? 1 : 0;
  const slots = [...config.slots];
  const previousInactive = slots[slot];
  // A fresh file avoids providers which fail to truncate a shorter JSON.
  // Both existing verified snapshots remain intact until the new one is verified.
  const fresh = await SAF.createFileAsync(config.directoryUri,
    'ForjaFit-auto-' + config.tag + '-' + (slot===0?'A':'B') + '-' + stamp(), 'application/json');
  slots[slot] = fresh;
  const next = {...config,slots,active:slot,lastSaved:new Date().toISOString()};
  try {
    await writeVerified(fresh, JSON.stringify(createBackupPayload(data)));
    await AsyncStorage.setItem(AUTO_KEY,JSON.stringify(next));
  } catch (e) {
    // Keep the previous committed files, even if cleanup is not supported.
    try { await FileSystem.deleteAsync(fresh, {idempotent:true}); } catch (_) {}
    throw e;
  }
  // Clean up only the known obsolete slot, never the last confirmed snapshot.
  if (previousInactive && previousInactive !== fresh && previousInactive !== config.slots[config.active]) {
    try { await FileSystem.deleteAsync(previousInactive,{idempotent:true}); } catch (_) {}
  }
  return next;
}
export async function enableAutomaticBackup(appData) {
  const permission = await SAF.requestDirectoryPermissionsAsync();
  if (!permission.granted) return null;
  return enqueueAuto(() => writeAuto({directoryUri:permission.directoryUri,tag:stamp(),slots:[null,null],active:-1,lastSaved:null},appData));
}
export function syncAutomaticBackup(appData) {
  // Snapshot now, not when the queue eventually runs.
  const snapshot = JSON.parse(JSON.stringify(appData));
  return enqueueAuto(async () => {
    const config = await getAutoBackupConfig();
    return config ? writeAuto(config,snapshot) : null;
  });
}
export function disableAutomaticBackup() {
  // Existing files are retained.
  return enqueueAuto(() => AsyncStorage.removeItem(AUTO_KEY));
}
