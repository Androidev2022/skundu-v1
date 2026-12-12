import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

/* -------------------------------------------------------------------------- */
/*  API Config                                                                */
/* -------------------------------------------------------------------------- */

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';
const API_URL = `${BASE_URL}/api/projects`;

const FALLBACK_SITES = [
  {
    id: 'skyline-a',
    name: 'Skyline Heights – Tower A',
    location: 'Mumbai, Maharashtra',
    status: 'In Progress',
    statusColor: colors.blue,
    statusBg: colors.blueLight,
    percent: 68,
    accent: colors.blue,
    image: 'https://picsum.photos/seed/skyline/160/160',
    dprSubmitted: true,
    dprText: 'Submitted 08:30 AM',
  },
  {
    id: 'westgate-c',
    name: 'Westgate Towers – Tower C',
    location: 'Navi Mumbai, Maharashtra',
    status: 'Installation',
    statusColor: colors.orange,
    statusBg: colors.amberBg,
    percent: 92,
    accent: colors.orange,
    image: 'https://picsum.photos/seed/westgate/160/160',
    dprSubmitted: false,
    dprText: 'Pending Submission',
  },
  {
    id: 'greenfield-b2',
    name: 'Greenfield Business Park – B2',
    location: 'Thane, Maharashtra',
    status: 'Planning',
    statusColor: colors.green,
    statusBg: colors.greenBg,
    percent: 25,
    accent: colors.green,
    image: 'https://picsum.photos/seed/greenfield/160/160',
    dprSubmitted: true,
    dprText: 'Submitted 07:45 AM',
  },
];

