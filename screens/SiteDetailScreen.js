import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

/* -------------------------------------------------------------------------- */
/*  API Config                                                                */
/* -------------------------------------------------------------------------- */

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

const TABS = ['Overview', 'DPRs', 'Workforce', 'Materials', 'Issues', 'Documents'];

const todaysWork = [
  {
    icon: 'file-document-outline',
    title: 'Daily Progress Report',
    subtitle: 'Report your site progress',
    status: 'Pending',
    statusColor: colors.orange,
    statusBg: colors.amberBg,
    screen: 'DailyProgressReportSubmit',
  },
  {
    icon: 'account-group-outline',
    title: 'Attendance',
    subtitle: 'Mark and review attendance',
    status: 'Completed',
    statusColor: colors.green,
    statusBg: colors.greenBg,
    screen: 'MarkAttendanceScreen',
  },
  {
    icon: 'account-hard-hat-outline',
    title: 'Workforce',
    subtitle: 'Update workforce numbers',
    status: 'Updated',
    statusColor: colors.blue,
    statusBg: colors.blueLight,
    screen: 'DLRList',
  },
  {
    icon: 'package-variant-closed',
    title: 'Material Shortage',
    subtitle: 'Report material shortages',
    status: '1 Open',
    statusColor: colors.orange,
    statusBg: colors.amberBg,
    screen: 'MaterialShortageListingScreen',
  },
  {
    icon: 'shield-check-outline',
    title: 'Safety Checklist',
    subtitle: 'Complete safety checklist',
    status: 'Completed',
    statusColor: colors.green,
    statusBg: colors.greenBg,
    screen: 'DailySaftyChecklist',
  },
  {
    icon: 'clipboard-check-outline',
    title: 'Tasks',
    subtitle: 'View and update tasks',
    status: '2 Pending',
    statusColor: colors.orange,
    statusBg: colors.amberBg,
    screen: 'TaskDetailsScreen',
  },
];

