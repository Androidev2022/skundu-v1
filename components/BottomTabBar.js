import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '../theme';

import { BASE_URL } from '../config';

// =====================================================
// ROLE → HOME ROUTE RESOLVER
// Reads the persisted auth_user from SecureStore and
// returns the correct home screen name for the role.
// =====================================================

async function resolveHomeRoute() {
  try {
    const raw = await SecureStore.getItemAsync('auth_user');
    if (!raw) return 'Dashboard';
    const user = JSON.parse(raw);
    const role = (user?.roles?.[0] ?? '').toLowerCase().trim();
    if (role === 'pmo' || role === 'pmo_head' || role === 'pmo-head') return 'DashboardPMO';
    if (role === 'pc' || role === 'project_coordinator') return 'DashboardPC';
    return 'Dashboard'; // site_incharge, site_engineer, si, etc.
  } catch {
    return 'Dashboard';
  }
}

// =====================================================
// NOTIFICATION UNREAD COUNT FETCHER
// Fetches GET /api/notifications/unread-count
// =====================================================

export async function fetchUnreadCountApi() {
  try {
    const token = await SecureStore.getItemAsync('auth_token');
    if (!token) return 0;
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

    const res = await fetch(`${BASE_URL}/api/notifications/unread-count`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `${tokenType} ${token}`,
      },
    });

    const json = await res.json();
    if (res.ok && json.success) {
      const count = json.data?.count ?? 0;
      return typeof count === 'number' ? count : parseInt(count, 10) || 0;
    }
    return 0;
  } catch {
    return 0;
  }
}

// =====================================================
// COMPONENT
// =====================================================

/**
 * Four evenly spaced tabs, dynamic unread notification badge.
 *
 * Props:
 *   active             – key of the currently active tab ('Home', 'Projects', etc.)
 *   onNavigate         – (route: string) => void
 *   homeRoute          – optional explicit override for home screen.
 *   notificationCount  – optional explicit notification badge count override.
 */
export default function BottomTabBar({
  active = 'Home',
  onNavigate,
  homeRoute,
  notificationCount,
}) {
  const [resolvedHome, setResolvedHome] = useState(homeRoute ?? 'Dashboard');
  const [unreadCount, setUnreadCount] = useState(notificationCount ?? 0);

  // Keep the bar above the system navigation bar (3-button / gesture) on
  // edge-to-edge Android and the home indicator on iOS.
  const insets = useSafeAreaInsets();
  const paddingBottom = Math.max(insets.bottom, BASE_BOTTOM_PADDING);

  useEffect(() => {
    if (homeRoute) {
      setResolvedHome(homeRoute);
    } else {
      resolveHomeRoute().then(setResolvedHome);
    }
  }, [homeRoute]);

  useEffect(() => {
    if (typeof notificationCount === 'number') {
      setUnreadCount(notificationCount);
    } else {
      let cancelled = false;
      fetchUnreadCountApi().then((count) => {
        if (!cancelled) setUnreadCount(count);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [notificationCount]);

  const tabs = [
    {
      key: 'Home',
      label: 'Home',
      icon: 'home-outline',
      activeIcon: 'home',
      route: resolvedHome,
    },
    {
      key: 'Projects',
      label: 'Projects',
      icon: 'business-outline',
      activeIcon: 'business',
      route: 'MySites',
    },
    {
      key: 'Notifications',
      label: 'Notifications',
      icon: 'notifications-outline',
      activeIcon: 'notifications',
      route: 'Notifications',
      badge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : unreadCount) : null,
    },
    {
      key: 'Profile',
      label: 'Profile',
      icon: 'person-outline',
      activeIcon: 'person',
      route: 'Profile',
    },
  ];

  return (
    <View style={[styles.bar, { paddingBottom }]}>
      {tabs.map((tab) => {
        const isActive = active === tab.key;
        const color = isActive ? colors.blue : colors.textMuted;

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.item}
            activeOpacity={0.7}
            onPress={() => onNavigate?.(tab.route)}
          >
            <View>
              <Ionicons
                name={isActive ? tab.activeIcon : tab.icon}
                size={22}
                color={color}
              />

              {Boolean(tab.badge) && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{tab.badge}</Text>
                </View>
              )}
            </View>

            <Text style={[styles.label, { color }]} numberOfLines={1}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// =====================================================
// STYLES
// =====================================================

const BASE_BOTTOM_PADDING = Platform.OS === 'android' ? 10 : 4;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
  },

  item: {
    flex: 1,
    alignItems: 'center',
    paddingBottom: 4,
  },

  label: {
    fontSize: 10.5,
    marginTop: 5,
    fontWeight: '600',
  },

  badge: {
    position: 'absolute',
    top: -5,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    backgroundColor: colors.red ?? '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },

  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },
});
