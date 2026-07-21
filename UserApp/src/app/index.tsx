import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, Alert, ActivityIndicator, TouchableOpacity, KeyboardAvoidingView, Platform, Modal, Switch } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from '../firebaseConfig';
import { collection, addDoc, doc, onSnapshot, serverTimestamp, getDocs, setDoc, getDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import * as Updates from 'expo-updates';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

async function registerForPushNotificationsAsync() {
  let token;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }
  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;
    try {
      const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    } catch (e) { 
      Alert.alert("Push Token Error", String(e));
      console.log(e); 
    }
  }
  return token;
}

const translations = {
  th: {
    welcome: "ยินดีต้อนรับกลับ",
    createAcc: "สร้างบัญชี",
    loginSub: "เข้าสู่ระบบเพื่อดำเนินการต่อ",
    regSub: "เข้าร่วมเพื่อเริ่มประเมิน",
    username: "ชื่อผู้ใช้",
    pin: "รหัส PIN 4 หลัก",
    login: "เข้าสู่ระบบ",
    register: "สมัครสมาชิก",
    needAcc: "ต้องการบัญชี? สมัครที่นี่",
    haveAcc: "มีบัญชีอยู่แล้ว? เข้าสู่ระบบ",
    pending: "รอการอนุมัติ",
    pendingSub: "กำลังรอการอนุมัติจากแอดมิน",
    denied: "ถูกปฏิเสธการเข้าถึง",
    deniedSub: "บัญชีของคุณถูกปฏิเสธ",
    logout: "ออกจากระบบ",
    hey: "Hey",
    currentLoc: "ตำแหน่งปัจจุบัน (ยืนยันแล้ว)",
    warning: "คำเตือน: ข้อมูลนี้อาจล้าสมัย",
    estLoc: "การประเมินตำแหน่ง (ยังไม่ยืนยัน)",
    where: "ออร่ามอนสเตอร์อยู่ที่ไหน?",
    submit: "ส่ง",
    noEst: "ยังไม่มีการคาดการณ์",
    cancel: "ยกเลิก",
    updatedBy: "อัปเดตโดย:",
    justNow: "เมื่อสักครู่",
    minAgo: "นาทีที่แล้ว",
    hr: "ชั่วโมง",
    min: "นาที",
    ago: "ที่แล้ว",
    noLoc: "ยังไม่มีตำแหน่ง",
    updateLocPlaceholder: "อัปเดตตำแหน่งที่ยืนยันแล้ว...",
    broadcast: "แจ้งตำแหน่ง",
    settings: "การตั้งค่า",
    updateApp: "ตรวจสอบการอัปเดต",
    save: "บันทึก"
  },
  en: {
    welcome: "Welcome Back",
    createAcc: "Create Account",
    loginSub: "Login to continue.",
    regSub: "Join to start estimating.",
    username: "Username",
    pin: "4-Digit PIN",
    login: "Login",
    register: "Register",
    needAcc: "Need an account? Register here.",
    haveAcc: "Already have an account? Login.",
    pending: "Pending Approval",
    pendingSub: "Waiting for admin approval.",
    denied: "Access Denied",
    deniedSub: "Your account was rejected.",
    logout: "Logout",
    hey: "Hey",
    currentLoc: "CURRENT LOCATION (CONFIRMED)",
    warning: "WARNING: THIS INFO COULD BE OUTDATED",
    estLoc: "ESTIMATED LOCATION (UNCONFIRMED)",
    where: "Where is the aura monster?",
    submit: "Submit",
    noEst: "No estimates right now.",
    cancel: "Cancel",
    updatedBy: "Updated by:",
    justNow: "Just now",
    minAgo: "min ago",
    hr: "hr",
    min: "min",
    ago: "ago",
    noLoc: "No active location.",
    updateLocPlaceholder: "Update confirmed location...",
    broadcast: "Broadcast",
    settings: "Settings",
    updateApp: "Check for Updates",
    save: "Save Changes"
  }
};

