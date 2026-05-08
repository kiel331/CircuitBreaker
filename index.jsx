import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, Vibration, View } from 'react-native';

// --- BACKGROUND & NOTIFICATION IMPORTS ---
import { Audio } from 'expo-av';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: true,
  }),
});

// --- IMPORT LOCAL BACKEND ---
import { DEFAULT_TONES, playAudio, stopAudio } from '../../backend/AudioEngine';
import { loadMemory, saveMemory } from '../../backend/Database';
import { generatePuzzleData } from '../../backend/PuzzleEngine';

// ==========================================
//   MODERN UI COMPONENTS
// ==========================================

const PremiumCard = ({ children, borderColor = 'rgba(255,255,255,0.08)' }) => (
  <View style={[styles.premiumCard, { borderColor }]}>
    {children}
  </View>
);

const ITEM_HEIGHT = 55;
const WheelPicker = ({ items, selectedValue, onValueChange }) => {
  const scrollViewRef = useRef(null);
  const isInitialized = useRef(false);

  useEffect(() => {
    const index = items.indexOf(selectedValue);
    if (index >= 0 && scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: index * ITEM_HEIGHT, animated: isInitialized.current });
      isInitialized.current = true;
    }
  }, [selectedValue]);

  const handleScrollEnd = (e) => {
    const y = e.nativeEvent.contentOffset.y;
    const index = Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM_HEIGHT)));
    if (items[index] !== selectedValue) {
      onValueChange(items[index]);
    }
  };

  return (
    <View style={{ height: ITEM_HEIGHT * 3, overflow: 'hidden', alignItems: 'center', width: 70 }}>
      <View style={styles.wheelHighlight} pointerEvents="none" />
      <ScrollView
        ref={scrollViewRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        nestedScrollEnabled={true} 
        onMomentumScrollEnd={handleScrollEnd}
        onScrollEndDrag={handleScrollEnd} 
        contentContainerStyle={{ paddingVertical: ITEM_HEIGHT }}
      >
        {items.map((item, index) => {
          const isSelected = item === selectedValue;
          return (
            <View key={index} style={{ height: ITEM_HEIGHT, justifyContent: 'center', alignItems: 'center' }}>
              <Text style={{ fontSize: isSelected ? 34 : 22, fontWeight: isSelected ? '800' : '600', color: isSelected ? 'white' : 'rgba(255,255,255,0.2)' }}>
                {item}
              </Text>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
};

// ==========================================
//   MAIN APP COMPONENT
// ==========================================
export default function App() {
  const [alarms, setAlarms] = useState([]);
  const [matrix, setMatrix] = useState({});
  const [customTones, setCustomTones] = useState([]);
  const [currentTime, setCurrentTime] = useState('');
  const [ringingAlarm, setRingingAlarm] = useState(null);
  
  const [currentView, setCurrentView] = useState('dashboard'); 
  
  // Audio Player & Modal States
  const [currentlyPlaying, setCurrentlyPlaying] = useState(null);
  const [showStreakInfo, setShowStreakInfo] = useState(false);
  const [mercyCountdown, setMercyCountdown] = useState(null);

  // Editor States
  const [editingId, setEditingId] = useState(null);
  const [selHour, setSelHour] = useState('07');
  const [selMin, setSelMin] = useState('00');
  const [selAmPm, setSelAmPm] = useState('AM');
  const [selectedDays, setSelectedDays] = useState([0, 1, 2, 3, 4]);
  const [isRepeating, setIsRepeating] = useState(true);
  const [selRingtone, setSelRingtone] = useState('Digital Clock');
  const [showRingtoneDropdown, setShowRingtoneDropdown] = useState(false);
  
  // Game/Core Logic States
  const [engineeringMode, setEngineeringMode] = useState(true);
  const [streak, setStreak] = useState(31);
  const [isBadCop, setIsBadCop] = useState(false);
  const [snoozeCount, setSnoozeCount] = useState(0);
  const [activePuzzle, setActivePuzzle] = useState(null);
  const [userAnswer, setUserAnswer] = useState('');
  const [practiceSnoozed, setPracticeSnoozed] = useState(false);
  const [snoozePayload, setSnoozePayload] = useState(null); 
  const [lastTriggeredTime, setLastTriggeredTime] = useState(null);

  const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  
  const hoursArray = Array.from({ length: 12 }, (_, i) => (i + 1).toString().padStart(2, '0'));
  const minutesArray = Array.from({ length: 60 }, (_, i) => i.toString().padStart(2, '0'));
  const ampmArray = ['AM', 'PM'];

  // 1. Initial Load & Background Audio Permissions
  useEffect(() => {
    loadMemory().then(data => {
      setAlarms(data.alarms);
      setMatrix(data.matrix || {});
      setCustomTones(data.customTones);
      setStreak(data.streak || 0); 
    });
    
    Notifications.requestPermissionsAsync();
    Audio.setAudioModeAsync({
      staysActiveInBackground: true, 
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
  }, []);

  // 2. Auto-Pause music if you leave the gallery screen
  useEffect(() => {
    if (currentView !== 'gallery' && currentlyPlaying) {
      stopAudio();
      setCurrentlyPlaying(null);
    }
  }, [currentView, currentlyPlaying]);

  // 3. Main Clock Loop & Alarm Trigger
  useEffect(() => {
    const clockLoop = setInterval(() => {
      const now = new Date();
      const h = now.getHours();
      const m = now.getMinutes();
      const timeString = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
      const currentDayIdx = now.getDay() === 0 ? 6 : now.getDay() - 1; 
      
      setCurrentTime(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

      if (!ringingAlarm && !activePuzzle) {
        
        // --- SNOOZE WAKE UP CHECK ---
        if (snoozePayload && now.getTime() >= snoozePayload.wakeTime) {
          setRingingAlarm(snoozePayload.alarm);
          setSnoozePayload(null); 
          playAudio(snoozePayload.alarm.ringtone, customTones, false);

          Vibration.vibrate([0, 1000, 1000], true);
          
          Notifications.scheduleNotificationAsync({
            content: { title: "🚨 SNOOZE OVER 🚨", body: "Wake up!", sticky: true, priority: Notifications.AndroidNotificationPriority.MAX },
            trigger: { type: 'timeInterval', seconds: 1 },
          });
          return; 
        }

        // --- NORMAL ALARM TRIGGER ---
        alarms.forEach(async (alarm) => {
          if (!alarm.active) return;
          const dayMatch = alarm.days.includes(currentDayIdx) || (!alarm.repeat && alarm.days.length === 0);
          
          if ((alarm.time24 || alarm.time) === timeString && dayMatch && lastTriggeredTime !== timeString) {
            setLastTriggeredTime(timeString);
            setRingingAlarm(alarm);
            await playAudio(alarm.ringtone, customTones, false);

            Vibration.vibrate([0, 1000, 1000], true);
            
            Notifications.scheduleNotificationAsync({
              content: { title: "🚨 ALARM RINGING 🚨", body: "Tap to open CircuitBreaker and prove you're awake!", sticky: true, priority: Notifications.AndroidNotificationPriority.MAX },
              trigger: { type: 'timeInterval', seconds: 1 },
            });

            if (!alarm.repeat) {
              const updated = alarms.map(a => a.id === alarm.id ? { ...a, active: false } : a);
              setAlarms(updated); saveMemory('cb_memory', updated);
            }
          }
        });
      }
    }, 1000);
    return () => clearInterval(clockLoop);
  }, [alarms, ringingAlarm, activePuzzle, customTones, snoozePayload, lastTriggeredTime]); 

  // ==========================================
  //   CORE LOGIC FUNCTIONS
  // ==========================================

  const handleTriggerPuzzle = (type, isLevel2, isPractice = false) => {
    const puzzle = generatePuzzleData(type, isLevel2, matrix);
    setActivePuzzle({ ...puzzle, isPractice });
  };

  const handlePuzzleSubmit = async () => {
    if (!activePuzzle) return; 
    
    if (userAnswer.replace(/\s/g, '').toLowerCase() === activePuzzle.answer) {
      if (!activePuzzle.isPractice) {
        await stopAudio(); 
        Vibration.cancel();
        setRingingAlarm(null); 
        setIsBadCop(false); 
        setSnoozeCount(0);
        await Notifications.dismissAllNotificationsAsync();
        
        // --- THE VICTORY REWARD ---
        const newStreak = streak + 1;
        setStreak(newStreak);
        saveMemory('cb_streak', newStreak); 
      }
      
      setActivePuzzle(null); 
      setUserAnswer('');
      
    } else {
      Alert.alert("INCORRECT", "Focus and try again.");
      if (!activePuzzle.isPractice && !isBadCop) {
        handleSnooze(); 
        setActivePuzzle(null); 
        setUserAnswer('');
      }
    }
  };

  const handleSnooze = async () => {
    await stopAudio();
    Vibration.cancel();
    const newCount = snoozeCount + 1;
    setSnoozeCount(newCount);
    
    if (newCount >= 3) {
      setIsBadCop(true);
      await playAudio(ringingAlarm.ringtone, customTones, true); 
      Vibration.vibrate([0, 200, 100], true);
      return; 
    }
    
    const wakeDate = new Date();
    wakeDate.setMinutes(wakeDate.getMinutes() + 5);
    setSnoozePayload({ alarm: ringingAlarm, wakeTime: wakeDate.getTime() });
    
    setRingingAlarm(null); 
    setActivePuzzle(null); 
    setUserAnswer('');
    await Notifications.dismissAllNotificationsAsync();
  };

  const handleMercy = () => {
    Alert.alert(
      "MERCY OVERRIDE",
      "This will instantly stop the alarm, but your streak will be permanently RESET TO ZERO. Are you sure?",
      [
        { text: "Cancel", style: "cancel" },
        { 
          text: "I Need Mercy", 
          style: "destructive", 
          onPress: async () => {
            setStreak(0);
            saveMemory('cb_streak', 0);

            Vibration.cancel();
            await stopAudio();
            setRingingAlarm(null);
            setActivePuzzle(null);
            setIsBadCop(false);
            setSnoozeCount(0);
            setUserAnswer('');
            await Notifications.dismissAllNotificationsAsync();
          }
        }
      ]
    );
  };

  const handleSaveAlarm = async () => {
    let h24 = parseInt(selHour);
    if (selAmPm === 'PM' && h24 !== 12) h24 += 12;
    if (selAmPm === 'AM' && h24 === 12) h24 = 0;
    
    const newAlarm = {
      id: editingId || Date.now(),
      timeDisplay: `${selHour}:${selMin} ${selAmPm}`,
      time24: `${h24.toString().padStart(2, '0')}:${selMin}`,
      active: true, days: selectedDays, repeat: isRepeating, ringtone: selRingtone
    };

    if (editingId) {
      await Notifications.cancelScheduledNotificationAsync(editingId.toString());
    }

    // Schedule a native trigger for every selected day
    for (const day of selectedDays) {
      const nativeWeekday = day === 6 ? 1 : day + 2; 
      
      const nativeTrigger = isRepeating ? {
          channelId: 'default',
          weekday: nativeWeekday,
          hour: h24,
          minute: parseInt(selMin),
          repeats: true,
      } : {
          channelId: 'default',
          hour: h24,
          minute: parseInt(selMin),
          repeats: false,
      };

      await Notifications.scheduleNotificationAsync({
        identifier: `${newAlarm.id}-${day}`,
        content: {
          title: "🚨 CIRCUITBREAKER ALARM 🚨",
          body: "Tap to open and disarm! Music will start playing.",
          sound: true, 
          priority: Notifications.AndroidNotificationPriority.MAX,
          sticky: true,
        },
        trigger: nativeTrigger,
      });
    }

    const updated = editingId ? alarms.map(a => a.id === editingId ? newAlarm : a) : [...alarms, newAlarm];
    setAlarms(updated); saveMemory('cb_memory', updated);
    setEditingId(null); setCurrentView('dashboard');
  };

  const editAlarm = (alarm) => {
    setEditingId(alarm.id);
    let [h, m] = (alarm.time24 || alarm.time).split(':').map(Number);
    setSelAmPm(h >= 12 ? 'PM' : 'AM');
    setSelHour((h % 12 === 0 ? 12 : h % 12).toString().padStart(2, '0'));
    setSelMin(m.toString().padStart(2, '0'));
    setSelectedDays(Array.isArray(alarm.days) ? alarm.days : [0,1,2,3,4]);
    setIsRepeating(alarm.repeat);
    setSelRingtone(alarm.ringtone || 'Digital Clock');
  };

  const getThemeColor = () => {
    if (activePuzzle && activePuzzle.isLevel2) return '#ef4444'; 
    if (isBadCop) return '#ef4444';
    if (activePuzzle) return '#3b82f6'; 
    if (editingId) return '#f59e0b'; 
    if (currentView === 'tutorial') return '#f97316'; 
    if (currentView === 'practice') return '#10b981'; 
    if (currentView === 'matrix') return '#14b8a6'; 
    if (currentView === 'gallery') return '#8b5cf6'; 
    return '#3b82f6'; 
  };
  
  const accentColor = getThemeColor();
  
  const availableRingtones = [
    ...DEFAULT_TONES.filter(t => streak >= t.req).map(t => t.name), 
    ...(streak >= 10 ? customTones.map(t => t.name) : [])
  ];

  // ==========================================
  //   RENDERS
  // ==========================================
  
  // 1. RINGING ALARM & PUZZLE OVERRIDE SCREEN
  if (ringingAlarm || isBadCop || activePuzzle) {
    
    // --- THE ESCALATION LADDER ---
    let nextType = '';
    let nextLevel2 = false;

    if (engineeringMode) {
      if (snoozeCount === 0) { nextType = 'physics'; nextLevel2 = false; }
      else if (snoozeCount === 1) { nextType = 'physics'; nextLevel2 = true; }
      else if (snoozeCount === 2) { nextType = 'calculus'; nextLevel2 = false; }
      else { nextType = 'calculus'; nextLevel2 = true; } // 3+ Snoozes (Bad Cop)
    } else {
      if (snoozeCount === 0) { nextType = 'pin'; nextLevel2 = false; }
      else if (snoozeCount === 1) { nextType = 'pin'; nextLevel2 = true; }
      else if (snoozeCount === 2) { nextType = 'matrix'; nextLevel2 = false; }
      else { nextType = 'matrix'; nextLevel2 = true; } // 3+ Snoozes (Bad Cop)
    }

    const typeLabel = nextType.charAt(0).toUpperCase() + nextType.slice(1);
    const levelLabel = nextLevel2 ? 'Lvl 2' : 'Lvl 1';

    return (
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={[styles.container, { justifyContent: 'center' }]}>
        {!activePuzzle ? (
          <>
            <Ionicons name="alarm" size={80} color={accentColor} style={{marginBottom: 20}} />
            <Text style={[styles.title, { color: isBadCop ? '#fbbf24' : 'white', textAlign: 'center' }]}>{isBadCop ? "ALARM RINGING\n(BAD COP MODE)" : `${currentTime}\nAlarm Ringing`}</Text>
            <Text style={styles.subtitle}>Snoozes used: {snoozeCount} / 3</Text>
            <PremiumCard borderColor={accentColor}>
              {!isBadCop && (
                <TouchableOpacity style={[styles.button, {backgroundColor: 'rgba(255,255,255,0.05)', marginBottom: 15}]} onPress={handleSnooze}>
                  <Ionicons name="snooze" size={24} color="white" style={{marginRight: 10}} /><Text style={styles.buttonText}>Snooze (5 mins)</Text>
                </TouchableOpacity>
              )}
              
              {/* THE ESCALATING STOP BUTTON */}
              <TouchableOpacity 
                style={[styles.button, {backgroundColor: engineeringMode ? (isBadCop ? '#c2410c' : '#2563eb') : (isBadCop ? '#0f766e' : '#9333ea')}]} 
                onPress={() => handleTriggerPuzzle(nextType, nextLevel2)}>
                <MaterialIcons name={engineeringMode ? "science" : "keyboard"} size={24} color="white" style={{marginRight: 10}} />
                <Text style={styles.buttonText}>{isBadCop ? `PENALTY (${typeLabel} ${levelLabel})` : `STOP (${typeLabel} ${levelLabel})`}</Text>
              </TouchableOpacity>
            </PremiumCard>
          </>
        ) : (
          <View style={{alignItems: 'center', width: '100%'}}>
            <MaterialIcons name="science" size={60} color={accentColor} style={{marginBottom: 10}}/>
            <Text style={[styles.title, {fontSize: 22, color: accentColor, marginBottom: 5, textAlign: 'center'}]}>{activePuzzle.isPractice ? "PRACTICE:\n" : ""}{activePuzzle.title}</Text>
            <View style={styles.clueBox}><Text style={styles.clueText}>{activePuzzle.clues}</Text></View>
            <TextInput style={styles.input} placeholder="Enter Answer" placeholderTextColor="#64748b" value={userAnswer} onChangeText={setUserAnswer} autoCapitalize="none"/>
            <TouchableOpacity style={[styles.button, {backgroundColor: accentColor, width: '100%'}]} onPress={handlePuzzleSubmit}><Text style={styles.buttonText}>Submit Answer</Text></TouchableOpacity>
            {activePuzzle.isPractice && (<TouchableOpacity style={{marginTop: 25}} onPress={() => {setActivePuzzle(null); setUserAnswer('');}}><Text style={{color: '#94a3b8', fontSize: 16}}>Cancel Practice</Text></TouchableOpacity>)}
          </View>
        )}

        {/* THE MERCY BUTTON */}
        {!activePuzzle?.isPractice && (
          <TouchableOpacity 
            style={{marginTop: 35, padding: 10, opacity: mercyCountdown !== null ? 0.5 : 1}} 
            disabled={mercyCountdown !== null}
            onPress={() => {
              let timeLeft = 10;
              setMercyCountdown(timeLeft);
              
              const timer = setInterval(() => {
                timeLeft -= 1;
                if (timeLeft <= 0) {
                  clearInterval(timer);
                  setMercyCountdown(null);
                  handleMercy(); 
                } else {
                  setMercyCountdown(timeLeft);
                }
              }, 1000);
            }}
          >
            <Text style={{color: '#ef4444', fontSize: 14, fontWeight: 'bold', letterSpacing: 1, textTransform: 'uppercase', textDecorationLine: 'underline'}}>
              {mercyCountdown !== null ? `Awaiting Mercy... (${mercyCountdown}s)` : 'Emergency Mercy (Burn Streak)'}
            </Text>
          </TouchableOpacity>
        )}
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, {color: accentColor}]}>
          {editingId ? "Edit Alarm" : currentView === 'dashboard' ? "CircuitBreaker" : currentView.charAt(0).toUpperCase() + currentView.slice(1)}
        </Text>
      </View>

      <ScrollView contentContainerStyle={{alignItems: 'center', paddingTop: 100, paddingBottom: 120}} style={{width: '100%'}} showsVerticalScrollIndicator={false}>
        
        {/* --- DASHBOARD VIEW --- */}
        {currentView === 'dashboard' && (
          <>
            <View style={styles.streakContainer}>
              <Text style={styles.streakIcon}>🔥</Text>
              <View style={{flex: 1}}>
                <Text style={styles.streakTitle}>Current Streak</Text>
                <View style={{flexDirection: 'row', alignItems: 'baseline'}}>
                  <Text style={styles.streakNumber}>{streak}</Text>
                  <Text style={styles.streakText}> Days</Text>
                </View>
              </View>
              <TouchableOpacity style={styles.streakInfoBtn} onPress={() => setShowStreakInfo(true)}>
                 <Ionicons name="information-circle" size={24} color="rgba(249, 115, 22, 0.5)" />
              </TouchableOpacity>
            </View>

            <Modal visible={showStreakInfo} transparent={true} animationType="fade">
              <View style={{flex: 1, backgroundColor: 'rgba(9, 14, 23, 0.9)', justifyContent: 'center', alignItems: 'center', padding: 20}}>
                <PremiumCard borderColor="#f97316">
                  <Text style={{color: 'white', fontSize: 24, fontWeight: '900', marginBottom: 15, textAlign: 'center'}}>The Rules of the Streak</Text>
                  <Text style={{color: '#cbd5e1', fontSize: 15, lineHeight: 24, marginBottom: 25}}>
                    Your Proof of Wake streak proves you are conquering your mornings. 
                    {"\n\n"}🔥 <Text style={{fontWeight: 'bold', color: 'white'}}>Grow It:</Text> Wake up on time and solve your engineering puzzles.
                    {"\n"}🎵 <Text style={{fontWeight: 'bold', color: 'white'}}>Rewards:</Text> Higher streaks unlock premium audio tracks.
                    {"\n"}💀 <Text style={{fontWeight: 'bold', color: 'white'}}>The Catch:</Text> Using the Emergency Mercy Button will instantly burn your streak to 0.
                  </Text>
                  <TouchableOpacity style={[styles.button, {backgroundColor: '#f97316'}]} onPress={() => setShowStreakInfo(false)}>
                    <Text style={styles.buttonText}>Understood</Text>
                  </TouchableOpacity>
                </PremiumCard>
              </View>
            </Modal>

            <PremiumCard borderColor={editingId ? accentColor : 'rgba(255,255,255,0.08)'}>
              <View style={styles.wheelContainer}>
                <WheelPicker items={hoursArray} selectedValue={selHour} onValueChange={setSelHour} />
                <Text style={styles.wheelColon}>:</Text>
                <WheelPicker items={minutesArray} selectedValue={selMin} onValueChange={setSelMin} />
                <View style={{width: 15}} />
                <WheelPicker items={ampmArray} selectedValue={selAmPm} onValueChange={setSelAmPm} />
              </View>

              <View style={styles.daysRow}>
                {DAYS.map((day, idx) => {
                  const isActive = selectedDays.includes(idx);
                  return (
                    <TouchableOpacity key={idx} onPress={() => {
                      if (isActive) setSelectedDays(selectedDays.filter(d => d !== idx));
                      else setSelectedDays([...selectedDays, idx].sort());
                    }} style={[styles.dayPill, isActive && {backgroundColor: accentColor, borderColor: accentColor}]}>
                      <Text style={{color: isActive ? 'white' : '#64748b', fontWeight: '800', fontSize: 14}}>{day}</Text>
                    </TouchableOpacity>
                  )
                })}
              </View>

              <View style={styles.toggleRow}>
                <Text style={styles.toggleText}>🔁 Repeat Weekly</Text>
                <Switch value={isRepeating} onValueChange={setIsRepeating} trackColor={{ false: "#1e293b", true: accentColor }} thumbColor="white" />
              </View>

              <View style={styles.toggleRow}>
                <View style={{flexDirection: 'row', alignItems: 'center'}}>
                  <MaterialIcons name="science" size={20} color={engineeringMode ? accentColor : '#64748b'} style={{marginRight: 10}}/>
                  <Text style={styles.toggleText}>Engineering Mode</Text>
                </View>
                <Switch value={engineeringMode} onValueChange={setEngineeringMode} trackColor={{ false: "#1e293b", true: accentColor }} thumbColor="white" />
              </View>

              <View style={{marginBottom: 20, zIndex: 10}}>
                <TouchableOpacity style={styles.customDropdownBtn} onPress={() => setShowRingtoneDropdown(!showRingtoneDropdown)}>
                  <View style={{flexDirection: 'row', alignItems: 'center'}}>
                    <Ionicons name="musical-note" size={18} color={accentColor} style={{marginRight: 10}}/>
                    <Text style={{color: 'white', fontSize: 16, fontWeight: '600'}}>{selRingtone}</Text>
                  </View>
                  <MaterialIcons name={showRingtoneDropdown ? "keyboard-arrow-up" : "keyboard-arrow-down"} size={24} color="#64748b" />
                </TouchableOpacity>
                {showRingtoneDropdown && (
                  <View style={styles.customDropdownList}>
                    {availableRingtones.map((tone, idx) => (
                      <TouchableOpacity key={idx} style={styles.dropdownListItem} onPress={() => { setSelRingtone(tone); setShowRingtoneDropdown(false); }}>
                        <Text style={{color: tone === selRingtone ? accentColor : '#94a3b8', fontWeight: tone === selRingtone ? 'bold' : 'normal'}}>{tone}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>

              {editingId ? (
                <View style={{flexDirection: 'row', gap: 10}}>
                    <TouchableOpacity style={[styles.button, {flex: 1, backgroundColor: '#10b981'}]} onPress={handleSaveAlarm}><Text style={styles.buttonText}>Save</Text></TouchableOpacity>
                    <TouchableOpacity style={[styles.button, {flex: 1, backgroundColor: '#334155'}]} onPress={() => setEditingId(null)}><Text style={styles.buttonText}>Cancel</Text></TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={[styles.button, {backgroundColor: accentColor}]} onPress={handleSaveAlarm}>
                  <Ionicons name="add" size={20} color="white" style={{marginRight: 8}}/><Text style={styles.buttonText}>Add Alarm</Text>
                </TouchableOpacity>
              )}
            </PremiumCard>

            {alarms.map((alarm) => (
              <View key={alarm.id} style={styles.alarmRow}>
                <View style={{flex: 1}}>
                  <Text style={styles.alarmTimeText}>{alarm.timeDisplay}</Text>
                  <Text style={[styles.alarmSubText, {color: accentColor}]}>{alarm.repeat ? '🔁 Repeating' : '1️⃣ Once'} • {alarm.ringtone}</Text>
                </View>
                <Switch value={alarm.active} onValueChange={() => {
                  const updated = alarms.map(a => a.id === alarm.id ? { ...a, active: !a.active } : a);
                  setAlarms(updated); saveMemory('cb_memory', updated);
                }} trackColor={{ false: "#1e293b", true: accentColor }} thumbColor="white" style={{marginRight: 15}}/>
                <TouchableOpacity onPress={() => editAlarm(alarm)} style={styles.iconBtn}><Ionicons name="pencil" size={20} color="#64748b" /></TouchableOpacity>
                <TouchableOpacity onPress={() => {
                  const updated = alarms.filter(a => a.id !== alarm.id);
                  setAlarms(updated); saveMemory('cb_memory', updated);
                  Notifications.cancelScheduledNotificationAsync(alarm.id.toString());
                }} style={styles.iconBtn}><Ionicons name="trash" size={20} color="#ef4444" /></TouchableOpacity>
              </View>
            ))}
          </>
        )}

        {/* --- PRACTICE VIEW --- */}
        {currentView === 'practice' && (
          <PremiumCard borderColor={accentColor}>
            <View style={[styles.toggleRow, {marginBottom: 20}]}>
              <Text style={styles.toggleText}>🔥 Simulate Snoozed (Level 2)</Text>
              <Switch value={practiceSnoozed} onValueChange={setPracticeSnoozed} trackColor={{ false: "#1e293b", true: "#ef4444" }} thumbColor="white" />
            </View>
            <TouchableOpacity style={[styles.button, {backgroundColor: '#3b82f6', marginBottom: 10}]} onPress={() => handleTriggerPuzzle('physics', practiceSnoozed, true)}><MaterialIcons name="science" size={20} color="white" style={{marginRight: 10}}/><Text style={styles.buttonText}>Practice Physics</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.button, {backgroundColor: '#f97316', marginBottom: 10}]} onPress={() => handleTriggerPuzzle('calculus', practiceSnoozed, true)}><MaterialIcons name="calculate" size={20} color="white" style={{marginRight: 10}}/><Text style={styles.buttonText}>Practice Calculus</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.button, {backgroundColor: '#14b8a6', marginBottom: 10}]} onPress={() => handleTriggerPuzzle('matrix', practiceSnoozed, true)}><Ionicons name="grid" size={20} color="white" style={{marginRight: 10}}/><Text style={styles.buttonText}>Practice Matrix</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.button, {backgroundColor: '#8b5cf6', marginBottom: 10}]} onPress={() => handleTriggerPuzzle('pin', practiceSnoozed, true)}><MaterialIcons name="keyboard" size={20} color="white" style={{marginRight: 10}}/><Text style={styles.buttonText}>Practice Focus PIN</Text></TouchableOpacity>
          </PremiumCard>
        )}

        {/* --- MATRIX GENERATOR VIEW --- */}
        {currentView === 'matrix' && (
          <PremiumCard borderColor={accentColor}>
            <Text style={{color: 'white', fontSize: 16, textAlign: 'center', marginBottom: 20, fontWeight: '600', lineHeight: 24}}>
              Copy this grid onto a piece of paper and paste it in another room. You will need to walk there to find the coordinates to disable the alarm!
            </Text>
            
            <View style={{backgroundColor: '#0c121e', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)', marginBottom: 25}}>
              <View style={{flexDirection: 'row', paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)', marginBottom: 15}}>
                <Text style={{flex: 1, textAlign: 'center', color: '#64748b', fontWeight: 'bold'}}></Text>
                <Text style={{flex: 1, textAlign: 'center', color: accentColor, fontWeight: 'bold', fontSize: 18}}>A</Text>
                <Text style={{flex: 1, textAlign: 'center', color: accentColor, fontWeight: 'bold', fontSize: 18}}>B</Text>
                <Text style={{flex: 1, textAlign: 'center', color: accentColor, fontWeight: 'bold', fontSize: 18}}>C</Text>
              </View>

              {['1', '2', '3'].map((row) => (
                <View key={row} style={{flexDirection: 'row', alignItems: 'center', marginBottom: 15}}>
                  <Text style={{flex: 1, textAlign: 'center', color: accentColor, fontWeight: 'bold', fontSize: 18}}>{row}</Text>
                  {['A', 'B', 'C'].map((col) => {
                    const key = `${col}${row}`;
                    return (
                      <View key={key} style={{flex: 1, paddingHorizontal: 5}}>
                        <TextInput
                          style={{backgroundColor: '#131c2c', color: 'white', fontSize: 20, fontWeight: '900', textAlign: 'center', paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)'}}
                          maxLength={1}
                          keyboardType="numeric"
                          value={matrix[key] || ''}
                          onChangeText={(val) => {
                            const newMatrix = { ...matrix, [key]: val };
                            setMatrix(newMatrix);
                            saveMemory('cb_matrix', newMatrix);
                          }}
                        />
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>

            <TouchableOpacity 
              style={[styles.button, {backgroundColor: accentColor}]} 
              onPress={() => {
                Alert.alert(
                  "Randomize Grid?",
                  "Are you sure? If you already taped your grid to the wall, you will have to write a new one!",
                  [
                    { text: "Cancel", style: "cancel" },
                    { 
                      text: "Randomize", 
                      style: "destructive", 
                      onPress: () => {
                        const newMatrix = {};
                        ['A','B','C'].forEach(c => ['1','2','3'].forEach(r => {
                          newMatrix[`${c}${r}`] = Math.floor(Math.random() * 10).toString();
                        }));
                        setMatrix(newMatrix);
                        saveMemory('cb_matrix', newMatrix);
                      }
                    }
                  ]
                );
              }}
            >
              <Ionicons name="shuffle" size={20} color="white" style={{marginRight: 10}} />
              <Text style={styles.buttonText}>Randomize Grid</Text>
            </TouchableOpacity>
          </PremiumCard>
        )}

        {/* --- TUNES GALLERY VIEW --- */}
        {currentView === 'gallery' && (
          <PremiumCard borderColor={accentColor}>
            
            <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10}}>
              <Text style={{color: 'white', fontSize: 22, fontWeight: '900', letterSpacing: -0.5}}>Ringtone Gallery</Text>
              <TouchableOpacity onPress={async () => {
                try {
                  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
                  if (!result.canceled && result.assets && result.assets.length > 0) {
                    const newTone = { name: result.assets[0].name, uri: result.assets[0].uri };
                    const updatedTones = [...customTones, newTone];
                    setCustomTones(updatedTones);
                    saveMemory('cb_custom_tones', updatedTones);
                  }
                } catch (err) {
                  Alert.alert("Detailed Error", err.message || String(err));
                }
              }}>
                <Ionicons name="add-circle" size={32} color={accentColor} />
              </TouchableOpacity>
            </View>
            <Text style={{color: '#64748b', fontSize: 14, marginBottom: 25}}>Maintain your streak to unlock premium audio, or upload your own.</Text>
            
            <View style={{backgroundColor: '#0c121e', borderRadius: 20, padding: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)'}}>
              
              {/* CUSTOM TONES LIST */}
              {customTones.length > 0 && customTones.map((tone, idx) => {
                const isPlaying = currentlyPlaying === tone.name;
                const isCustomUnlocked = streak >= 10; // DAY 10 UNLOCK TIER

                return (
                  <View key={`custom-${idx}`} style={{flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)'}}>
                    <View style={{flexDirection: 'row', alignItems: 'center', flex: 1, paddingRight: 10}}>
                      <Ionicons name={isCustomUnlocked ? "folder-open" : "lock-closed"} size={20} color={isCustomUnlocked ? accentColor : '#334155'} style={{marginRight: 10}}/>
                      <Text numberOfLines={1} style={{color: isPlaying ? accentColor : (isCustomUnlocked ? 'white' : '#475569'), fontSize: 16, fontWeight: isPlaying ? '800' : '600', flex: 1}}>{tone.name}</Text>
                    </View>
                    <View style={{flexDirection: 'row', alignItems: 'center'}}>
                      <TouchableOpacity style={{padding: 8, marginRight: 5}} onPress={() => {
                        const updated = customTones.filter((_, i) => i !== idx);
                        setCustomTones(updated); saveMemory('cb_custom_tones', updated);
                        if (isPlaying) { stopAudio(); setCurrentlyPlaying(null); }
                      }}>
                         <Ionicons name="trash" size={18} color="#ef4444" />
                      </TouchableOpacity>
                      
                      {isCustomUnlocked ? (
                        <TouchableOpacity 
                          style={{padding: 10, backgroundColor: isPlaying ? accentColor : 'rgba(255,255,255,0.05)', borderRadius: 12}} 
                          onPress={async () => {
                            if (isPlaying) { await stopAudio(); setCurrentlyPlaying(null); } 
                            else { await stopAudio(); await playAudio(tone.name, customTones); setCurrentlyPlaying(tone.name); }
                          }}>
                          <Ionicons name={isPlaying ? "pause" : "play"} size={18} color={isPlaying ? 'white' : accentColor} />
                        </TouchableOpacity>
                      ) : (
                        <Text style={{color: '#ef4444', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase'}}>Day 10</Text>
                      )}
                    </View>
                  </View>
                )
              })}

              {/* DEFAULT TONES LIST */}
              {DEFAULT_TONES.map((tone, idx) => {
                const isUnlocked = streak >= tone.req;
                const isPlaying = currentlyPlaying === tone.name;
                const isBoss = tone.name === 'Boss B';

                return (
                  <View key={`default-${idx}`} style={{
                    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', 
                    paddingVertical: 15, 
                    paddingHorizontal: isBoss ? 15 : 0,
                    marginVertical: isBoss ? 5 : 0,
                    backgroundColor: isBoss ? 'rgba(250, 204, 21, 0.08)' : 'transparent',
                    borderRadius: isBoss ? 16 : 0,
                    borderWidth: isBoss ? 1 : 0,
                    borderColor: isBoss ? 'rgba(250, 204, 21, 0.3)' : 'transparent',
                    borderBottomWidth: (!isBoss && idx !== DEFAULT_TONES.length - 1) ? 1 : 0, 
                    borderBottomColor: 'rgba(255,255,255,0.05)'
                  }}>
                    <View style={{flexDirection: 'row', alignItems: 'center'}}>
                      <Ionicons 
                        name={isUnlocked ? (isBoss ? "star" : "musical-note") : "lock-closed"} 
                        size={20} 
                        color={isBoss ? (isUnlocked ? '#facc15' : '#854d0e') : (isUnlocked ? accentColor : '#334155')} 
                        style={{marginRight: 10}}
                      />
                      <Text style={{
                        color: isPlaying ? (isBoss ? '#facc15' : accentColor) : (isUnlocked ? (isBoss ? '#fde047' : 'white') : '#475569'), 
                        fontSize: 16, 
                        fontWeight: isPlaying || isBoss ? '900' : '600'
                      }}>
                        {tone.name}
                      </Text>
                    </View>
                    
                    {isUnlocked ? (
                      <TouchableOpacity 
                        style={{padding: 10, backgroundColor: isPlaying ? (isBoss ? '#facc15' : accentColor) : 'rgba(255,255,255,0.05)', borderRadius: 12}} 
                        onPress={async () => {
                          if (isPlaying) {
                            await stopAudio();
                            setCurrentlyPlaying(null);
                          } else {
                            await stopAudio();
                            await playAudio(tone.name, customTones);
                            setCurrentlyPlaying(tone.name);
                          }
                        }}>
                        <Ionicons name={isPlaying ? "pause" : "play"} size={18} color={isPlaying ? (isBoss ? '#000' : 'white') : (isBoss ? '#facc15' : accentColor)} />
                      </TouchableOpacity>
                    ) : (
                      <Text style={{color: isBoss ? '#ca8a04' : '#ef4444', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase'}}>
                        {`Day ${tone.req}`}
                      </Text>
                    )}
                  </View>
                )
              })}
            </View>
          </PremiumCard>
        )}

        {/* --- GUIDE / TUTORIAL VIEW --- */}
        {currentView === 'tutorial' && (
          <PremiumCard borderColor={accentColor}>
             <Text style={{color: 'white', fontSize: 22, fontWeight: '900', marginBottom: 25, textAlign: 'center', letterSpacing: -0.5}}>CircuitBreaker Guide</Text>
             
             <View style={{marginBottom: 25}}>
                <Text style={{color: accentColor, fontWeight: '800', fontSize: 15, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1}}>⚙️ The Engine</Text>
                <Text style={{color: '#cbd5e1', lineHeight: 22, fontSize: 15}}>This isn't a normal alarm. To shut it off, you must complete the required Proof of Wake challenge (Physics, Calculus, Matrix, or Focus PIN).</Text>
             </View>
             
             <View style={{marginBottom: 25}}>
                <Text style={{color: '#ef4444', fontWeight: '800', fontSize: 15, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1}}>👮 The Bad Cop System</Text>
                <Text style={{color: '#cbd5e1', lineHeight: 22, fontSize: 15}}>Snoozing more than 3 times triggers Bad Cop mode. The puzzle difficulty maxes out (Level 2), and the snooze button is permanently disabled.</Text>
             </View>
             
             <View style={{backgroundColor: '#0c121e', padding: 20, borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)'}}>
                <Text style={{color: '#facc15', fontWeight: '800', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 1}}>📐 Quick Cheat Sheet</Text>
                <Text style={{color: '#94a3b8', fontSize: 14, lineHeight: 28, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace'}}>
                  • Speed Triangle: d = v×t  |  v = d/t  |  t = d/v {"\n"}
                  • Kinematics: v_f = v_i + a×t {"\n"}
                  • Power Rule: d/dx (cxⁿ) = c·n·xⁿ⁻¹ {"\n"}
                  • String Format: Don't use spaces! {"\n"}
                  • Example: 12x^3+6x^2+2x
                </Text>
             </View>
          </PremiumCard>
        )}

      </ScrollView>

      {/* FLOATING BOTTOM NAVIGATION BAR */}
      <View style={styles.floatingNavBar}>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('dashboard')}>
            <Ionicons name="alarm" size={24} color={currentView === 'dashboard' ? '#3b82f6' : '#64748b'} />
            <Text style={[styles.navText, {color: currentView === 'dashboard' ? '#3b82f6' : '#64748b'}]}>Alarm</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('practice')}>
            <Ionicons name="game-controller" size={24} color={currentView === 'practice' ? '#10b981' : '#64748b'} />
            <Text style={[styles.navText, {color: currentView === 'practice' ? '#10b981' : '#64748b'}]}>Practice</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('matrix')}>
            <Ionicons name="grid" size={24} color={currentView === 'matrix' ? '#14b8a6' : '#64748b'} />
            <Text style={[styles.navText, {color: currentView === 'matrix' ? '#14b8a6' : '#64748b'}]}>Matrix</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('gallery')}>
            <Ionicons name="musical-notes" size={24} color={currentView === 'gallery' ? '#8b5cf6' : '#64748b'} />
            <Text style={[styles.navText, {color: currentView === 'gallery' ? '#8b5cf6' : '#64748b'}]}>Tunes</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('tutorial')}>
            <Ionicons name="book" size={24} color={currentView === 'tutorial' ? '#f97316' : '#64748b'} />
            <Text style={[styles.navText, {color: currentView === 'tutorial' ? '#f97316' : '#64748b'}]}>Guide</Text>
        </TouchableOpacity>
      </View>

    </View>
  );
}

// ==========================================
//   STYLESHEET
// ==========================================
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#090e17', alignItems: 'center', paddingHorizontal: 20 },
  header: { position: 'absolute', top: 50, width: '100%', zIndex: 100, alignItems: 'flex-start', paddingHorizontal: 20 },
  title: { fontSize: 32, fontWeight: '900', letterSpacing: -0.5 },
  subtitle: { fontSize: 16, color: '#64748b', marginBottom: 20 },
  
  streakContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(249, 115, 22, 0.08)', padding: 22, borderRadius: 28, width: '100%', marginBottom: 20, borderWidth: 1, borderColor: 'rgba(249, 115, 22, 0.3)' },
  streakIcon: { fontSize: 45, marginRight: 15 },
  streakTitle: { color: '#f97316', fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 2 },
  streakNumber: { color: 'white', fontSize: 38, fontWeight: '900', letterSpacing: -1 },
  streakText: { color: '#cbd5e1', fontSize: 16, fontWeight: '700', marginLeft: 4 },
  streakInfoBtn: { padding: 8, backgroundColor: 'rgba(249, 115, 22, 0.1)', borderRadius: 12 },

  premiumCard: { width: '100%', backgroundColor: '#131c2c', borderRadius: 28, padding: 25, borderWidth: 1, marginBottom: 20 },
  
  wheelContainer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', backgroundColor: '#0c121e', borderRadius: 20, paddingVertical: 15, marginBottom: 25, borderWidth: 1, borderColor: 'rgba(255,255,255,0.03)' },
  wheelHighlight: { position: 'absolute', top: ITEM_HEIGHT, height: ITEM_HEIGHT, width: '100%', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12 },
  wheelColon: { fontSize: 36, color: '#334155', fontWeight: 'bold', paddingHorizontal: 5, marginBottom: 5 },
  
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 25 },
  dayPill: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#0c121e', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 25, backgroundColor: '#0c121e', padding: 15, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.03)' },
  toggleText: { color: 'white', fontWeight: '600', fontSize: 16 },
  
  button: { flexDirection: 'row', padding: 18, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: 'white', fontWeight: 'bold', fontSize: 16, letterSpacing: 0.5 },
  
  alarmRow: { flexDirection: 'row', alignItems: 'center', width: '100%', paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  alarmTimeText: { fontSize: 32, fontWeight: '800', color: 'white', marginBottom: 4, letterSpacing: -1 },
  alarmSubText: { fontSize: 13, fontWeight: '600' },
  iconBtn: { padding: 10, backgroundColor: '#131c2c', borderRadius: 12, marginLeft: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  
  customDropdownBtn: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#0c121e', padding: 18, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  customDropdownList: { backgroundColor: '#131c2c', borderRadius: 16, marginTop: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  dropdownListItem: { padding: 18, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.03)' },
  
  clueBox: { backgroundColor: '#0c121e', padding: 25, borderRadius: 20, width: '100%', marginBottom: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  clueText: { color: 'white', fontSize: 18, lineHeight: 28, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace', textAlign: 'center', fontWeight: 'bold' },
  input: { width: '100%', backgroundColor: '#0c121e', color: 'white', fontSize: 22, padding: 20, borderRadius: 16, textAlign: 'center', marginBottom: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)', fontWeight: 'bold' },
  
  floatingNavBar: { position: 'absolute', bottom: 30, flexDirection: 'row', backgroundColor: 'rgba(19, 28, 44, 0.95)', paddingVertical: 15, paddingHorizontal: 15, borderRadius: 30, justifyContent: 'space-between', width: '92%', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.5, shadowRadius: 20, elevation: 15 },
  navItem: { alignItems: 'center', justifyContent: 'center', flex: 1 },
  navText: { fontSize: 10, fontWeight: '700', marginTop: 4 }
});