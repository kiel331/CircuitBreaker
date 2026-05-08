import AsyncStorage from '@react-native-async-storage/async-storage';

export const loadMemory = async () => {
  try {
    const alarms = await AsyncStorage.getItem('cb_memory');
    const matrix = await AsyncStorage.getItem('cb_matrix');
    const tones = await AsyncStorage.getItem('cb_custom_tones');
    
    return {
      alarms: alarms ? JSON.parse(alarms) : [],
      matrix: matrix ? JSON.parse(matrix) : { A1: '4', B1: '9', C1: '1', A2: '7', B2: '2', C2: '8', A3: '5', B3: '0', C3: '3' },
      customTones: tones ? JSON.parse(tones) : []
    };
  } catch (error) {
    console.log("Database Load Error:", error);
    return { alarms: [], matrix: {}, customTones: [] };
  }
};

export const saveMemory = async (key, data) => {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    console.log("Database Save Error:", error);
  }
};