export default function MySitesScreen({ navigation }) {
  // Reload when coming back to this screen (e.g. after creating or editing something)
  useRefreshOnFocus(() => onRefresh());

  const [sitesList, setSitesList] = useState(FALLBACK_SITES);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState('All');
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchProjects = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

      const headers = {
        Accept: 'application/json',
      };
      if (token) {
        headers['Authorization'] = `${tokenType} ${token}`;
      }

      const response = await fetch(`${API_URL}?per_page=50&page=1`, {
        method: 'GET',
        headers,
      });

      const json = await response.json();

      if (json?.success && json?.data?.items) {
        const mapped = json.data.items.map((item) => {
          const rawStatus = (item.status || 'active').toLowerCase();
          let statusColor = colors.blue;
          let statusBg = colors.blueLight;

          if (rawStatus === 'active' || rawStatus === 'in progress') {
            statusColor = colors.blue;
            statusBg = colors.blueLight;
          } else if (rawStatus === 'completed') {
            statusColor = colors.green;
            statusBg = colors.greenBg;
          } else if (rawStatus === 'planning' || rawStatus === 'pending') {
            statusColor = colors.orange;
            statusBg = colors.amberBg;
          }

          const statusDisplay = rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);

          return {
            id: String(item.id),
            rawItem: item,
            code: item.code || '',
            name: item.name || 'Unnamed Project',
            location: item.notes || item.location || 'Mumbai, Maharashtra',
            status: statusDisplay,
            rawStatus,
            statusColor,
            statusBg,
            percent: item.progress_percent ?? 50,
            accent: statusColor,
            image: item.image_url || `https://picsum.photos/seed/site${item.id}/160/160`,
            dprSubmitted: true,
            dprText: 'Submitted 08:30 AM',
          };
        });

        setSitesList(mapped.length > 0 ? mapped : FALLBACK_SITES);
      } else {
        setSitesList(FALLBACK_SITES);
      }
    } catch (error) {
      console.warn('Failed to fetch projects API:', error);
      setSitesList(FALLBACK_SITES);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const onRefresh = useCallback(() => {
    fetchProjects(true);
  }, [fetchProjects]);

  const counts = useMemo(() => {
    const active = sitesList.filter(
      (s) => (s.rawStatus || s.status.toLowerCase()) === 'active' || (s.rawStatus || s.status.toLowerCase()) === 'in progress'
    ).length;
    const completed = sitesList.filter(
      (s) => (s.rawStatus || s.status.toLowerCase()) === 'completed'
    ).length;
    return {
      all: sitesList.length,
      active,
      completed,
    };
  }, [sitesList]);

  const filterTabs = [
    { key: 'All', label: `All (${counts.all})` },
    { key: 'Active', label: `Active (${counts.active})` },
    { key: 'Completed', label: `Completed (${counts.completed})` },
  ];

  const filteredSites = useMemo(() => {
    return sitesList.filter((site) => {
      const statusLower = (site.rawStatus || site.status).toLowerCase();
      let matchesFilter = true;

      if (activeFilter === 'Active') {
        matchesFilter = statusLower === 'active' || statusLower === 'in progress' || statusLower === 'installation';
      } else if (activeFilter === 'Completed') {
        matchesFilter = statusLower === 'completed';
      }

      const matchesSearch =
        !searchQuery.trim() ||
        site.name.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        site.location.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
        (site.code && site.code.toLowerCase().includes(searchQuery.trim().toLowerCase()));

      return matchesFilter && matchesSearch;
    });
  }, [sitesList, activeFilter, searchQuery]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ marginLeft: 14 }}>
          <Text style={styles.headerTitle}>My Projects</Text>
          <Text style={styles.headerSubtitle}>{counts.active} Active Sites</Text>
        </View>
        <View style={styles.headerIcons}>
          <TouchableOpacity
            style={{ marginRight: 16 }}
            onPress={() => setSearchVisible((prev) => !prev)}
          >
            <Ionicons name="search" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => fetchProjects(true)}>
            <Ionicons name="refresh-outline" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Optional Search Bar */}
      {searchVisible && (
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={18} color={colors.textMuted} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search projects by name, code, or location..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoFocus
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Filter pills */}
      <View style={styles.filterRow}>
        {filterTabs.map((tab) => {
          const active = tab.key === activeFilter;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.filterPill, active && styles.filterPillActive]}
              onPress={() => setActiveFilter(tab.key)}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Loading state */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.navy} />
          <Text style={styles.loadingText}>Fetching projects...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.navy}
              colors={[colors.navy]}
            />
          }
        >
          {filteredSites.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="business-outline" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>No Projects Found</Text>
              <Text style={styles.emptySub}>No projects match the selected filter or search.</Text>
            </View>
          ) : (
            filteredSites.map((site) => (
              <TouchableOpacity
                key={site.id}
                activeOpacity={0.7}
                style={[styles.siteCard, shadow]}
                onPress={() => navigation.navigate('TowerListAndDetails', { site })}
              >
                <View style={[styles.siteAccent, { backgroundColor: site.accent }]} />
                <View style={styles.siteContent}>
                  <View style={styles.siteTopRow}>
                    <Image source={{ uri: site.image }} style={styles.siteImage} />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={styles.siteName} numberOfLines={1}>
                        {site.name}
                      </Text>
                      <View style={styles.siteMetaRow}>
                        <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                        <Text style={styles.siteMetaText} numberOfLines={1}>
                          {site.location}
                        </Text>
                      </View>

                      <View style={styles.statusProgressRow}>
                        <View style={[styles.statusPill, { backgroundColor: site.statusBg }]}>
                          <Text style={[styles.statusPillText, { color: site.statusColor }]}>
                            {site.status}
                          </Text>
                        </View>
                        <Text style={[styles.progressPercent, { color: site.statusColor }]}>
                          {site.percent}%
                        </Text>
                      </View>
                      <View style={styles.progressBarBg}>
                        <View
                          style={[
                            styles.progressBarFill,
                            { width: `${site.percent}%`, backgroundColor: site.accent },
                          ]}
                        />
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                  </View>

                  <View style={styles.dprRow}>
                    <Ionicons name="document-text-outline" size={14} color={colors.textSecondary} />
                    <Text style={styles.dprLabel}>Today's DPR</Text>
                    <Ionicons
                      name={site.dprSubmitted ? 'checkmark-circle' : 'time'}
                      size={13}
                      color={site.dprSubmitted ? colors.green : colors.amber}
                      style={{ marginLeft: 8 }}
                    />
                    <Text
                      style={[
                        styles.dprStatus,
                        { color: site.dprSubmitted ? colors.green : colors.amber },
                      ]}
                    >
                      {site.dprText}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      )}

      <BottomTabBar active="Projects" onNavigate={(route) => navigation.navigate(route)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
  headerSubtitle: { fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  headerIcons: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },

  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: colors.textPrimary,
    paddingVertical: 4,
  },

  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: colors.white,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.bg,
    marginRight: 8,
  },
  filterPillActive: { backgroundColor: colors.navy },
  filterText: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
  filterTextActive: { color: colors.white },

  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: colors.textSecondary,
  },

  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },

  siteCard: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 14,
    overflow: 'hidden',
  },
  siteAccent: { width: 4 },
  siteContent: { flex: 1, padding: 14 },
  siteTopRow: { flexDirection: 'row', alignItems: 'flex-start' },
  siteImage: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.border },
  siteName: { fontSize: 14.5, fontWeight: '700', color: colors.textPrimary },
  siteMetaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  siteMetaText: { fontSize: 12, color: colors.textSecondary, marginLeft: 4, flex: 1 },

  statusProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  statusPill: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  statusPillText: { fontSize: 10.5, fontWeight: '700' },
  progressPercent: { fontSize: 13, fontWeight: '800' },

  progressBarBg: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    overflow: 'hidden',
    marginTop: 6,
  },
  progressBarFill: { height: 6, borderRadius: 3 },

  dprRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  dprLabel: { fontSize: 12, color: colors.textSecondary, marginLeft: 6, fontWeight: '600' },
  dprStatus: { fontSize: 11.5, fontWeight: '700', marginLeft: 4 },
});