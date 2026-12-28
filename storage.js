import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getGoogleToken,
  downloadFromUserDrive,
  uploadToUserDrive,
} from './googleDriveAuth';

const LOCAL_KEY = '@forjafit_data_v1';
const PENDING_KEY = '@forjafit_cloud_pending_v1';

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

const mergeAppData = (localData, remoteData) => {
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
    _updatedAt: Math.max(localTs, remoteTs),
  };
};

export async function flushPendingCloudSync() {
  try {
    const token = await getGoogleToken();
    if (!token) return false;
    const rawPending = await AsyncStorage.getItem(PENDING_KEY);
    if (!rawPending) return false;
    const pending = JSON.parse(rawPending);
    if (!pending?.data) return false;

    const ok = await uploadToUserDrive(token, pending.data);
    if (ok) {
      await AsyncStorage.removeItem(PENDING_KEY);
      return true;
    }
  } catch (e) {}
  return false;
}

export async function loadAppData() {
  let local = null;
  try {
    const raw = await AsyncStorage.getItem(LOCAL_KEY);
    if (raw) local = JSON.parse(raw);
  } catch (e) {}

  try {
    const token = await getGoogleToken();
    if (!token) return local;

    await flushPendingCloudSync();
    const remote = await downloadFromUserDrive(token);
    if (remote && typeof remote === 'object') {
      const merged = mergeAppData(local, remote);
      await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch (e) {}

  return local;
}

export async function saveAppData(data) {
  const updatedAt = Date.now();
  const payload = { ...(data || {}), _updatedAt: updatedAt };

  try {
    await AsyncStorage.setItem(LOCAL_KEY, JSON.stringify(payload));
  } catch (e) {}

  try {
    const token = await getGoogleToken();
    if (!token) return;

    const ok = await uploadToUserDrive(token, payload);
    if (!ok) {
      await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ updatedAt, data: payload }));
    } else {
      await AsyncStorage.removeItem(PENDING_KEY);
    }
  } catch (e) {
    try {
      await AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ updatedAt, data: payload }));
    } catch (err) {}
  }
}
