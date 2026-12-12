import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  Pressable,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';

import { useProjects } from '../hooks/useProjects';
import * as SecureStore from 'expo-secure-store';

import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Ionicons,
  MaterialCommunityIcons,
  Feather,
} from '@expo/vector-icons';

import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';

import { apiFetch } from '../utils/api';
import { fetchTowerOverview } from '../utils/towerOverview';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

// Navy app bar, same as the My Tasks screen.
// Move this into ../theme if more screens need it.
const HEADER_BG = colors.navy ?? '#16296B';

// =====================================================
// QUICK ACTIONS
// Safety Checklist, DPR, DLR, Material Shortage
// =====================================================

const quickActions = [
  {
    icon: 'shield-check-outline',
    label: 'Safety\nChecklist',
    bg: colors.purpleBg,
    color: colors.purple,
    // List of submissions; it has a "New checklist" button for Site Incharge.
    route: 'SafetyChecklistListPage',
  },
  {
    icon: 'file-document-outline',
    label: 'DPR',
    bg: colors.blueLight,
    color: colors.blue,
    route: 'DailyProgresReportMain',
  },
  {
    icon: 'clipboard-text-outline',
    label: 'DLR',
    bg: colors.purpleBg,
    color: colors.purple,
    route: 'DLR',
  },
  {
    icon: 'package-variant-closed',
    label: 'Material\nShortage',
    bg: colors.amberBg,
    color: colors.amber,
    route: 'MaterialShortageListingScreen',
  },
];

// =====================================================
// STATUS STYLE MAP  (derived from API `status` or `health`)
// =====================================================

const STATUS_MAP = {
  active: { label: 'In Progress', color: colors.blue, bg: colors.blueLight, accent: colors.blue },
  on_track: { label: 'On Track', color: colors.green, bg: colors.greenBg, accent: colors.green },
  at_risk: { label: 'At Risk', color: colors.amber, bg: colors.amberBg, accent: colors.amber },
  delayed: { label: 'Delayed', color: colors.red, bg: colors.redBg, accent: colors.red },
};

const DEFAULT_STATUS = { label: 'Active', color: colors.blue, bg: colors.blueLight, accent: colors.blue };

