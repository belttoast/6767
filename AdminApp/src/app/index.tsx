import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, ScrollView, StyleSheet, Alert, TouchableOpacity, Switch, KeyboardAvoidingView, Platform, Modal } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { db } from '../firebaseConfig';
import { collection, doc, setDoc, getDocs, deleteDoc, onSnapshot, updateDoc, serverTimestamp } from 'firebase/firestore';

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
    } catch (e) { console.log(e); }
  }
  return token;
}

export default function AdminApp() {
  const [pin, setPin] = useState('');
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [announcementInput, setAnnouncementInput] = useState('');
  const [estCount, setEstCount] = useState(0);
  const [autoApprove, setAutoApprove] = useState(false);
  const [customPushInput, setCustomPushInput] = useState('');
  
  const [users, setUsers] = useState([]);
  
  // Edit User State
  const [editingUser, setEditingUser] = useState(null);
  const [editName, setEditName] = useState('');
  const [editPin, setEditPin] = useState('');

  useEffect(() => {
    if (!isAdmin) return;
    
    registerForPushNotificationsAsync().then(token => {
      if (token) {
        setDoc(doc(db, 'settings', 'admin'), { adminPushToken: token }, { merge: true }).catch(()=>{});
      }
    });
    
    const unsubEst = onSnapshot(collection(db, 'estimates'), (snap) => setEstCount(snap.size));
    
    const unsubSettings = onSnapshot(doc(db, 'settings', 'admin'), (docSnap) => {
      if (docSnap.exists()) {
        setAutoApprove(docSnap.data().autoApprove || false);
      }
    });

    const unsubUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return 0;
      });
      setUsers(data);
    });
    
    return () => {
      unsubEst();
      unsubSettings();
      unsubUsers();
    };
  }, [isAdmin]);

  const checkForUpdates = async () => {
    try {
      const update = await Updates.checkForUpdateAsync();
      if (update.isAvailable) {
        await Updates.fetchUpdateAsync();
        Alert.alert("Success", "Update downloaded, restarting now...");
        await Updates.reloadAsync();
      } else {
        Alert.alert("Info", "App is up to date.");
      }
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  const toggleAutoApprove = async (value) => {
    try {
      await setDoc(doc(db, 'settings', 'admin'), { autoApprove: value }, { merge: true });
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  const updateAnnouncement = async () => {
    if (!announcementInput.trim()) return;
    try {
      const locText = announcementInput.trim();
      await setDoc(doc(db, 'announcements', 'active'), {
        text: locText,
        updatedAt: new Date().toISOString(),
        updatedBy: 'Admin'
      });
      setAnnouncementInput('');
      Alert.alert("Success", "Location Broadcasted");

      const usersSnap = await getDocs(collection(db, 'users'));
      const messages = [];
      usersSnap.forEach(docSnap => {
        const data = docSnap.data();
        if (data.pushToken && data.receiveNotifications !== false) {
          messages.push({
            to: data.pushToken,
            sound: 'default',
            title: `🚨 Target Spotted!`,
            body: `Admin confirmed location: ${locText}`,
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
          content: `🚨 **TARGET SPOTTED** 🚨\n**Location:** ${locText}\n**Reporter:** ADMIN\n**Time:** ${new Date().toLocaleString()}`
        })
      }).catch(() => {});
      
      Alert.alert("Success", "Announcement & Location updated!");
    } catch (e) { Alert.alert("Error", e.message); }
  };

  const sendCustomPush = async () => {
    if (!customPushInput.trim()) return;
    try {
      const usersSnap = await getDocs(collection(db, 'users'));
      const messages = [];
      usersSnap.forEach(docSnap => {
        const data = docSnap.data();
        if (data.pushToken) {
          messages.push({
            to: data.pushToken,
            sound: 'default',
            title: `Admin Message`,
            body: customPushInput.trim(),
          });
        }
      });
      if (messages.length > 0) {
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(messages),
        });
        setCustomPushInput('');
        Alert.alert("Success", "Notification sent");
      }
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  const clearEstimates = async () => {
    Alert.alert(
      "Confirm Wipe",
      "Are you sure you want to delete all current guesses?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Wipe Guesses", onPress: async () => {
            try {
              const snap = await getDocs(collection(db, 'estimates'));
              snap.forEach(async (d) => await deleteDoc(d.ref));
              Alert.alert("Cleared", "All guesses deleted.");
            } catch (e) {
              Alert.alert("Error", e.message);
            }
          }, style: 'destructive'
        }
      ]
    );
  };

  const setStatus = async (userId, newStatus) => {
    try {
      await updateDoc(doc(db, 'users', userId), { status: newStatus });
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  const deleteUser = async (userId) => {
    Alert.alert(
      "Confirm Delete",
      "Completely delete this user?",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", onPress: async () => {
            try {
              await deleteDoc(doc(db, 'users', userId));
            } catch (e) {
              Alert.alert("Error", e.message);
            }
          }, style: 'destructive'
        }
      ]
    );
  };

  const triggerGlobalPanic = async () => {
    Alert.alert(
      "🚨 GLOBAL PANIC 🚨",
      "This will INSTANTLY force logout EVERY student. Use this if the teacher is taking phones.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "INITIATE LOCKDOWN", onPress: async () => {
            try {
              await setDoc(doc(db, 'settings', 'panic'), { timestamp: Date.now() });
              Alert.alert("LOCKED", "All phones have been booted to the login screen silently.");
            } catch (e) {
              Alert.alert("Error", e.message);
            }
          }, style: 'destructive'
        }
      ]
    );
  };

  const bootUser = async (userId) => {
    try {
      await updateDoc(doc(db, 'users', userId), { forceLogoutTime: Date.now() });
      Alert.alert("Booted", "User silently kicked to login screen.");
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  const openEditModal = (user) => {
    setEditingUser(user);
    setEditName(user.username);
    setEditPin(user.pin);
  };

  const saveUserEdit = async () => {
    if (!editName.trim() || !editPin.trim()) return;
    try {
      if (editName.toLowerCase() !== editingUser.id) {
        await setDoc(doc(db, 'users', editName.toLowerCase()), {
          username: editName.trim(),
          pin: editPin.trim(),
          status: editingUser.status,
          createdAt: editingUser.createdAt || serverTimestamp()
        });
        await deleteDoc(doc(db, 'users', editingUser.id));
      } else {
        await updateDoc(doc(db, 'users', editingUser.id), { pin: editPin.trim() });
      }
      setEditingUser(null);
      Alert.alert("Success", "User details updated.");
    } catch (e) {
      Alert.alert("Error", e.message);
    }
  };

  if (!isAdmin) {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.containerAuth}>
        <View style={styles.authCard}>
          <Text style={styles.authTitle}>Admin Portal</Text>
          <Text style={styles.authSubtitle}>Restricted access.</Text>
          <TextInput 
            style={styles.inputModern} 
            placeholder="Enter Master PIN" 
            placeholderTextColor="#aaa"
            secureTextEntry
            keyboardType="numeric"
            value={pin}
            onChangeText={setPin}
          />
          <TouchableOpacity style={[styles.primaryButton, {backgroundColor: '#e74c3c'}]} onPress={() => {
            if (pin === '6767') setIsAdmin(true);
            else Alert.alert("Error", "Invalid PIN");
          }}>
            <Text style={styles.primaryButtonText}>Access System</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <ScrollView style={styles.containerDashboard} contentContainerStyle={{paddingBottom: 50}}>
      
      <View style={[styles.rowBetween, {marginTop: 50, marginBottom: 25}]}>
        <Text style={styles.dashboardHeader}>Admin Dashboard</Text>
        <TouchableOpacity style={{backgroundColor: '#3498db', padding: 10, borderRadius: 8}} onPress={checkForUpdates}>
          <Text style={{color: '#fff', fontWeight: 'bold'}}>🔄 Update App</Text>
        </TouchableOpacity>
      </View>

      <View style={{flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 20}}>
        <TouchableOpacity style={{backgroundColor: '#c0392b', padding: 10, borderRadius: 8}} onPress={triggerGlobalPanic}>
          <Text style={{color: '#fff', fontWeight: '900'}}>🚨 PANIC 🚨</Text>
        </TouchableOpacity>
      </View>
      
      <View style={[styles.card, styles.rowBetween]}>
        <View>
          <Text style={styles.cardTitle}>Auto-Approve Users</Text>
          <Text style={{color: '#7f8c8d', fontSize: 12}}>Automatically grant access to new signups.</Text>
        </View>
        <Switch 
          value={autoApprove} 
          onValueChange={toggleAutoApprove}
          trackColor={{ false: "#ccc", true: "#27ae60" }}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Force Update Location</Text>
        <TextInput
          style={[styles.inputModern, { height: 100, textAlignVertical: 'top' }]}
          placeholder="Where is the teacher right now?"
          placeholderTextColor="#aaa"
          multiline
          value={announcementInput}
          onChangeText={setAnnouncementInput}
        />
        <TouchableOpacity style={[styles.primaryButton, {backgroundColor: '#2980b9'}]} onPress={updateAnnouncement}>
          <Text style={styles.primaryButtonText}>Broadcast Location</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Custom Push Notification</Text>
        <TextInput
          style={styles.inputModern}
          placeholder="Type custom push notification..."
          placeholderTextColor="#aaa"
          value={customPushInput}
          onChangeText={setCustomPushInput}
        />
        <TouchableOpacity style={[styles.primaryButton, {backgroundColor: '#8e44ad'}]} onPress={sendCustomPush}>
          <Text style={styles.primaryButtonText}>Send Push Notification</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Active Guesses ({estCount})</Text>
          <TouchableOpacity style={styles.dangerButtonSm} onPress={clearEstimates}>
            <Text style={styles.dangerButtonTextSm}>Wipe All</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>User Management ({users.length})</Text>
        {users.length === 0 && <Text style={{fontStyle: 'italic', color: '#7f8c8d'}}>No registered users yet.</Text>}
        
        {users.map(u => (
          <View key={u.id} style={styles.userRow}>
            <View style={{flex: 1}}>
              <View style={{flexDirection: 'row', alignItems: 'center', gap: 10}}>
                <Text style={styles.userName}>{u.username}</Text>
                <TouchableOpacity onPress={() => openEditModal(u)} style={{backgroundColor: '#ecf0f1', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4}}>
                  <Text style={{fontSize: 10, fontWeight: 'bold', color: '#7f8c8d'}}>EDIT</Text>
                </TouchableOpacity>
              </View>
              <Text style={{color: '#7f8c8d', fontSize: 12}}>PIN: {u.pin}</Text>
              <Text style={{
                color: u.status === 'pending' ? '#f39c12' : u.status === 'approved' ? '#27ae60' : '#e74c3c',
                fontWeight: '800',
                marginTop: 4,
                fontSize: 12
              }}>STATUS: {u.status.toUpperCase()}</Text>
            </View>
            
            <View style={{alignItems: 'flex-end', gap: 5}}>
              <View style={{flexDirection: 'row', gap: 5}}>
                {u.status !== 'approved' && (
                  <TouchableOpacity style={styles.actionBtnApprove} onPress={() => setStatus(u.id, 'approved')}>
                    <Text style={styles.actionBtnText}>Approve</Text>
                  </TouchableOpacity>
                )}
                {u.status !== 'rejected' && (
                  <TouchableOpacity style={styles.actionBtnReject} onPress={() => setStatus(u.id, 'rejected')}>
                    <Text style={styles.actionBtnText}>Reject</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.actionBtnDelete} onPress={() => deleteUser(u.id)}>
                  <Text style={styles.actionBtnText}>Del</Text>
                </TouchableOpacity>
              </View>
              {u.status === 'approved' && (
                <TouchableOpacity style={{backgroundColor: '#8e44ad', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6}} onPress={() => bootUser(u.id)}>
                  <Text style={{color: '#fff', fontSize: 10, fontWeight: '900'}}>Force Boot</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
      </View>
      <View style={{height: 50}} />

      {/* Edit User Modal */}
      <Modal visible={editingUser !== null} transparent animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)'}}>
          <View style={{backgroundColor: '#fff', margin: 20, padding: 25, borderRadius: 20}}>
            <Text style={{fontSize: 20, fontWeight: 'bold', marginBottom: 15}}>Edit User</Text>
            <Text style={{fontSize: 12, color: '#7f8c8d', marginBottom: 5}}>Username</Text>
            <TextInput style={styles.inputModern} value={editName} onChangeText={setEditName} />
            <Text style={{fontSize: 12, color: '#7f8c8d', marginBottom: 5}}>PIN Password</Text>
            <TextInput style={styles.inputModern} value={editPin} onChangeText={setEditPin} keyboardType="numeric" />
            
            <View style={{flexDirection: 'row', gap: 10, marginTop: 10}}>
              <TouchableOpacity style={[styles.primaryButton, {flex: 1, backgroundColor: '#95a5a6'}]} onPress={() => setEditingUser(null)}>
                <Text style={styles.primaryButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryButton, {flex: 1, backgroundColor: '#2ecc71'}]} onPress={saveUserEdit}>
                <Text style={styles.primaryButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  containerAuth: { flex: 1, padding: 20, backgroundColor: '#2C3E50', justifyContent: 'center' },
  authCard: { backgroundColor: '#fff', padding: 30, borderRadius: 20, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 15, elevation: 5 },
  authTitle: { fontSize: 28, fontWeight: '800', color: '#2C3E50', textAlign: 'center', marginBottom: 10 },
  authSubtitle: { fontSize: 16, color: '#7F8C8D', textAlign: 'center', marginBottom: 30 },
  
  containerDashboard: { flex: 1, padding: 20, backgroundColor: '#F4F7FA' },
  dashboardHeader: { fontSize: 28, fontWeight: '900', color: '#2C3E50' },
  
  card: { backgroundColor: '#fff', padding: 20, borderRadius: 16, marginBottom: 20, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 10, elevation: 3 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: '#2C3E50', marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  
  inputModern: { backgroundColor: '#F8F9FA', borderWidth: 1, borderColor: '#E9ECEF', borderRadius: 12, padding: 15, marginBottom: 15, fontSize: 16, color: '#2C3E50' },
  
  primaryButton: { padding: 15, borderRadius: 12, alignItems: 'center' },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  
  dangerButtonSm: { backgroundColor: '#e74c3c', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  dangerButtonTextSm: { color: '#fff', fontWeight: 'bold', fontSize: 12 },
  
  userRow: { display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 10, paddingBottom: 15, borderBottomWidth: 1, borderBottomColor: '#F0F2F5' },
  userName: { fontWeight: '800', color: '#2C3E50', fontSize: 16, marginBottom: 2 },
  
  actionBtnApprove: { backgroundColor: '#27ae60', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  actionBtnReject: { backgroundColor: '#e67e22', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  actionBtnDelete: { backgroundColor: '#e74c3c', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  actionBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 12 }
});
