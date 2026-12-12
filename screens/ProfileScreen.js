import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

// =====================================================
// CONFIG
// =====================================================
import { apiFetch, logout } from '../utils/api';

// Navy app bar + status bar, same as Dashboard, My Tasks, DPR and WIR.
const HEADER_BG = colors?.navy ?? '#16296B';


// =====================================================
// Builds accountInfo rows from the API user object.
// =====================================================
function buildAccountInfo(user) {
  const role = user?.roles?.[0]
    ? user.roles[0].replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : '—';

  return [
    {
      icon: 'person-outline',
      lib: 'ion',
      bg: colors.blueLight,
      color: colors.blue,
      label: 'Full Name',
      value: user?.name ?? '—',
    },
    {
      icon: 'mail-outline',
      lib: 'ion',
      bg: colors.blueLight,
      color: colors.blue,
      label: 'Email Address',
      value: user?.email ?? '—',
    },
    {
      icon: 'call-outline',
      lib: 'ion',
      bg: colors.greenBg,
      color: colors.green,
      label: 'Mobile Number',
      value: user?.phone ?? 'Not provided',
    },
    {
      icon: 'briefcase-outline',
      lib: 'ion',
      bg: colors.purpleBg,
      color: colors.purple,
      label: 'Designation',
      value: user?.designation ?? role,
    },
    {
      icon: 'card-outline',
      lib: 'ion',
      bg: colors.amberBg,
      color: colors.amber,
      label: 'Employee Code',
      value: user?.employee_code ?? '—',
    },
    // {
    //   icon: 'shield-checkmark-outline',
    //   lib: 'ion',
    //   bg: colors.purpleBg,
    //   color: colors.purple,
    //   label: 'Role',
    //   value: role,
    // },
  ];
}


const appPreferences = [
  {
    icon: 'notifications-outline',
    lib: 'ion',
    bg: colors.amberBg,
    color: colors.amber,
    label: 'Notifications',
    value: 'Manage notification preferences',
  },
  {
    icon: 'globe-outline',
    lib: 'ion',
    bg: colors.blueLight,
    color: colors.blue,
    label: 'Language',
    value: 'English',
  },
  // {
  //   icon: 'cloud-download-outline',
  //   lib: 'ion',
  //   bg: colors.greenBg,
  //   color: colors.green,
  //   label: 'Offline Data',
  //   value: 'Manage downloaded data',
  // },
];

function RowIcon({ item }) {
  const Icon = item.lib === 'mci' ? MaterialCommunityIcons : Ionicons;
  return (
    <View style={[styles.rowIconWrap, { backgroundColor: item.bg }]}>
      <Icon name={item.icon} size={18} color={item.color} />
    </View>
  );
}

function ListRow({ item, onPress }) {
  return (
    <TouchableOpacity style={styles.listRow} onPress={onPress}>
      <RowIcon item={item} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.rowLabel}>{item.label}</Text>
        <Text style={styles.rowValue} numberOfLines={1}>
          {item.value}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  );
}

