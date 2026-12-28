import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';

const LOCAL_KEY = '@forjafit_data_v1';

const normalizeCoords = (session) => {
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
      return parsed;
    }
  }
  return [];
};

const mergeHistoryPreservingRoutes = (localHistory = [], remoteHistory = []) => {
  const localArr = Array.isArray(localHistory) ? localHistory : [];
  const remoteArr = Array.isArray(remoteHistory) ? remoteHistory : [];

  const localById = new Map();
  localArr.forEach((item, i) => {
    const key = item?.id ?? `local-${i}-${item?.timestamp ?? 0}`;
    localById.set(key, item);
  });

  const mergedById = new Map();

  remoteArr.forEach((remoteItem, i) => {
    const key = remoteItem?.id ?? `remote-${i}-${remoteItem?.timestamp ?? 0}`;
    const localItem = localById.get(key);
    if (!localItem) {
      mergedById.set(key, remoteItem);
      return;
    }

    const remoteCoords = normalizeCoords(remoteItem);
    const localCoords = normalizeCoords(localItem);
    const bestCoords = remoteCoords.length >= localCoords.length ? remoteCoords : localCoords;

    mergedById.set(key, {
      ...localItem,
      ...remoteItem,
      routeCoords:
        bestCoords.length > 0
          ? bestCoords
          : remoteItem.routeCoords || localItem.routeCoords || [],
      elevationPoints:
        Array.isArray(remoteItem?.elevationPoints) && remoteItem.elevationPoints.length > 0
          ? remoteItem.elevationPoints
          : localItem?.elevationPoints || [],
      splits:
        Array.isArray(remoteItem?.splits) && remoteItem.splits.length > 0
          ? remoteItem.splits
          : localItem?.splits || [],
    });
  });

  localById.forEach((localItem, key) => {
    if (!mergedById.has(key)) {
      mergedById.set(key, localItem);
    }
  });

  return Array.from(mergedById.values()).sort(
    (a, b) => (Number(b?.timestamp) || 0) - (Number(a?.timestamp) || 0)
  );
};

const mergeBodyHistory = (localBody = [], remoteBody = []) => {
  const combined = [
    ...(Array.isArray(remoteBody) ? remoteBody : []),
    ...(Array.isArray(localBody) ? localBody : []),
  ];
  const seen = new Set();
  return combined.filter((item, i) => {
    const key = item?.id ?? `${item?.timestamp ?? item?.month ?? i}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const mergeAppData = (localData, remoteData) => {
  if (!localData) return remoteData;
  if (!remoteData) return localData;

  const localTs = Number(localData?._updatedAt) || 0;
  const remoteTs = Number(remoteData?._updatedAt) || 0;
  const base =
    remoteTs > localTs ? { ...localData, ...remoteData } : { ...remoteData, ...localData };

  return {
    ...base,
    workouts:
      Array.isArray(remoteData?.workouts) && remoteData.workouts.length > 0 && remoteTs > localTs
        ? remoteData.workouts
        : Array.isArray(localData?.workouts) && localData.workouts.length > 0
          ? localData.workouts
          : remoteData?.workouts || [],
    history: mergeHistoryPreservingRoutes(localData?.history, remoteData?.history),
    bodyHistory: mergeBodyHistory(localData?.bodyHistory, remoteData?.bodyHistory),
    _updatedAt: Math.max(localTs, remoteTs),
  };
};

export async function loadAppData() {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export async function saveAppData(data) {
  const payload = { ...(data || {}), _updatedAt: Date.now() };
  try {
    await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
  } catch (e) {}
}

export async function exportFullBackup(appData) {
  const payload = {
    ...(appData || {}),
    _exportedAt: new Date().toISOString(),
    _version: 'forjafit-full-v1',
  };
  const dateStr = new Date().toISOString().slice(0, 10);
  const fileUri = `${FileSystem.cacheDirectory}forjafit_backup_${dateStr}.json`;

  await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(payload), {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/json',
      dialogTitle: 'Salvar backup completo do ForjaFit',
    });
  }
  return fileUri;
}

export async function importFullBackup(currentAppData) {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets?.[0]?.uri) return null;

  const content = await FileSystem.readAsStringAsync(result.assets[0].uri, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  const imported = JSON.parse(content);
  if (!imported || typeof imported !== 'object') {
    throw new Error('Arquivo de backup inválido.');
  }

  const merged = mergeAppData(currentAppData, imported);
  await saveAppData(merged);
  return merged;
}
