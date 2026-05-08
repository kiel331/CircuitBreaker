import { Audio } from 'expo-av';
import { VolumeManager } from 'react-native-volume-manager';

let globalSoundObject = null;

export const DEFAULT_TONES = [
  // DAY 0 (Default Unlocks)
  { name: 'Digital Clock', req: 0, file: require('../assets/digital_clock.mp3') }, // Change to .ogg if you use the ogg file!
  { name: 'Morning Mood', req: 0, file: require('../assets/morning_mood.mp3') },
  { name: 'Siren', req: 0, file: require('../assets/siren.mp3') },
  { name: 'Japanese Bells', req: 0, file: require('../assets/japanese_bells.mp3') },
  { name: 'Basuri', req: 0, file: require('../assets/basuri.mp3') },
  
  // DAY 3
  { name: 'Crazy Frog', req: 3, file: require('../assets/crazy_frog.mp3') },
  { name: 'Chinese Song', req: 3, file: require('../assets/chinese_song.mp3') },
  
  // DAY 5
  { name: 'Mambo', req: 5, file: require('../assets/mambo.mp3') },
  { name: 'Rick Roll', req: 5, file: require('../assets/rick_roll.mp3') },
  { name: 'Defy Gravity', req: 5, file: require('../assets/defy_gravity.mp3') },
  
  // DAY 7
  { name: 'Indian Song', req: 7, file: require('../assets/indian_song.mp3') },
  { name: 'Thai Song', req: 7, file: require('../assets/thai_song.mp3') },
  
  // DAY 10 (The Final Boss)
  { name: 'Boss B', req: 10, file: require('../assets/Boss_B.mp3') }
]; 

export const playAudio = async (toneName, customTones, isBadCop = false) => {
  try {
    // --- 1. THE SILENT MODE BYPASS ---
    await Audio.setAudioModeAsync({
      staysActiveInBackground: true,
      playsInSilentModeAndroid: true,
      shouldRouteThroughEarpiece: false,
    });

    // --- 2. THE DUAL-STREAM HIJACK ---
    if (isBadCop) {
      await VolumeManager.setVolume(1.0, { type: 'media' }); 
      await VolumeManager.setVolume(1.0, { type: 'alarm' }); 
    } else {
      await VolumeManager.setVolume(0.7, { type: 'media' }); 
      await VolumeManager.setVolume(0.7, { type: 'alarm' }); 
    }

    let file;
    // ... (keep your existing logic to find the file uri/require) ...

    const { sound } = await Audio.Sound.createAsync(
      file, 
      { 
        shouldPlay: true, 
        isLooping: true,
        volume: 1.0 // Keep the app's internal multiplier at max, since the OS handles the real volume now
      }
    );
    
    currentSound = sound;
  } catch (error) {
    console.log("Audio play error:", error);
  }
};
export const stopAudio = async () => {
  if (globalSoundObject) { 
    await globalSoundObject.stopAsync(); 
    await globalSoundObject.unloadAsync(); 
    globalSoundObject = null; 
  }
};