// route.params.site is passed in from MySitesScreen when a row is tapped.
export default function SiteDetailScreen({ route, navigation }) {
  // Reload when coming back to this screen (e.g. after creating or editing something)
  useRefreshOnFocus(() => onRefresh());

  const initialSite = route?.params?.site ?? {
    id: '12',
    name: 'Skyline Heights – Tower A',
    status: 'In Progress',
    percent: 68,
  };

  const projectId = initialSite.id || initialSite.rawItem?.id || route?.params?.id || '12';

  const [projectDetails, setProjectDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('Overview');

  const fetchProjectDetails = useCallback(
    async (isRefresh = false) => {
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

        const response = await fetch(`${BASE_URL}/api/projects/${projectId}`, {
          method: 'GET',
          headers,
        });

        const json = await response.json();

        if (json?.success && json?.data) {
          setProjectDetails(json.data);
        } else if (json?.data) {
          setProjectDetails(json.data);
        }
      } catch (error) {
        console.warn('Failed to fetch project details API:', error);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    fetchProjectDetails();
  }, [fetchProjectDetails]);

  const onRefresh = useCallback(() => {
    fetchProjectDetails(true);
  }, [fetchProjectDetails]);

  // Derived display fields
  const displayTitle = projectDetails?.name || initialSite.name;
  const rawStatus = (projectDetails?.status || initialSite.status || 'active').toLowerCase();
  const displayStatus = rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);
  const displayPercent = projectDetails?.progress_percent ?? initialSite.percent ?? 68;
  const projectCode = projectDetails?.code || initialSite.code || '';
  const towersCount = projectDetails?.towers_count ?? projectDetails?.towers?.length ?? 1;
  const currentStage = projectDetails?.current_stage?.label || 'In Progress';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ marginLeft: 14, flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {displayTitle}
          </Text>
          <Text style={styles.headerSubtitle}>
            {displayStatus} · {displayPercent}% Complete {projectCode ? `(${projectCode})` : ''}
          </Text>
        </View>
        <TouchableOpacity style={{ marginRight: 16 }} onPress={() => fetchProjectDetails(true)}>
          <Ionicons name="refresh-outline" size={22} color={colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity>
          <Feather name="more-vertical" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabsRow}
      >
        {TABS.map((tab) => {
          const active = tab === activeTab;
          return (
            <TouchableOpacity key={tab} style={styles.tabItem} onPress={() => setActiveTab(tab)}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab}</Text>
              {active && <View style={styles.tabUnderline} />}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.blue} />
          <Text style={styles.loadingText}>Loading project details...</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 24, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.blue}
              colors={[colors.blue]}
            />
          }
        >
          {/* Project Summary Overview Box */}
          <View style={[styles.overviewCard, shadow]}>
            <View style={styles.overviewRow}>
              <View style={styles.overviewItem}>
                <Text style={styles.overviewLabel}>Project Code</Text>
                <Text style={styles.overviewVal}>{projectCode || `PRJ-${projectId}`}</Text>
              </View>
              <View style={styles.overviewItem}>
                <Text style={styles.overviewLabel}>Towers</Text>
                <Text style={styles.overviewVal}>{towersCount} Tower(s)</Text>
              </View>
              <View style={styles.overviewItem}>
                <Text style={styles.overviewLabel}>Stage</Text>
                <Text style={styles.overviewVal} numberOfLines={1}>
                  {currentStage}
                </Text>
              </View>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Today's Work</Text>

          <View style={[styles.card, shadow]}>
            {todaysWork.map((item, i) => (
              <TouchableOpacity
                key={item.title}
                style={[styles.workRow, i !== todaysWork.length - 1 && styles.workRowDivider]}
                onPress={() => {
                  if (item.screen) {
                    navigation.navigate(item.screen, { site: initialSite, projectDetails });
                  }
                }}
              >
                <View style={styles.workIconWrap}>
                  <MaterialCommunityIcons name={item.icon} size={20} color={colors.blue} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.workTitle}>{item.title}</Text>
                  <Text style={styles.workSubtitle}>{item.subtitle}</Text>
                </View>
                <View style={[styles.statusPill, { backgroundColor: item.statusBg }]}>
                  <Text style={[styles.statusPillText, { color: item.statusColor }]}>
                    {item.status}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={colors.textMuted}
                  style={{ marginLeft: 8 }}
                />
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={styles.addUpdateButton}
            onPress={() => navigation.navigate('DailyProgressReportSubmit', { site: initialSite })}
          >
            <Ionicons name="add" size={18} color={colors.white} />
            <Text style={styles.addUpdateText}>Add Update</Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      <BottomTabBar active="MySites" onNavigate={(route) => navigation.navigate(route)} />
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
  headerTitle: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
  headerSubtitle: { fontSize: 12, color: colors.blue, marginTop: 2, fontWeight: '600' },

  tabsScroll: { backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabsRow: { paddingHorizontal: 20 },
  tabItem: { marginRight: 22, paddingVertical: 12, alignItems: 'center' },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  tabTextActive: { color: colors.blue },
  tabUnderline: { height: 2, backgroundColor: colors.blue, borderRadius: 1, marginTop: 6, width: '100%' },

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

  overviewCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 14,
    padding: 14,
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overviewItem: {
    flex: 1,
    alignItems: 'center',
  },
  overviewLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
    marginBottom: 4,
  },
  overviewVal: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginHorizontal: 20,
    marginTop: 18,
    marginBottom: 8,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    paddingHorizontal: 14,
  },
  workRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  workRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  workIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  workTitle: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  workSubtitle: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2 },
  statusPill: { borderRadius: 20, paddingHorizontal: 8, paddingVertical: 3 },
  statusPillText: { fontSize: 10.5, fontWeight: '700' },

  addUpdateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
    borderRadius: 14,
    marginHorizontal: 20,
    marginTop: 18,
    paddingVertical: 14,
  },
  addUpdateText: { color: colors.white, fontSize: 14.5, fontWeight: '700', marginLeft: 6 },
});