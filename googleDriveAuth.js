import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import AsyncStorage from '@react-native-async-storage/async-storage';

WebBrowser.maybeCompleteAuthSession();

const TOKEN_KEY = '@forjafit_google_token_v1';
const USER_KEY = '@forjafit_google_user_v1';
const DRIVE_FILE_NAME = 'forjafit_data.json';

export const GOOGLE_ANDROID_CLIENT_ID = 'COLE_AQUI_SEU_ANDROID_CLIENT_ID.apps.googleusercontent.com';

export const DRIVE_SCOPES = [
  'openid',
  'profile',
  'email',
  'https://www.googleapis.com/auth/drive.appdata',
];

export function useGoogleDriveAuth() {
  return Google.useAuthRequest({
    androidClientId: GOOGLE_ANDROID_CLIENT_ID,
    scopes: DRIVE_SCOPES,
  });
}

export async function saveGoogleSession(accessToken, userInfo = null) {
  if (accessToken) {
    await AsyncStorage.setItem(TOKEN_KEY, accessToken);
  }
  if (userInfo) {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(userInfo));
  }
}

export async function getGoogleToken() {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function getGoogleUser() {
  const raw = await AsyncStorage.getItem(USER_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function clearGoogleSession() {
  await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
}

export async function fetchGoogleUserInfo(accessToken) {
  const res = await fetch('https://www.googleapis.com/userinfo/v2/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return res.json();
}

async function findDriveFileId(accessToken) {
  const q = encodeURIComponent(
    `name='${DRIVE_FILE_NAME}' and 'appDataFolder' in parents and trashed=false`
  );
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new Error('unauthorized');
  const json = await res.json();
  return json?.files?.[0]?.id || null;
}

export async function downloadFromUserDrive(accessToken) {
  const fileId = await findDriveFileId(accessToken);
  if (!fileId) return null;
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) return null;
  return res.json();
}

export async function uploadToUserDrive(accessToken, data) {
  const fileId = await findDriveFileId(accessToken);
  const jsonString = JSON.stringify(data);

  if (fileId) {
    const res = await fetch(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: jsonString,
      }
    );
    if (res.status === 401) throw new Error('unauthorized');
    return res.ok;
  }

  const boundary = 'forjafit_boundary_12345';
  const metadata = {
    name: DRIVE_FILE_NAME,
    parents: ['appDataFolder'],
  };
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonString}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (res.status === 401) throw new Error('unauthorized');
  return res.ok;
}