export default function UserApp() {
  const [lang, setLang] = useState('th');
  const t = translations[lang];

  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [authMode, setAuthMode] = useState('login'); 
  
  const [userStatus, setUserStatus] = useState(null); 
  const [loading, setLoading] = useState(true);
  
  const [announcement, setAnnouncement] = useState('');
  const [newLocationInput, setNewLocationInput] = useState('');
  
  const [announcementTime, setAnnouncementTime] = useState(null);
  const [exactTimeStr, setExactTimeStr] = useState('');
  const [updatedBy, setUpdatedBy] = useState('');
  const [timeAgoStr, setTimeAgoStr] = useState('');
  const [isOutdated, setIsOutdated] = useState(false);

  const [estimates, setEstimates] = useState([]);
  const [guess, setGuess] = useState('');
  
  const [showSettings, setShowSettings] = useState(false);
  const [settingsName, setSettingsName] = useState('');
  const [settingsPin, setSettingsPin] = useState('');
  const [settingsNotif, setSettingsNotif] = useState(true);
  const [pushToken, setPushToken] = useState(null);

  const [currentTime, setCurrentTime] = useState(Date.now());
  const [sessionStartTime, setSessionStartTime] = useState(Date.now());
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    const checkLogin = async () => {
      const savedUser = await AsyncStorage.getItem('auth_user');
      const savedPin = await AsyncStorage.getItem('auth_pin');
      if (savedUser && savedPin) {
        setUsername(savedUser);
        setPin(savedPin);
        setAuthMode(null);
        setSessionStartTime(Date.now());
        
        // Setup push tokens quietly in background
        registerForPushNotificationsAsync().then(token => {
          if (token) {
            setPushToken(token);
            updateDoc(doc(db, 'users', savedUser), { pushToken: token }).catch(()=>{});
          }
        });
        
        const userRef = doc(db, 'users', savedUser);
        getDoc(userRef).then(snap => {
          if (snap.exists() && snap.data().receiveNotifications !== undefined) {
            setSettingsNotif(snap.data().receiveNotifications);
          }
        });
        
        // Check current status
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) setUserStatus(userSnap.data().status);
      } else {
        setAuthMode('login');
      }
      setAppReady(true);
      setLoading(false);
    };
    checkLogin();
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(Date.now());
      if (announcementTime) {
        const diffMs = Date.now() - announcementTime.getTime();
        const mins = Math.floor(diffMs / 60000);
        const hrs = Math.floor(mins / 60);
        
        if (mins < 1) setTimeAgoStr(t.justNow);
        else if (hrs < 1) setTimeAgoStr(`${mins} ${t.minAgo}`);
        else setTimeAgoStr(`${hrs} ${t.hr} ${mins % 60} ${t.min} ${t.ago}`);

        setIsOutdated(diffMs > 3600000);
      }
    }, 10000); 
    return () => clearInterval(interval);
  }, [announcementTime, lang]);

  useEffect(() => {
    if (userStatus !== 'approved') return;

    // Listen for Global Panic Button
    const unsubPanic = onSnapshot(doc(db, 'settings', 'panic'), (docSnap) => {
      if (docSnap.exists() && docSnap.data().timestamp > sessionStartTime) {
        handleLogout(); // Silent boot to login screen
      }
    });

    const unsubAnnounce = onSnapshot(doc(db, 'announcements', 'active'), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setAnnouncement(data.text || t.noLoc);
        setUpdatedBy(data.updatedBy || 'System');
        
        const updated = new Date(data.updatedAt);
        setAnnouncementTime(updated);
        
        const rawHours = updated.getHours();
        const ampm = rawHours >= 12 ? 'PM' : 'AM';
        const hours = (rawHours % 12 || 12).toString();
        const minutes = updated.getMinutes().toString().padStart(2, '0');
        setExactTimeStr(`${hours}:${minutes} ${ampm}`);
        
        const diffMs = Date.now() - updated.getTime();
        const mins = Math.floor(diffMs / 60000);
        const hrs = Math.floor(mins / 60);
        if (mins < 1) setTimeAgoStr(t.justNow);
        else if (hrs < 1) setTimeAgoStr(`${mins} ${t.minAgo}`);
        else setTimeAgoStr(`${hrs} ${t.hr} ${mins % 60} ${t.min} ${t.ago}`);

        setIsOutdated(diffMs > 3600000);
      } else {
        setAnnouncement(t.noLoc);
      }
    });

    const unsubEst = onSnapshot(collection(db, 'estimates'), (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => {
        const timeA = a.createdAt ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });
      setEstimates(data);
    });

    const unsubTimer = onSnapshot(doc(db, 'timers', 'estimates'), async (docSnap) => {
      if (docSnap.exists() && Date.now() > docSnap.data().nextClear) {
        try {
          await setDoc(doc(db, 'timers', 'estimates'), { nextClear: Date.now() + 30 * 60 * 1000 });
          const snap = await getDocs(collection(db, 'estimates'));
          snap.forEach(async (d) => await deleteDoc(d.ref));
        } catch (e) {}
      } else if (!docSnap.exists()) {
        await setDoc(doc(db, 'timers', 'estimates'), { nextClear: Date.now() + 30 * 60 * 1000 });
      }
    });

    return () => {
      unsubPanic();
      unsubAnnounce();
      unsubEst();
      unsubTimer();
    };
  }, [userStatus, lang, sessionStartTime]);

  useEffect(() => {
    if (!username || !userStatus) return;
    const unsubUser = onSnapshot(doc(db, 'users', username.toLowerCase()), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setUserStatus(data.status);
        
        // Listen for Individual Boot command
        if (data.forceLogoutTime && data.forceLogoutTime > sessionStartTime) {
          handleLogout();
        }
      }
    });
    return () => unsubUser();
  }, [username, userStatus, sessionStartTime]);

  const executeAuth = async () => {
    if (!username.trim() || !pin.trim()) {
      Alert.alert("Error", "Please fill fields.");
      return;
    }
    
    setLoading(true);
    const userId = username.trim().toLowerCase();
    const pinStr = pin.trim();
    
    const timeoutId = setTimeout(() => {
      setLoading(false);
      Alert.alert("Error", "Timeout");
    }, 10000);

    try {
      const userRef = doc(db, 'users', userId);
      const userSnap = await getDoc(userRef);
      
      if (authMode === 'register') {
        if (userSnap.exists()) {
          Alert.alert("Error", "Taken");
        } else {
          let newStatus = 'pending';
          const settingsSnap = await getDoc(doc(db, 'settings', 'admin'));
          if (settingsSnap.exists() && settingsSnap.data().autoApprove) {
            newStatus = 'approved';
          }
          await setDoc(userRef, { username: username.trim(), pin: pinStr, status: newStatus, createdAt: serverTimestamp(), receiveNotifications: true });
          
          await AsyncStorage.setItem('auth_user', userId);
          await AsyncStorage.setItem('auth_pin', pinStr);
          setUserStatus(newStatus);
          setUsername(userId);
          setSessionStartTime(Date.now());
          
          if (settingsSnap.exists() && settingsSnap.data().adminPushToken) {
            fetch('https://exp.host/--/api/v2/push/send', {
              method: 'POST',
              headers: { Accept: 'application/json', 'Accept-encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
              body: JSON.stringify([{
                to: settingsSnap.data().adminPushToken,
                sound: 'default',
                title: '🚨 New Registration!',
                body: `${username.trim()} is requesting access!`,
              }]),
            }).catch(() => {});
          }
        }
      } else {
        if (!userSnap.exists()) {
          Alert.alert("Error", "Not found");
        } else {
          const userData = userSnap.data();
          if (userData.pin !== pinStr) {
            Alert.alert("Error", "Wrong PIN");
          } else if (userData.status === 'approved') {
            await AsyncStorage.setItem('auth_user', username.toLowerCase());
            await AsyncStorage.setItem('auth_pin', pinStr);
            setUsername(username.toLowerCase());
            setAuthMode(null);
            setSessionStartTime(Date.now());
            
            const token = await registerForPushNotificationsAsync();
            if (token) {
              setPushToken(token);
              await updateDoc(doc(db, 'users', username.toLowerCase()), { pushToken: token });
            }
            if (userData.receiveNotifications !== undefined) {
              setSettingsNotif(userData.receiveNotifications);
            }
            setUserStatus(userData.status);
          } else {
            // Pending or Rejected
            setUserStatus(userData.status);
          }
        }
      }
    } catch (e) {
      Alert.alert("Error", `Fail: ${e.message}`);
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  };

  const checkForUpdates = async () => {
    try {
      if (__DEV__) {
        Alert.alert("Dev Mode", "OTA Updates are disabled in local testing. This button will work on the actual Android APK!");
        return;
      }
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        Alert.alert("Up to date", "You are on the latest version.");
      }
    } catch (e) {
      Alert.alert("Error", `Could not check for updates: ${e.message}`);
    }
  };

  const saveSettings = async () => {
    if (!settingsName.trim() || !settingsPin.trim()) return;
    try {
      setLoading(true);
      if (settingsName.toLowerCase() !== username.toLowerCase()) {
        const userRef = doc(db, 'users', username.toLowerCase());
        const userSnap = await getDoc(userRef);
        const newName = settingsName.trim();
        const newId = newName.toLowerCase();
        
        const checkRef = await getDoc(doc(db, 'users', newId));
        if (checkRef.exists()) {
           Alert.alert("Error", "Username taken");
           setLoading(false);
           return;
        }

        await setDoc(doc(db, 'users', newId), {
          username: newName,
          pin: settingsPin.trim(),
          status: userSnap.data().status,
          createdAt: userSnap.data().createdAt || serverTimestamp(),
          receiveNotifications: settingsNotif
        });
        await deleteDoc(userRef);
        
        await AsyncStorage.setItem('auth_user', newName);
        setUsername(newName);
      } else {
        await updateDoc(doc(db, 'users', username.toLowerCase()), { 
          pin: settingsPin.trim(),
          receiveNotifications: settingsNotif
        });
      }
      
      await AsyncStorage.setItem('auth_pin', settingsPin.trim());
      setPin(settingsPin.trim());
      setShowSettings(false);
      Alert.alert("Success", "Settings saved!");
    } catch (e) {
      Alert.alert("Error", e.message);
    } finally {
      setLoading(false);
    }
  };

  const broadcastLocation = async () => {
    if (!newLocationInput.trim()) return;
    try {
      const locText = newLocationInput.trim();
      await setDoc(doc(db, 'announcements', 'active'), {
        text: locText,
        updatedAt: new Date().toISOString(),
        updatedBy: username
      });
      setNewLocationInput('');

      const usersSnap = await getDocs(collection(db, 'users'));
      const messages = [];
      usersSnap.forEach(docSnap => {
        const data = docSnap.data();
        if (data.pushToken && data.username.toLowerCase() !== username.toLowerCase() && data.receiveNotifications !== false) {
          messages.push({
            to: data.pushToken,
            sound: 'default',
            title: `🚨 Target Spotted!`,
            body: `${username} confirmed location: ${locText}`,
          });
        }
      });
      
      if (messages.length > 0) {
        fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(messages),
        }).catch(() => {});
      }
      
      // Discord Webhook
      fetch('https://discord.com/api/webhooks/1528342278593314846/b-MnbSa0Q8Lm-BEv_PeopAAe0zfsthwSVynm52l6zo0d9NHK-_ktMc66MOthv5D4pOxo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `🚨 **TARGET SPOTTED** 🚨\n**Location:** ${locText}\n**Reporter:** ${username}\n**Time:** ${new Date().toLocaleString()}`
        })
      }).catch(() => {});
      
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  const submitGuess = async () => {
    if (!guess.trim()) return;
    try {
      await addDoc(collection(db, 'estimates'), { username, text: guess, createdAt: serverTimestamp() });
      setGuess('');
    } catch (e) {}
  };

  const handleLogout = async () => {
    await AsyncStorage.removeItem('auth_user');
    await AsyncStorage.removeItem('auth_pin');
    setUserStatus(null);
  };

  const LanguageToggle = () => (
    <View style={styles.langToggle}>
      <TouchableOpacity onPress={() => setLang('th')} style={[styles.langBtn, lang === 'th' && styles.langBtnActive]}>
        <Text style={[styles.langText, lang === 'th' && styles.langTextActive]}>TH</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => setLang('en')} style={[styles.langBtn, lang === 'en' && styles.langBtnActive]}>
        <Text style={[styles.langText, lang === 'en' && styles.langTextActive]}>EN</Text>
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.containerAuth, {justifyContent: 'center', alignItems: 'center'}]}>
        <ActivityIndicator size="large" color="#4A90E2" />
      </View>
    );
  }

  if (!userStatus) {
    const isLogin = authMode === 'login';
    const primaryColor = isLogin ? '#4A90E2' : '#8E44AD';
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.containerAuth, {backgroundColor: isLogin ? '#F4F7FA' : '#F9F4FA'}]}>
        <LanguageToggle />
        <View style={styles.authCard}>
          <Text style={styles.authTitle}>{isLogin ? t.welcome : t.createAcc}</Text>
          <Text style={styles.authSubtitle}>{isLogin ? t.loginSub : t.regSub}</Text>
          <TextInput style={styles.inputModern} placeholder={t.username} placeholderTextColor="#aaa" value={username} onChangeText={setUsername} autoCapitalize="none" />
          <TextInput style={styles.inputModern} placeholder={t.pin} placeholderTextColor="#aaa" secureTextEntry keyboardType="numeric" value={pin} onChangeText={setPin} />
          
          <TouchableOpacity style={[styles.primaryButton, {backgroundColor: primaryColor}]} onPress={executeAuth}>
            <Text style={styles.primaryButtonText}>{isLogin ? t.login : t.register}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={{marginTop: 20}} onPress={() => setAuthMode(isLogin ? 'register' : 'login')}>
            <Text style={{textAlign: 'center', color: primaryColor, fontWeight: 'bold'}}>{isLogin ? t.needAcc : t.haveAcc}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }

  if (userStatus === 'pending' || userStatus === 'rejected') {
    const isPending = userStatus === 'pending';
    return (
      <View style={[styles.containerAuth, {justifyContent: 'center'}]}>
        <LanguageToggle />
        <View style={styles.authCard}>
          <Text style={[styles.authTitle, {color: isPending ? '#f39c12' : '#e74c3c'}]}>{isPending ? t.pending : t.denied}</Text>
          <Text style={styles.authSubtitle}>{isPending ? `${t.pendingSub} (${username})` : t.deniedSub}</Text>
          <TouchableOpacity style={[styles.primaryButton, {backgroundColor: '#7f8c8d', marginTop: 20}]} onPress={handleLogout}>
            <Text style={styles.primaryButtonText}>{t.logout}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.containerDashboard}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{paddingBottom: 50}} keyboardShouldPersistTaps="handled">
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.welcomeText}>{t.hey}, {username}</Text>
            <LanguageToggle />
          </View>
          <View style={{alignItems: 'flex-end', gap: 10}}>
            <TouchableOpacity onPress={handleLogout}>
              <Text style={styles.logoutText}>{t.logout}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setSettingsName(username); setSettingsPin(pin); setShowSettings(true); }}>
              <Text style={{color: '#7f8c8d', fontWeight: 'bold'}}>{t.settings} ⚙️</Text>
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Current Location Tab */}
        <View style={[styles.card, {backgroundColor: '#2C3E50', alignItems: 'center', paddingVertical: 30}]}>
          <Text style={{color: '#95A5A6', fontSize: 12, fontWeight: 'bold', letterSpacing: 1, marginBottom: 15}}>{t.currentLoc}</Text>
          <Text style={{ fontSize: 32, fontWeight: '900', color: '#fff', textAlign: 'center', marginBottom: 15 }}>
            {announcement.toUpperCase()}
          </Text>
          
          <View style={{flexDirection: 'row', alignItems: 'center', gap: 10}}>
            {exactTimeStr ? (
              <View style={{backgroundColor: 'rgba(0,0,0,0.3)', paddingHorizontal: 15, paddingVertical: 5, borderRadius: 20}}>
                <Text style={{color: '#f1c40f', fontWeight: '900', letterSpacing: 1}}>{exactTimeStr}</Text>
              </View>
            ) : null}
            <View style={{backgroundColor: 'rgba(255,255,255,0.1)', paddingHorizontal: 15, paddingVertical: 5, borderRadius: 20}}>
              <Text style={{color: '#fff', fontWeight: 'bold'}}>{timeAgoStr}</Text>
            </View>
          </View>

          {updatedBy ? (
            <Text style={{color: '#bdc3c7', fontSize: 12, marginTop: 15, fontStyle: 'italic'}}>
              {t.updatedBy} {updatedBy}
            </Text>
          ) : null}

          {isOutdated && (
            <View style={{backgroundColor: '#e74c3c', marginTop: 20, padding: 15, borderRadius: 10, width: '100%'}}>
              <Text style={{color: '#fff', fontWeight: '900', textAlign: 'center', fontSize: 16}}>
                {t.warning}
              </Text>
            </View>
          )}

          {/* User Input to Broadcast Location */}
          <View style={{flexDirection: 'row', marginTop: 25, width: '100%', backgroundColor: 'rgba(0,0,0,0.2)', padding: 10, borderRadius: 16}}>
            <TextInput 
              style={[styles.inputModern, {flex: 1, marginBottom: 0, marginRight: 10, backgroundColor: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'transparent'}]} 
              placeholder={t.updateLocPlaceholder} 
              placeholderTextColor="#95A5A6" 
              value={newLocationInput} 
              onChangeText={setNewLocationInput} 
            />
            <TouchableOpacity style={[styles.primaryButton, {justifyContent: 'center', backgroundColor: '#e67e22', paddingHorizontal: 15}]} onPress={broadcastLocation}>
              <Text style={styles.primaryButtonText}>{t.broadcast}</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Estimated Location Tab */}
        <View style={styles.card}>
          <Text style={[styles.cardTitle, {marginBottom: 15}]}>{t.estLoc}</Text>
          <View style={{flexDirection: 'row', marginBottom: 20}}>
            <TextInput style={[styles.inputModern, {flex: 1, marginBottom: 0, marginRight: 10}]} placeholder={t.where} placeholderTextColor="#aaa" value={guess} onChangeText={setGuess} />
            <TouchableOpacity style={[styles.primaryButton, {justifyContent: 'center', backgroundColor: '#34495E'}]} onPress={submitGuess}>
              <Text style={styles.primaryButtonText}>{t.submit}</Text>
            </TouchableOpacity>
          </View>
          {estimates.length === 0 && <Text style={{fontStyle: 'italic', color: '#7f8c8d'}}>{t.noEst}</Text>}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingRight: 20, paddingBottom: 10}}>
            {estimates.map((est) => {
              let estTimeStr = "";
              if (est.createdAt) {
                const diffMs = currentTime - est.createdAt.toMillis();
                const mins = Math.floor(diffMs / 60000);
                if (mins < 1) estTimeStr = t.justNow;
                else estTimeStr = `${mins} ${t.minAgo}`;
              }
              return (
                <View key={est.id} style={styles.estimateBox}>
                  <View>
                    <Text style={styles.estimateName}>{est.username}</Text>
                    <Text style={{textAlign: 'center', color: '#95a5a6', fontSize: 10, marginBottom: 10}}>{estTimeStr}</Text>
                    <Text style={styles.estimateText}>{est.text}</Text>
                  </View>
                  {est.username === username && (
                    <TouchableOpacity style={styles.cancelBtn} onPress={() => deleteDoc(doc(db, 'estimates', est.id))}>
                      <Text style={styles.cancelBtnText}>{t.cancel}</Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </ScrollView>
        </View>
      </ScrollView>
      
      <Modal visible={showSettings} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)'}}>
          <View style={{backgroundColor: '#fff', margin: 20, padding: 25, borderRadius: 20}}>
            <Text style={{fontSize: 20, fontWeight: 'bold', marginBottom: 15}}>{t.settings}</Text>
            <TextInput style={styles.inputModern} placeholder={t.username} value={settingsName} onChangeText={setSettingsName} autoCapitalize="none" />
            <TextInput style={styles.inputModern} placeholder={t.pin} value={settingsPin} onChangeText={setSettingsPin} secureTextEntry keyboardType="numeric" />
            
            <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15, paddingHorizontal: 5}}>
              <Text style={{fontWeight: 'bold', color: '#2C3E50'}}>Push Notifications</Text>
              <Switch value={settingsNotif} onValueChange={setSettingsNotif} trackColor={{ false: "#ccc", true: "#27ae60" }} />
            </View>
            
            <View style={{flexDirection: 'row', gap: 10, marginTop: 10}}>
              <TouchableOpacity style={[styles.primaryButton, {flex: 1, backgroundColor: '#95a5a6'}]} onPress={() => setShowSettings(false)}>
                <Text style={styles.primaryButtonText}>{t.cancel}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryButton, {flex: 1, backgroundColor: '#2ecc71'}]} onPress={saveSettings}>
                <Text style={styles.primaryButtonText}>{t.save}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={{marginTop: 20, backgroundColor: '#3498db', padding: 15, borderRadius: 12, alignItems: 'center'}} onPress={checkForUpdates}>
              <Text style={{color: '#fff', fontWeight: 'bold'}}>{t.updateApp} 🔄</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  containerAuth: { flex: 1, padding: 20, justifyContent: 'center' },
  authCard: { backgroundColor: '#fff', padding: 30, borderRadius: 24, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 20, elevation: 10 },
  authTitle: { fontSize: 32, fontWeight: '900', color: '#2C3E50', textAlign: 'center', marginBottom: 10 },
  authSubtitle: { fontSize: 16, color: '#7F8C8D', textAlign: 'center', marginBottom: 35 },
  
  langToggle: { flexDirection: 'row', alignSelf: 'center', backgroundColor: '#E9ECEF', borderRadius: 20, padding: 4, marginBottom: 20 },
  langBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16 },
  langBtnActive: { backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 4, elevation: 2 },
  langText: { fontWeight: '700', color: '#7F8C8D', fontSize: 12 },
  langTextActive: { color: '#2C3E50' },

  containerDashboard: { flex: 1, padding: 20, backgroundColor: '#F4F7FA' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 50, marginBottom: 25 },
  welcomeText: { fontSize: 24, fontWeight: '900', color: '#2C3E50', marginBottom: 10 },
  logoutText: { color: '#e74c3c', fontWeight: 'bold', fontSize: 16, marginBottom: 10 },
  
  card: { backgroundColor: '#fff', padding: 20, borderRadius: 20, marginBottom: 20, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 15, elevation: 5 },
  cardTitle: { fontSize: 18, fontWeight: '800', color: '#2C3E50' },
  inputModern: { backgroundColor: '#F8F9FA', borderWidth: 1, borderColor: '#E9ECEF', borderRadius: 12, padding: 16, fontSize: 16, color: '#2C3E50', marginBottom: 15 },
  primaryButton: { padding: 16, borderRadius: 12, alignItems: 'center' },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  estimateBox: { backgroundColor: '#F8F9FA', borderWidth: 1, borderColor: '#E9ECEF', borderRadius: 16, padding: 15, marginRight: 15, width: 220, justifyContent: 'space-between' },
  estimateName: { fontWeight: '800', color: '#34495E', marginBottom: 5, fontSize: 16, textAlign: 'center' },
  estimateText: { color: '#2C3E50', fontSize: 18, marginBottom: 15, textAlign: 'center' },
  cancelBtn: { backgroundColor: '#e74c3c', paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  cancelBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 12 }
});