/** Map an API project or site object to the shape this screen expects */
function mapProject(p) {
  const statusKey = (p.health || p.status || 'active').toLowerCase();
  const st = STATUS_MAP[statusKey] ?? STATUS_MAP[p.status] ?? DEFAULT_STATUS;
  const location = p.region?.name
    ? `${p.region.name} Region`
    : p.company?.name || (p.region_id ? `Region ${p.region_id}` : 'Unknown Location');

  const formattedLastDpr = p.last_dpr_date
    ? new Date(p.last_dpr_date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : (p.last_dpr ? p.last_dpr : '—');

  return {
    id: String(p.id),
    rawId: p.id,
    code: p.code ?? '',
    name: p.name ?? 'Unnamed Project',
    location,
    status: st.label,
    statusKey: p.status,
    health: p.health,
    statusColor: st.color,
    statusBg: st.bg,
    accent: st.accent,
    percent: p.progress_percent ?? p.tower_progress_percent ?? p.lifecycle_progress_percent ?? 0,
    lastDpr: formattedLastDpr,
    lastDprBg: colors.blueLight,
    lastDprColor: colors.blue,
    towersCount: p.towers_count ?? 0,
    daysLeft: p.days_left,
    expectedEndDate: p.expected_end_date,
    company: p.company?.name,
    pmo: p.pmo?.name,
    raw: p,
  };
}


function StatIcon({ name, bg, color, size = 22 }) {
  return (
    <View
      style={[
        styles.statIconWrap,
        {
          backgroundColor: bg,
        },
      ]}
    >
      <MaterialCommunityIcons
        name={name}
        size={size}
        color={color}
      />
    </View>
  );
}

// =====================================================
// HELPERS  –  greeting & date
// =====================================================

/** Returns "Good morning", "Good afternoon", or "Good evening" */
function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Returns a formatted string like "Tuesday, 22 Sep 2026" */
function getTodayLabel() {
  return new Date().toLocaleDateString('en-GB', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function DashboardScreen({ navigation, route }) {
  // Reload when coming back to this screen (e.g. after creating or editing something)
  useRefreshOnFocus(() => onRefresh());

  // =====================================================
  // LOGGED-IN USER & PARAMS
  // =====================================================

  const incomingProject = route?.params?.project;

  const [userName, setUserName] = useState(
    route?.params?.user?.name ?? ''
  );
  const [userRole, setUserRole] = useState(
    route?.params?.user?.roles?.[0]
      ? route.params.user.roles[0]
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase())
      : ''
  );
  const [userDesignation, setUserDesignation] = useState(
    route?.params?.user?.designation ?? ''
  );

  const [selectedProject, setSelectedProject] = useState(
    incomingProject
      ? { id: String(incomingProject.id), name: incomingProject.name, location: incomingProject.location }
      : null
  );

  // Show the saved (default) project right away instead of "Select project"
  // while the dashboard loads
  useEffect(() => {
    if (incomingProject) return;
    SecureStore.getItemAsync('selected_project').then((raw) => {
      if (!raw) return;
      try {
        const saved = JSON.parse(raw);
        if (saved?.id) setSelectedProject((prev) => prev ?? saved);
      } catch (_) {}
    });
  }, [incomingProject]);

  // Live Site Incharge Dashboard API state
  const [dashboardData, setDashboardData] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [dashboardError, setDashboardError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [dashboardSites, setDashboardSites] = useState([]);

  const [projectModalVisible, setProjectModalVisible] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);

  // Fallback projects hook
  const { projects: rawProjects, loading: projectsLoading, error: projectsError } = useProjects();

  // Load from SecureStore whenever params are missing
  useEffect(() => {
    SecureStore.getItemAsync('auth_user').then((raw) => {
      if (!raw) return;
      try {
        const user = JSON.parse(raw);
        if (user?.name) setUserName((prev) => prev || user.name);
        if (user?.designation) setUserDesignation((prev) => prev || user.designation);
        if (user?.roles?.[0]) {
          setUserRole((prev) =>
            prev ||
            user.roles[0]
              .replace(/_/g, ' ')
              .replace(/\b\w/g, (c) => c.toUpperCase())
          );
        }
      } catch (_) { }
    });
  }, []);

  // =====================================================
  // FETCH SITE INCHARGE DASHBOARD
  // GET /api/dashboards/site-incharge?project_id=...
  // =====================================================

  const fetchDashboard = useCallback(
    async (targetProjId = null, isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoadingDashboard(true);
      }
      setDashboardError(null);

      try {
        let effectiveProjectId = targetProjId;
        if (!effectiveProjectId) {
          if (selectedProject?.id) {
            effectiveProjectId = selectedProject.id;
          } else if (incomingProject?.id) {
            effectiveProjectId = incomingProject.id;
          } else {
            try {
              const saved = await SecureStore.getItemAsync('selected_project');
              if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed?.id) effectiveProjectId = parsed.id;
              }
            } catch (_) {}
          }
        }

        // apiFetch adds the token and redirects to Login on 401
        const json = await apiFetch('/api/dashboards/site-incharge', {
          params: { project_id: effectiveProjectId },
        });

        const data = json.data;
        setDashboardData(data);

        if (data?.unread_notifications !== undefined) {
          setUnreadNotifications(data.unread_notifications);
        }

        if (data?.user) {
          if (data.user.name) setUserName(data.user.name);
          if (data.user.designation) setUserDesignation(data.user.designation);
          if (data.user.roles?.[0]) {
            setUserRole(
              data.user.roles[0]
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())
            );
          }
        }

        // Map sites from dashboard
        const rawSites = Array.isArray(data?.sites) ? data.sites : [];
        if (rawSites.length > 0) {
          const mapped = rawSites.map(mapProject);
          setDashboardSites(mapped);

          if (!effectiveProjectId) {
            const initialProj = data?.project ? mapProject(data.project) : mapped[0];
            setSelectedProject(initialProj);
            SecureStore.setItemAsync('selected_project', JSON.stringify(initialProj)).catch(() => {});
          } else {
            const found = mapped.find((s) => String(s.id) === String(effectiveProjectId));
            if (found) {
              setSelectedProject(found);
            } else {
              // Saved project isn't one of this user's sites: switch to the one shown
              const shown = data?.project ? mapProject(data.project) : mapped[0];
              setSelectedProject(shown);
              SecureStore.setItemAsync('selected_project', JSON.stringify(shown)).catch(() => {});
            }
          }
        } else if (data?.project) {
          const currentProj = mapProject(data.project);
          setSelectedProject(currentProj);
          if (String(currentProj.id) !== String(effectiveProjectId)) {
            SecureStore.setItemAsync('selected_project', JSON.stringify(currentProj)).catch(() => {});
          }
        }
      } catch (err) {
        if (err?.status === 401) return;
        console.warn('[DashboardScreen] fetchDashboard error:', err);
        setDashboardError(err.message ?? 'Failed to load dashboard.');
      } finally {
        setLoadingDashboard(false);
        setRefreshing(false);
      }
    },
    [incomingProject?.id, navigation, selectedProject?.id]
  );

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleSelectProject = (project) => {
    setSelectedProject(project);
    setProjectModalVisible(false);
    SecureStore.setItemAsync('selected_project', JSON.stringify(project)).catch(() => {});
    fetchDashboard(project.id);
  };

  // Today's Overview counts: GET /api/towers/overview?project_id=…
  const [towerOverview, setTowerOverview] = useState(null);

  const loadTowerOverview = useCallback(async (projectId) => {
    if (!projectId) return;
    try {
      setTowerOverview(await fetchTowerOverview(projectId));
    } catch (err) {
      if (err?.status !== 401) console.warn('[DashboardScreen] tower overview error:', err);
    }
  }, []);

  useEffect(() => {
    let active = true;
    // Clear the previous project's numbers while the new ones load.
    setTowerOverview(null);
    if (selectedProject?.id) {
      fetchTowerOverview(selectedProject.id)
        .then((counts) => { if (active) setTowerOverview(counts); })
        .catch((err) => {
          if (err?.status !== 401) console.warn('[DashboardScreen] tower overview error:', err);
        });
    }
    return () => { active = false; };
  }, [selectedProject?.id]);

  const onRefresh = useCallback(() => {
    fetchDashboard(selectedProject?.id, true);
    loadTowerOverview(selectedProject?.id);
  }, [fetchDashboard, loadTowerOverview, selectedProject?.id]);

  const sites = dashboardSites.length > 0 ? dashboardSites : rawProjects.map(mapProject);
  const isSitesLoading = loadingDashboard && sites.length === 0;

  // Today's Overview tiles: tower overview API first, then site-incharge dashboard
  const overviewStats = useMemo(() => {
    const ov = dashboardData?.overview;
    const t = towerOverview;
    return [
      {
        icon: 'clipboard-check-outline',
        value: t?.tasks ?? ov?.tasks?.count ?? 0,
        label: 'Tasks',
        bg: colors.greenBg,
        color: colors.green,
        route: 'MyTasks',
      },
      {
        icon: 'alert-outline',
        value: t?.issues ?? ov?.hindrances?.count ?? 0,
        label: 'Hindrance \nRegister',
        bg: colors.redBg,
        color: colors.red,
        route: 'IssueListScreen',
      },
      {
        icon: 'shield-alert-outline',
        value: t?.safetyScreens ?? ov?.safety_screen_units?.pending ?? ov?.safety_screen_units?.total ?? 0,
        label: 'Safety Screen\nStatus',
        bg: colors.redBg,
        color: colors.red,
        route: 'SaftyScreenStatus',
      },
      {
        icon: 'file-search-outline',
        value: t?.inspections ?? ov?.wirs?.count ?? 0,
        label: 'WIR',
        bg: colors.amberBg,
        color: colors.amber,
        route: 'WorkInspectionReports',
      },
    ];
  }, [dashboardData, towerOverview]);


  return (
    <SafeAreaView
      style={styles.safe}
      edges={['top', 'left', 'right']}
    >
      {/* Light icons, since the bar behind them is navy */}
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setMenuVisible(true)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather
            name="menu"
            size={24}
            color={colors.white}
          />
        </TouchableOpacity>

        {/* Full-colour UDAAN logo on a white chip so it reads on navy. */}
        <View style={styles.headerLogoChip}>
          <Image
            source={require('../assets/logo.png')}
            style={styles.headerLogo}
            resizeMode="contain"
          />
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.bellWrap}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Notifications')}
          >
            <Ionicons
              name="notifications-outline"
              size={22}
              color={colors.white}
            />

            {unreadNotifications > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.blue]}
            tintColor={colors.blue}
          />
        }
        contentContainerStyle={{
          paddingBottom: 24,
        }}
      >
        {/* Greeting */}
        <View style={styles.greetingRow}>
          <View>
            <Text style={styles.greetingTitle}>
              {getGreeting()}, {userName}
            </Text>
            <Text style={styles.greetingSubTitle}>
              {userRole}
            </Text>
            <Text style={styles.greetingDate}>
              {getTodayLabel()}
            </Text>
          </View>
        </View>

        {/* =================================================
            PROJECT SELECTOR
        ================================================= */}

        <TouchableOpacity
          style={[styles.selectorBox, shadow]}
          activeOpacity={0.7}
          onPress={() => setProjectModalVisible(true)}
        >
          <View style={styles.selectorIconWrap}>
            <MaterialCommunityIcons
              name="office-building-outline"
              size={20}
              color={colors.blue}
            />
          </View>

          <View style={styles.selectorTextWrap}>
            <Text style={styles.selectorLabel}>
              Selected Project
            </Text>

            <Text
              style={styles.selectorValue}
              numberOfLines={1}
            >
              {selectedProject?.name ?? 'Select project'}
            </Text>
          </View>

          <Ionicons
            name="chevron-down"
            size={20}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {/* Today's Overview */}
        <View style={[styles.card, shadow]}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>
              Today's Overview
            </Text>
          </View>

          <View style={styles.statsRow}>
            {overviewStats.map((s) => (
              <TouchableOpacity
                key={s.route}
                style={styles.statItem}
                activeOpacity={0.7}
                onPress={() => {
                  if (s.route) {
                    navigation.navigate(s.route, {
                      project: selectedProject,
                      selectedProject: selectedProject,
                      projectId: selectedProject?.id,
                    });
                  }
                }}
              >
                <StatIcon
                  name={s.icon}
                  bg={s.bg}
                  color={s.color}
                />

                <Text style={styles.statValue}>
                  {s.value}
                </Text>

                <Text style={styles.statLabel}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Quick Actions */}
        <Text style={styles.sectionTitle}>
          Quick Actions
        </Text>

        <View style={[styles.card, shadow]}>
          <View style={styles.actionsRow}>
            {quickActions.map((a) => (
              <TouchableOpacity
                key={a.route}
                style={styles.actionItem}
                activeOpacity={0.7}
                onPress={() => {
                  if (!a.route) return;
                  navigation.navigate(
                    a.route,
                    {
                      project: selectedProject,
                      selectedProject: selectedProject,
                      projectId: selectedProject?.id,
                      site: selectedProject,
                    }
                  );
                }}
              >
                <View
                  style={[
                    styles.actionIconWrap,
                    {
                      backgroundColor: a.bg,
                    },
                  ]}
                >
                  <MaterialCommunityIcons
                    name={a.icon}
                    size={24}
                    color={a.color}
                  />
                </View>

                <Text style={styles.actionLabel}>
                  {a.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* My Assigned Sites */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitleNoMargin}>
            My Assigned Sites
          </Text>

          <TouchableOpacity
            style={styles.viewAllRow}
            activeOpacity={0.7}
            onPress={() =>
              navigation.navigate('MySites')
            }
          >
            <Text style={styles.viewAllText}>
              View all
            </Text>

            <Ionicons
              name="chevron-forward"
              size={14}
              color={colors.blue}
            />
          </TouchableOpacity>
        </View>

        {/* Sites — live from API */}
        {isSitesLoading && (
          <View style={styles.centeredBox}>
            <ActivityIndicator size="large" color={colors.blue} />
            <Text style={styles.loadingText}>Loading projects…</Text>
          </View>
        )}

        {!isSitesLoading && (dashboardError || projectsError) && sites.length === 0 && (
          <View style={styles.errorBox}>
            <Ionicons name="cloud-offline-outline" size={28} color={colors.red} />
            <Text style={styles.errorText}>{dashboardError || projectsError}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => fetchDashboard(selectedProject?.id)} activeOpacity={0.7}>
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        {!isSitesLoading && !dashboardError && !projectsError && sites.length === 0 && (
          <View style={styles.centeredBox}>
            <Text style={styles.loadingText}>No projects assigned.</Text>
          </View>
        )}

        {!isSitesLoading && sites.map((site, i) => (

          <TouchableOpacity
            key={site.id}
            activeOpacity={0.7}
            style={[styles.siteCard, shadow]}
            onPress={() =>
              // Same as My Sites: a site opens its tower list with contacts
              navigation.navigate('TowerListAndDetails', { site })
            }
          >
            <View
              style={[
                styles.siteAccent,
                {
                  backgroundColor: site.accent,
                },
              ]}
            />

            <View style={styles.siteContent}>
              <View style={styles.siteTopRow}>
                <Image
                  source={{
                    uri:
                      'https://picsum.photos/seed/site' +
                      i +
                      '/120/120',
                  }}
                  style={styles.siteImage}
                />

                <View
                  style={{
                    flex: 1,
                    marginLeft: 12,
                  }}
                >
                  <View style={styles.siteNameRow}>
                    <Text
                      style={styles.siteName}
                      numberOfLines={1}
                    >
                      {site.name}
                    </Text>

                    <View
                      style={[
                        styles.statusPill,
                        {
                          backgroundColor:
                            site.statusBg,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          {
                            color:
                              site.statusColor,
                          },
                        ]}
                      >
                        {site.status}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.siteMetaRow}>
                    <Ionicons
                      name="location-outline"
                      size={13}
                      color={colors.textMuted}
                    />

                    <Text
                      style={styles.siteMetaText}
                      numberOfLines={1}
                    >
                      {site.location}
                    </Text>
                  </View>

                  <View style={styles.siteMetaRow}>
                    <Ionicons
                      name="calendar-outline"
                      size={13}
                      color={colors.textMuted}
                    />

                    <Text
                      style={styles.siteMetaText}
                      numberOfLines={1}
                    >
                      Project ID: {site.id}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Progress */}
              <View style={styles.progressRow}>
                <View style={styles.progressBarBg}>
                  <View
                    style={[
                      styles.progressBarFill,
                      {
                        width: `${site.percent}%`,
                        backgroundColor:
                          site.accent,
                      },
                    ]}
                  />
                </View>

                <Text
                  style={styles.progressPercent}
                >
                  {site.percent}%
                </Text>
              </View>

              <Text style={styles.completeLabel}>
                Complete
              </Text>

              {/* Last DPR */}
              <View
                style={[
                  styles.lastDprRow,
                  {
                    backgroundColor:
                      site.lastDprBg,
                  },
                ]}
              >
                <Ionicons
                  name="time-outline"
                  size={14}
                  color={site.lastDprColor}
                />

                <Text
                  style={[
                    styles.lastDprText,
                    {
                      color:
                        site.lastDprColor,
                    },
                  ]}
                >
                  Last DPR: {site.lastDpr}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* =================================================
          PROJECT SELECTION POPUP
      ================================================= */}

      <Modal
        visible={projectModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() =>
          setProjectModalVisible(false)
        }
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setProjectModalVisible(false)}
        >
          {/* Stops taps inside the sheet from closing it */}
          <Pressable
            style={styles.modalSheet}
            onPress={() => { }}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Select Project
              </Text>

              <TouchableOpacity
                onPress={() =>
                  setProjectModalVisible(false)
                }
                activeOpacity={0.7}
                hitSlop={{
                  top: 10,
                  bottom: 10,
                  left: 10,
                  right: 10,
                }}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.modalList}
              showsVerticalScrollIndicator={false}
            >
              {sites.map((project) => {
                const isSelected =
                  project.id === selectedProject?.id;

                return (
                  <TouchableOpacity
                    key={project.id}
                    style={[
                      styles.projectRow,
                      isSelected &&
                      styles.projectRowSelected,
                    ]}
                    activeOpacity={0.7}
                    onPress={() =>
                      handleSelectProject(project)
                    }
                  >
                    <View
                      style={styles.projectTextWrap}
                    >
                      <Text
                        style={[
                          styles.projectName,
                          isSelected && {
                            color: colors.blue,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {project.name}
                      </Text>

                      <Text
                        style={styles.projectMeta}
                        numberOfLines={1}
                      >
                        {project.location}
                      </Text>
                    </View>

                    <Ionicons
                      name={
                        isSelected
                          ? 'radio-button-on'
                          : 'radio-button-off'
                      }
                      size={20}
                      color={
                        isSelected
                          ? colors.blue
                          : colors.textMuted
                      }
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* =================================================
          SIDE MENU
      ================================================= */}

      <SideMenu
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
        active="Home"
        user={{
          name: userName,
          designation: userDesignation || userRole,
        }}
        onNavigate={(screen) => {
          if (screen !== 'Dashboard') {
            navigation.navigate(screen, {
              project: selectedProject,
              selectedProject: selectedProject,
              projectId: selectedProject?.id,
            });
          }
        }}
      />

      {/* Bottom Navigation — shared component */}
      <BottomTabBar
        active="Home"
        onNavigate={(route) => navigation.navigate(route, {
          project: selectedProject,
          selectedProject: selectedProject,
          projectId: selectedProject?.id,
        })}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Navy, so the status bar strip above the header matches it.
  safe: {
    flex: 1,
    backgroundColor: HEADER_BG,
  },

  // Everything below the header keeps the light page background.
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: HEADER_BG,
  },

  headerLogoChip: {
    backgroundColor: colors.white,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  headerLogo: {
    width: 120,
    height: 34,
  },

  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  bellWrap: {},

  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    backgroundColor: colors.red,
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },

  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontWeight: '700',
  },

  /* Greeting */
  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 18,
  },

  greetingTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  greetingSubTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },

  greetingDate: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 4,
  },

  /* Project Selector */
  selectorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    marginHorizontal: 20,
    marginTop: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },

  selectorIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },

  selectorTextWrap: {
    flex: 1,
  },

  selectorLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 2,
  },

  selectorValue: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  /* Cards */
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 16,
    padding: 16,
  },

  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  viewAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  viewAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.blue,
    marginRight: 2,
  },

  /* Overview */
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
  },

  statItem: {
    alignItems: 'center',
    flex: 1,
  },

  statIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },

  statValue: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  statLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 2,
  },

  /* Sections */
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 8,
  },

  sectionTitleNoMargin: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 20,
    marginBottom: 8,
  },

  /* Quick Actions */
  actionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  actionItem: {
    alignItems: 'center',
    flex: 1,
  },

  actionIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },

  actionLabel: {
    fontSize: 10.5,
    color: colors.textPrimary,
    textAlign: 'center',
    fontWeight: '600',
  },

  /* Site Card */
  siteCard: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 12,
    overflow: 'hidden',
  },

  siteAccent: {
    width: 4,
  },

  siteContent: {
    flex: 1,
    padding: 14,
  },

  siteTopRow: {
    flexDirection: 'row',
  },

  siteImage: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: colors.border,
  },

  siteNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  siteName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.textPrimary,
    flexShrink: 1,
    marginRight: 6,
  },

  statusPill: {
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  statusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },

  siteMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },

  siteMetaText: {
    fontSize: 12,
    color: colors.textSecondary,
    marginLeft: 4,
    flexShrink: 1,
  },

  /* Progress */
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },

  progressBarBg: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.border,
    overflow: 'hidden',
    marginRight: 8,
  },

  progressBarFill: {
    height: 6,
    borderRadius: 3,
  },

  progressPercent: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  completeLabel: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
    textAlign: 'right',
  },

  /* Last DPR */
  lastDprRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },

  lastDprText: {
    fontSize: 11.5,
    fontWeight: '600',
    marginLeft: 6,
  },

  /* Project Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },

  modalSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
    paddingBottom: 24,
    maxHeight: '70%',
  },

  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  modalList: {
    paddingHorizontal: 20,
  },

  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },

  projectRowSelected: {
    borderColor: colors.blue,
    backgroundColor: colors.blueLight,
  },

  projectTextWrap: {
    flex: 1,
    marginRight: 10,
  },

  projectName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  projectMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },

  /* Loading / Error states */
  centeredBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },

  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
  },

  errorBox: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 24,
  },

  errorText: {
    marginTop: 10,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },

  retryBtn: {
    marginTop: 14,
    paddingHorizontal: 22,
    paddingVertical: 10,
    backgroundColor: colors.blue,
    borderRadius: 10,
  },

  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.white,
  },
});