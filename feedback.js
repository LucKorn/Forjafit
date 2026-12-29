
import { Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';

const bytesToBase64 = (bytes) => {
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  let out = '';

  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    out += chars[b0 >> 2];
    out += chars[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length
      ? chars[((b1 & 15) << 2) | (b2 >> 6)]
      : '=';
    out += i + 2 < bytes.length
      ? chars[b2 & 63]
      : '=';
  }

  return out;
};

const createDoubleBeep = () => {
  const sampleRate = 16000;
  const beepSamples = Math.round(sampleRate * 0.28);
  const gapSamples = Math.round(sampleRate * 0.20);
  const numSamples = beepSamples * 2 + gapSamples;
  const dataSize = numSamples * 2;

  const bytes = new Uint8Array(44 + dataSize);
  const view = new DataView(bytes.buffer);

  const writeStr = (offset, text) => {
    for (let i = 0; i < text.length; i++) {
      bytes[offset + i] = text.charCodeAt(i);
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');

  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);

  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const frequency = 1046;

  for (let i = 0; i < numSamples; i++) {
    let pos = -1;

    if (i < beepSamples) {
      pos = i;
    } else if (i >= beepSamples + gapSamples) {
      pos = i - beepSamples - gapSamples;
    }

    let value = 0;

    if (pos >= 0 && pos < beepSamples) {
      const envelope = Math.max(
        0,
        Math.min(
          1,
          pos / 160,
          (beepSamples - 1 - pos) / 240
        )
      );

      value = Math.round(
        Math.sin(
          2 * Math.PI * frequency * pos / sampleRate
        ) * envelope * 28000
      );
    }

    view.setInt16(44 + i * 2, value, true);
  }

  return bytesToBase64(bytes);
};

const DOUBLE_BEEP_BASE64 = createDoubleBeep();

const getBeepUri = async () => {
  const directory =
    FileSystem.cacheDirectory ||
    FileSystem.documentDirectory;

  if (!directory) {
    throw new Error('Diretório de áudio indisponível.');
  }

  const uri = `${directory}forjafit_rest_double_v2.wav`;

  const info = await FileSystem.getInfoAsync(uri);

  if (!info.exists) {
    await FileSystem.writeAsStringAsync(
      uri,
      DOUBLE_BEEP_BASE64,
      {
        encoding: FileSystem.EncodingType.Base64,
      }
    );
  }

  return uri;
};

export const playRestDoneSound = async () => {
  let sound = null;
  let cleanupTimer = null;
  let released = false;

  const release = async () => {
    if (released) return;

    released = true;

    if (cleanupTimer) {
      clearTimeout(cleanupTimer);
    }

    if (sound) {
      try {
        sound.setOnPlaybackStatusUpdate(null);
        await sound.unloadAsync();
      } catch (_) {}
    }
  };

  try {
    const uri = await getBeepUri();

    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      staysActiveInBackground: false,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });

    const result = await Audio.Sound.createAsync(
      { uri },
      {
        shouldPlay: false,
        volume: 1.0,
        isLooping: false,
      }
    );

    sound = result.sound;

    sound.setOnPlaybackStatusUpdate(status => {
      if (
        (status.isLoaded && status.didJustFinish) ||
        (!status.isLoaded && status.error)
      ) {
        release();
      }
    });

    cleanupTimer = setTimeout(release, 8000);

    await sound.playAsync();
  } catch (error) {
    await release();

    console.warn(
      'ForjaFit: aviso sonoro indisponível.',
      error?.message || error
    );
  }
};

export const triggerRestFinishedFeedback = async () => {
  try {
    Vibration.cancel();
    Vibration.vibrate([0, 350, 180, 350, 180, 500]);
  } catch (_) {
    try {
      await Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      );
    } catch (_) {}
  }

  await playRestDoneSound();
};

export const triggerLightTap = async () => {
  try {
    await Haptics.impactAsync(
      Haptics.ImpactFeedbackStyle.Medium
    );
  } catch (_) {
    try {
      Vibration.vibrate(40);
    } catch (_) {}
  }
};