export default function ProfileScreen({ navigation }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // --------------------------------------------------
  // FETCH PROFILE
  // --------------------------------------------------
  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const json = await apiFetch('/api/auth/me');
      setUser(json.data);
    } catch (err) {
      setError(err.message ?? 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------
  const handleLogout = useCallback(() => {
    Alert.alert('Log Out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        // Calls /api/auth/logout, clears the session and returns to Login
        onPress: logout,
      },
    ]);
  }, []);

  // --------------------------------------------------
  // DERIVED
  // --------------------------------------------------
  const accountInfo = buildAccountInfo(user);

  // Avatar seed from user id for a consistent placeholder
  const avatarSeed = user?.id ?? 'user';
  const avatarUri = `https://picsum.photos/seed/${avatarSeed}/160/160`;

  const displayName = user?.name ?? '—';
  const displayRole = user?.designation ?? (
    user?.roles?.[0]
      ? user.roles[0].replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
      : '—'
  );
  const isActive = user?.is_active ?? false;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Light icons on navy. backgroundColor paints the Android status
          bar; on iOS the navy SafeAreaView fills the notch area. */}
      <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

      {/* Header */}
      <View style={styles.header}>
        <View style={{ width: 24 }} />
        <Text style={styles.headerTitle}>Profile</Text>
        <TouchableOpacity
          onPress={() => loadProfile()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="refresh-outline" size={22} color={colors.white} />
        </TouchableOpacity>
      </View>

      {/* Everything below the header keeps the light page background */}
      <View style={styles.body}>
        {/* LOADING */}
        {loading && (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.blue} />
            <Text style={styles.loadingText}>Loading profile…</Text>
          </View>
        )}

        {/* ERROR */}
        {!loading && error && (
          <View style={styles.centered}>
            <Ionicons name="cloud-offline-outline" size={40} color={colors.textMuted} />
            <Text style={styles.errorTitle}>Could not load profile</Text>
            <Text style={styles.errorSubtitle}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => loadProfile()}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* CONTENT */}
        {!loading && !error && (
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            {/* Profile card */}
            <View style={[styles.profileCard, shadow]}>
              <Image source={{ uri: avatarUri }} style={styles.avatar} />
              <View style={{ flex: 1, marginLeft: 14 }}>
                <Text style={styles.profileName}>{displayName}</Text>
                <Text style={styles.profileRole}>{displayRole}</Text>
                {user?.employee_code ? (
                  <View style={styles.orgRow}>
                    <MaterialCommunityIcons name="badge-account-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.orgText}>{user.employee_code}</Text>
                  </View>
                ) : null}
                <View style={[styles.activeBadge, !isActive && styles.inactiveBadge]}>
                  <Text style={[styles.activeBadgeText, !isActive && styles.inactiveBadgeText]}>
                    {isActive ? 'Active' : 'Inactive'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Account Information */}
            <Text style={styles.sectionTitle}>Account Information</Text>
            <View style={[styles.card, shadow]}>
              {accountInfo.map((item, i) => (
                <View key={item.label}>
                  <ListRow item={item} />
                  {i !== accountInfo.length - 1 && <View style={styles.divider} />}
                </View>
              ))}
            </View>

            {/* App Preferences */}
            <Text style={styles.sectionTitle}>App Preferences</Text>
            <View style={[styles.card, shadow]}>
              {appPreferences.map((item, i) => (
                <View key={item.label}>
                  <ListRow
                    item={item}
                    onPress={() => {
                      if (item.label === 'Notifications') {
                        navigation.navigate('Notifications');
                      }
                    }}
                  />
                  {i !== appPreferences.length - 1 && <View style={styles.divider} />}
                </View>
              ))}
            </View>

            {/* Log Out */}
            <TouchableOpacity style={[styles.logoutCard, shadow]} onPress={handleLogout}>
              <View style={[styles.rowIconWrap, { backgroundColor: colors.redBg }]}>
                <Feather name="log-out" size={18} color={colors.red} />
              </View>
              <Text style={styles.logoutText}>Log Out</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.red} style={{ marginLeft: 'auto' }} />
            </TouchableOpacity>
          </ScrollView>
        )}
      </View>

      <BottomTabBar active="Profile" onNavigate={(route) => navigation.navigate(route)} />
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  // Navy, so the status-bar strip above the header matches it.
  safe: { flex: 1, backgroundColor: HEADER_BG },

  // Light page background for everything under the header.
  body: { flex: 1, backgroundColor: colors.bg },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: HEADER_BG,
  },
  headerTitle: { fontSize: 19, fontWeight: '800', color: colors.white },

  // ===================================================
  // LOADING / ERROR
  // ===================================================
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingBottom: 80,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: colors.textSecondary,
  },
  errorTitle: {
    marginTop: 12,
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  errorSubtitle: {
    marginTop: 6,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.blue ?? '#1450C8',
  },
  retryText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  // ===================================================
  // PROFILE CARD
  // ===================================================
  profileCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 16, // space below the navy header
    padding: 16,
  },
  avatar: { width: 66, height: 66, borderRadius: 33, backgroundColor: colors.border },
  profileName: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  profileRole: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  orgRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  orgText: { fontSize: 12, color: colors.textSecondary, marginLeft: 5 },
  activeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.greenBg,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginTop: 8,
  },
  activeBadgeText: { fontSize: 11, fontWeight: '700', color: colors.green },
  inactiveBadge: { backgroundColor: colors.redBg ?? '#FDECEC' },
  inactiveBadgeText: { color: colors.red ?? '#EF4444' },

  // ===================================================
  // LIST
  // ===================================================
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.textPrimary,
    marginHorizontal: 20,
    marginTop: 22,
    marginBottom: 8,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    paddingHorizontal: 14,
  },

  listRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13 },
  rowIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowLabel: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  rowValue: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border },

  // ===================================================
  // LOGOUT
  // ===================================================
  logoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 20,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  logoutText: { fontSize: 14.5, fontWeight: '700', color: colors.red, marginLeft: 12 },
});