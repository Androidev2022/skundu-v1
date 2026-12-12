import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Image,
    Modal,
    ActivityIndicator,
    RefreshControl,
} from 'react-native';

import { useProjects } from '../hooks/useProjects';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';

import * as SecureStore from 'expo-secure-store';

import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';

import { apiFetch } from '../utils/api';
import { fetchTowerOverview } from '../utils/towerOverview';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

// =====================================================
// STATUS STYLE MAP  (derived from API `health` or `status` field)
// =====================================================

const STATUS_MAP_PC = {
    active: { key: 'on_track', label: 'On track', color: colors.green, bg: colors.greenBg, icon: 'checkmark-circle-outline' },
    on_track: { key: 'on_track', label: 'On track', color: colors.green, bg: colors.greenBg, icon: 'checkmark-circle-outline' },
    at_risk: { key: 'at_risk', label: 'At risk', color: colors.amber, bg: colors.amberBg, icon: 'warning-outline' },
    delayed: { key: 'delayed', label: 'Delayed', color: colors.red, bg: colors.redBg, icon: 'time-outline' },
    on_hold: { key: 'delayed', label: 'On Hold', color: colors.amber, bg: colors.amberBg, icon: 'pause-circle-outline' },
    completed: { key: 'on_track', label: 'Completed', color: colors.green, bg: colors.greenBg, icon: 'checkmark-circle-outline' },
};

const DEFAULT_STATUS_PC = { key: 'on_track', label: 'On track', color: colors.green, bg: colors.greenBg, icon: 'checkmark-circle-outline' };

/** Map an API project object to the shape DashboardPC expects */
function mapSite(p) {
    if (!p) return null;
    const now = new Date();
    const expected = p.expected_end_date ? new Date(p.expected_end_date) : new Date(now.getFullYear() + 1, 0, 1);
    const statusKey = (p.health || p.status || 'on_track').toLowerCase();
    const st = STATUS_MAP_PC[statusKey] ?? STATUS_MAP_PC[p.status] ?? DEFAULT_STATUS_PC;

    return {
        id: String(p.id),
        name: p.name ?? 'Unnamed Project',
        code: p.code ?? '',
        towers: p.towers_count ? `${p.towers_count} tower(s)` : '—',
        progress: Math.round(p.progress_percent ?? p.tower_progress_percent ?? p.lifecycle_progress_percent ?? 0),
        status: st.key,
        health: p.health,
        targetDate: expected.toISOString(),
        daysLeft: p.days_left !== undefined && p.days_left !== null ? p.days_left : null,
        image: `https://picsum.photos/seed/${p.id}/160/160`,
        counts: { tasks: 0, issues: 0, safetyScreens: 0, inspections: 0 },
        raw: p,
    };
}

// =====================================================
// QUICK ACTIONS — Safety Checklist, DPR, DLR, Material Shortage
// =====================================================

const KEY_ACTIONS = [
    { key: 'checklist', title: 'Safety Checklist', subtitle: 'Daily site checklist', icon: 'shield-check-outline', color: colors.purple, bg: colors.purpleBg, route: 'SafetyChecklistListPage' },
    { key: 'dpr', title: 'DPR', subtitle: "Today's entry", icon: 'file-document-outline', color: colors.blue, bg: colors.blueLight, route: 'DPRList' },
    { key: 'dlr', title: 'DLR', subtitle: 'Daily labour report', icon: 'clipboard-text-outline', color: colors.purple, bg: colors.purpleBg, route: 'DLRList' },
    { key: 'shortage', title: 'Material Shortage', subtitle: 'Report shortage', icon: 'package-variant-closed', color: colors.amber, bg: colors.amberBg, route: 'MaterialShortageListingScreen' },
];

const RECENT_ACTIVITY = [
    { id: 'a1', title: 'DPR submitted for 12 Aug 2026', time: '2 hours ago', where: 'Tower A', icon: 'file-document-outline', color: colors.blue, bg: colors.blueLight },
    { id: 'a2', title: 'Material shortage reported', time: '4 hours ago', where: 'Hydraulic Unit 02', icon: 'package-variant-closed', color: colors.amber, bg: colors.amberBg },
    { id: 'a3', title: 'Safety checklist completed', time: '5 hours ago', where: 'Tower B', icon: 'shield-check-outline', color: colors.green, bg: colors.greenBg },
];

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatLongDate = (d) => `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const formatShortDate = (d) => {
    if (!d) return '—';
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return '—';
    return `${dt.getDate()} ${MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
};

const greetingFor = (d) => {
    const h = d.getHours();
    if (h < 12) return 'Good morning,';
    if (h < 17) return 'Good afternoon,';
    return 'Good evening,';
};

const daysBetween = (from, to) => {
    const ms = to.setHours(0, 0, 0, 0) - new Date(from).setHours(0, 0, 0, 0);
    return Math.max(0, Math.round(ms / 86400000));
};

/* =====================================================
   PROGRESS RING
   Pure View implementation — no react-native-svg needed.
   ===================================================== */

function ProgressRing({ size = 96, stroke = 10, percent = 0, color = colors.blue, track = colors.blueLight }) {
    const deg = Math.max(0, Math.min(100, percent)) * 3.6;
    const half = size / 2;

    const halfRing = {
        position: 'absolute',
        width: size,
        height: size,
        borderRadius: half,
        borderWidth: stroke,
        borderColor: 'transparent',
        borderTopColor: color,
        borderRightColor: color,
    };

    const rightRotation = -225 + Math.min(deg, 180);
    const leftRotation = -45 + Math.max(deg - 180, 0);

    return (
        <View style={{ width: size, height: size }}>
            <View
                style={{
                    position: 'absolute',
                    width: size,
                    height: size,
                    borderRadius: half,
                    borderWidth: stroke,
                    borderColor: track,
                }}
            />

            <View style={{ position: 'absolute', left: half, width: half, height: size, overflow: 'hidden' }}>
                <View style={[halfRing, { left: -half, transform: [{ rotate: `${rightRotation}deg` }] }]} />
            </View>

            <View style={{ position: 'absolute', left: 0, width: half, height: size, overflow: 'hidden' }}>
                <View style={[halfRing, { left: 0, transform: [{ rotate: `${leftRotation}deg` }] }]} />
            </View>

            <View style={styles.ringLabelWrap}>
                <Text style={styles.ringLabel}>{percent}%</Text>
            </View>
        </View>
    );
}

/* =====================================================
   PIECES
   ===================================================== */

function StatTile({ value, label, icon, color, bg, onPress }) {
    return (
        <TouchableOpacity style={[styles.statTile, { backgroundColor: bg }]} activeOpacity={0.75} onPress={onPress}>
            <View style={styles.statTileTop}>
                <Text style={[styles.statTileValue, { color }]}>{value ?? 0}</Text>
                <MaterialCommunityIcons name={icon} size={20} color={color} />
            </View>

            <Text style={styles.statTileLabel} numberOfLines={3}>
                {label}
            </Text>
        </TouchableOpacity>
    );
}

function ActionCard({ action, onPress }) {
    return (
        <TouchableOpacity style={[styles.actionCard, shadow]} activeOpacity={0.75} onPress={onPress}>
            <View style={[styles.actionIcon, { backgroundColor: action.bg }]}>
                <MaterialCommunityIcons name={action.icon} size={21} color={action.color} />
            </View>

            <View style={styles.actionText}>
                <Text style={styles.actionTitle} numberOfLines={2}>
                    {action.title}
                </Text>
                <Text style={styles.actionSubtitle} numberOfLines={1}>
                    {action.subtitle}
                </Text>
            </View>

            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </TouchableOpacity>
    );
}

function ActivityRow({ item, isLast }) {
    return (
        <TouchableOpacity style={[styles.activityRow, isLast && styles.activityRowLast]} activeOpacity={0.7}>
            <View style={[styles.activityIcon, { backgroundColor: item.bg }]}>
                <MaterialCommunityIcons name={item.icon} size={18} color={item.color} />
            </View>

            <View style={styles.activityText}>
                <Text style={styles.activityTitle} numberOfLines={1}>
                    {item.title}
                </Text>
                <Text style={styles.activityMeta} numberOfLines={1}>
                    {item.time}  •  {item.where}
                </Text>
            </View>

            <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
        </TouchableOpacity>
    );
}

function SitePicker({ visible, sites, selectedId, onSelect, onClose }) {
    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
            <TouchableOpacity style={styles.modalOverlay} activeOpacity={1} onPress={onClose}>
                <TouchableOpacity style={styles.modalCard} activeOpacity={1}>
                    <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>Switch Site</Text>

                        <TouchableOpacity onPress={onClose} activeOpacity={0.7}>
                            <Ionicons name="close" size={22} color={colors.textPrimary} />
                        </TouchableOpacity>
                    </View>

                    {sites.map((s) => {
                        const active = String(s.id) === String(selectedId);

                        return (
                            <TouchableOpacity
                                key={s.id}
                                style={styles.modalRow}
                                activeOpacity={0.7}
                                onPress={() => {
                                    onSelect(s.id);
                                    onClose();
                                }}
                            >
                                <Image source={{ uri: s.image }} style={styles.modalThumb} />

                                <View style={styles.modalRowText}>
                                    <Text style={[styles.modalRowName, active && styles.modalRowNameActive]} numberOfLines={1}>
                                        {s.name}
                                    </Text>
                                    <Text style={styles.modalRowMeta}>
                                        {s.code} | {s.towers}
                                    </Text>
                                </View>

                                {active && <Ionicons name="checkmark" size={20} color={colors.blue} />}
                            </TouchableOpacity>
                        );
                    })}
                </TouchableOpacity>
            </TouchableOpacity>
        </Modal>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function ProjectCoordinatorDashboardScreen({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => onRefresh());

    // Logged-in user state
    const [userName, setUserName] = useState(route?.params?.user?.name ?? '');
    const [userRole, setUserRole] = useState(
        route?.params?.user?.roles?.[0]
            ? route.params.user.roles[0]
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())
            : 'Project Coordinator'
    );
    const [userDesignation, setUserDesignation] = useState(route?.params?.user?.designation ?? '');
    const [unreadNotifications, setUnreadNotifications] = useState(0);

    // Dashboard API state
    const [dashboardData, setDashboardData] = useState(null);
    const [loadingDashboard, setLoadingDashboard] = useState(true);
    const [dashboardError, setDashboardError] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    // Live project list from API (for site switching)
    const { projects: rawProjects, loading: projectsLoading, refresh: refreshProjects } = useProjects();
    const SITES = useMemo(() => (rawProjects || []).map(mapSite).filter(Boolean), [rawProjects]);

    const [siteId, setSiteId] = useState(null);
    const [showSitePicker, setShowSitePicker] = useState(false);

    // Side drawer
    const [menuVisible, setMenuVisible] = useState(false);

    // Load initial user details from SecureStore if not in params
    useEffect(() => {
        if (route?.params?.user) {
            if (route.params.user.name) setUserName(route.params.user.name);
            if (route.params.user.roles?.[0]) {
                setUserRole(
                    route.params.user.roles[0]
                        .replace(/_/g, ' ')
                        .replace(/\b\w/g, (c) => c.toUpperCase())
                );
            }
            return;
        }

        SecureStore.getItemAsync('auth_user').then((raw) => {
            if (!raw) return;
            try {
                const user = JSON.parse(raw);
                if (user?.name) setUserName(user.name);
                if (user?.designation) setUserDesignation(user.designation);
                if (user?.roles?.[0]) {
                    setUserRole(
                        user.roles[0]
                            .replace(/_/g, ' ')
                            .replace(/\b\w/g, (c) => c.toUpperCase())
                    );
                }
            } catch (_) { }
        });
    }, [route?.params?.user]);

    // Combined sites list so switch site modal has current project even before useProjects resolves
    const combinedSites = useMemo(() => {
        const list = [...SITES];
        if (dashboardData?.project) {
            const p = dashboardData.project;
            const exists = list.some((s) => String(s.id) === String(p.id));
            if (!exists) {
                const mappedP = mapSite(p);
                if (mappedP) list.unshift(mappedP);
            }
        }
        return list;
    }, [SITES, dashboardData?.project]);

    // Pick first site if siteId is still null
    useEffect(() => {
        if (!siteId && combinedSites.length > 0) {
            setSiteId(combinedSites[0].id);
        }
    }, [siteId, combinedSites]);

    // Fetch coordinator dashboard from API
    const fetchCoordinatorDashboard = useCallback(
        async (targetProjectId = null, isRefresh = false) => {
            if (!isRefresh) {
                setLoadingDashboard(true);
                setDashboardError(null);
            }

            try {
                let effectiveProjectId = targetProjectId ?? siteId;
                if (!effectiveProjectId) {
                    const incomingProjId = route?.params?.project?.id ?? route?.params?.site?.id;
                    if (incomingProjId) {
                        effectiveProjectId = incomingProjId;
                    } else {
                        try {
                            const saved = await SecureStore.getItemAsync('selected_project');
                            if (saved) {
                                const parsed = JSON.parse(saved);
                                if (parsed?.id) effectiveProjectId = parsed.id;
                            }
                        } catch (_) { }
                    }
                }

                // apiFetch adds the token and redirects to Login on 401
                const json = await apiFetch('/api/dashboards/coordinator', {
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

                if (data?.project?.id) {
                    const projIdStr = String(data.project.id);
                    setSiteId(projIdStr);
                    // Keep the saved project in step with the one shown, so other screens use it
                    if (projIdStr !== String(effectiveProjectId ?? '')) {
                        const p = data.project;
                        SecureStore.setItemAsync(
                            'selected_project',
                            JSON.stringify({ id: projIdStr, name: p.name ?? '', code: p.code ?? '' })
                        ).catch(() => { });
                    }
                }
            } catch (err) {
                if (err?.status === 401) return;
                console.warn('[DashboardPC] fetchCoordinatorDashboard error:', err);
                setDashboardError(err.message ?? 'Failed to load coordinator dashboard.');
            } finally {
                setLoadingDashboard(false);
                setRefreshing(false);
            }
        },
        [navigation, route?.params?.project?.id, route?.params?.site?.id, siteId]
    );

    // Initial load
    useEffect(() => {
        fetchCoordinatorDashboard();
    }, []);

    // Today's Overview counts: GET /api/towers/overview?project_id=…
    const [towerOverview, setTowerOverview] = useState(null);

    const loadTowerOverview = useCallback(async (projectId) => {
        if (!projectId) return;
        try {
            const counts = await fetchTowerOverview(projectId);
            setTowerOverview(counts);
        } catch (err) {
            if (err?.status !== 401) console.warn('[DashboardPC] tower overview error:', err);
        }
    }, []);

    useEffect(() => {
        let active = true;
        // Clear the previous site's numbers while the new ones load.
        setTowerOverview(null);
        if (siteId) {
            fetchTowerOverview(siteId)
                .then((counts) => { if (active) setTowerOverview(counts); })
                .catch((err) => {
                    if (err?.status !== 401) console.warn('[DashboardPC] tower overview error:', err);
                });
        }
        return () => { active = false; };
    }, [siteId]);

    // Switch site handler
    const handleSelectSite = (selectedId) => {
        setSiteId(selectedId);
        setShowSitePicker(false);

        const picked = combinedSites.find((s) => String(s.id) === String(selectedId));
        if (picked) {
            SecureStore.setItemAsync('selected_project', JSON.stringify(picked)).catch(() => { });
        }

        fetchCoordinatorDashboard(selectedId);
    };

    // Pull-to-refresh
    const onRefresh = useCallback(async () => {
        setRefreshing(true);
        try {
            await Promise.all([
                refreshProjects?.(),
                fetchCoordinatorDashboard(siteId, true),
                loadTowerOverview(siteId),
            ]);
        } catch (_) { }
        finally {
            setRefreshing(false);
        }
    }, [refreshProjects, fetchCoordinatorDashboard, loadTowerOverview, siteId]);

    const today = new Date();

    // Current site/project object (derived primarily from API project object)
    const site = useMemo(() => {
        if (dashboardData?.project) {
            const p = dashboardData.project;
            if (!siteId || String(siteId) === String(p.id)) {
                return mapSite(p);
            }
        }
        const found = combinedSites.find((s) => String(s.id) === String(siteId)) ?? combinedSites[0] ?? null;
        return found;
    }, [dashboardData?.project, siteId, combinedSites]);

    const statusDef = useMemo(() => {
        if (!site) return DEFAULT_STATUS_PC;
        const key = (site.health || site.status || 'on_track').toLowerCase();
        return STATUS_MAP_PC[key] ?? STATUS_MAP_PC[site.status] ?? DEFAULT_STATUS_PC;
    }, [site]);

    const daysLeft = useMemo(() => {
        if (site?.daysLeft !== undefined && site?.daysLeft !== null) {
            return site.daysLeft;
        }
        return site?.targetDate ? daysBetween(today, new Date(site.targetDate)) : 0;
    }, [site?.daysLeft, site?.targetDate, today]);

    const asOfDate = useMemo(() => {
        if (dashboardData?.as_of) {
            const d = new Date(dashboardData.as_of);
            if (!isNaN(d.getTime())) return d;
        }
        return today;
    }, [dashboardData?.as_of, today]);

    // Live Overview tiles: tower overview API first, then coordinator dashboard
    const overviewStats = useMemo(() => {
        const ov = dashboardData?.overview;
        const t = towerOverview;
        // Tower overview reports safety screen units, so show that tile when it's loaded.
        const hasSafetyAudits = !t && ov?.safety_audits !== undefined;
        return [
            {
                key: 'tasks',
                label: 'Tasks',
                value: t?.tasks ?? ov?.tasks?.count ?? site?.counts?.tasks ?? 0,
                icon: 'clipboard-check-outline',
                color: colors.green,
                bg: colors.greenBg,
                route: 'MyTasks',
            },
            {
                key: 'issues',
                label: 'Hindrance \nRegister',
                value: t?.issues ?? ov?.hindrances?.count ?? site?.counts?.issues ?? 0,
                icon: 'alert-outline',
                color: colors.red,
                bg: colors.redBg,
                route: 'IssueListScreen',
            },
            {
                key: 'safety',
                label: hasSafetyAudits ? 'Safety Audits' : 'Safety Screen Status',
                value: t?.safetyScreens ?? ov?.safety_audits?.count ?? ov?.safety_screen_units?.pending ?? ov?.safety_screen_units?.total ?? ov?.safety_screens?.count ?? site?.counts?.safetyScreens ?? 0,
                icon: 'shield-alert-outline',
                color: colors.red,
                bg: colors.redBg,
                route: hasSafetyAudits ? 'AuditList' : 'SaftyScreenStatusList',
            },
            {
                key: 'wir',
                label: 'WIR',
                value: t?.inspections ?? ov?.wirs?.count ?? ov?.inspections?.count ?? site?.counts?.inspections ?? 0,
                icon: 'file-search-outline',
                color: colors.amber,
                bg: colors.amberBg,
                route: 'WorkInspectionReports',
            },
        ];
    }, [dashboardData?.overview, site?.counts, towerOverview]);

    const recentActivities = useMemo(() => {
        if (Array.isArray(dashboardData?.recent_activities) && dashboardData.recent_activities.length > 0) {
            return dashboardData.recent_activities;
        }
        if (Array.isArray(dashboardData?.activities) && dashboardData.activities.length > 0) {
            return dashboardData.activities;
        }
        return RECENT_ACTIVITY;
    }, [dashboardData]);

    const go = (route, params) => navigation?.navigate?.(route, params);

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => setMenuVisible(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Feather name="menu" size={24} color={colors.textPrimary} />
                </TouchableOpacity>

                <Image
                    source={require('../assets/logo.png')}
                    style={styles.headerLogo}
                    resizeMode="contain"
                />

                <TouchableOpacity style={styles.bellWrap} activeOpacity={0.7} onPress={() => go('Notifications')}>
                    <Ionicons name="notifications-outline" size={24} color={colors.textPrimary} />

                    {unreadNotifications > 0 && (
                        <View style={styles.bellBadge}>
                            <Text style={styles.bellBadgeText}>
                                {unreadNotifications > 99 ? '99+' : unreadNotifications}
                            </Text>
                        </View>
                    )}
                </TouchableOpacity>
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        colors={[colors.blue]}
                        tintColor={colors.blue}
                    />
                }
            >

                {/* Loading state */}
                {loadingDashboard && !dashboardData && combinedSites.length === 0 && (
                    <View style={styles.centeredBox}>
                        <ActivityIndicator size="large" color={colors.blue} />
                        <Text style={styles.loadingText}>Loading coordinator dashboard…</Text>
                    </View>
                )}

                {/* Error state */}
                {!loadingDashboard && dashboardError && !dashboardData && combinedSites.length === 0 && (
                    <View style={styles.centeredBox}>
                        <Ionicons name="cloud-offline-outline" size={28} color={colors.red} />
                        <Text style={styles.loadingText}>{dashboardError}</Text>
                        <TouchableOpacity style={styles.retryBtn} onPress={() => fetchCoordinatorDashboard(siteId)} activeOpacity={0.7}>
                            <Text style={styles.retryText}>Retry</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {/* Empty state */}
                {!loadingDashboard && !dashboardError && !site && combinedSites.length === 0 && !projectsLoading && (
                    <View style={styles.centeredBox}>
                        <Text style={styles.loadingText}>No projects assigned.</Text>
                    </View>
                )}

                {/* Main content — rendered when site data is available */}
                {site && (
                    <>

                        {/* Greeting */}
                        <View style={styles.greetingRow}>
                            <View style={styles.greetingText}>
                                <Text style={styles.greetingSmall}>{greetingFor(today)}</Text>
                                <Text style={styles.greetingName}>{userName || 'User'}</Text>
                                <Text style={styles.greetingRole}>{userRole || 'Project Coordinator'}</Text>
                            </View>

                            <View style={styles.dateChip}>
                                <Ionicons name="calendar-outline" size={15} color={colors.textSecondary} />
                                <Text style={styles.dateChipText}>{formatLongDate(asOfDate)}</Text>
                            </View>
                        </View>

                        {/* Site card */}
                        <View style={[styles.siteCard, shadow]}>
                            <Image source={{ uri: site.image }} style={styles.siteImage} />

                            <View style={styles.siteText}>
                                <Text style={styles.siteName} numberOfLines={1}>
                                    {site.name}
                                </Text>
                                <Text style={styles.siteMeta}>
                                    {site.code} | {site.towers}
                                </Text>
                            </View>

                            <TouchableOpacity
                                style={styles.switchButton}
                                activeOpacity={0.7}
                                onPress={() => setShowSitePicker(true)}
                            >
                                <Text style={styles.switchText}>Switch</Text>
                                <Ionicons name="swap-horizontal" size={16} color={colors.blue} />
                            </TouchableOpacity>
                        </View>

                        {/* Project progress */}
                        <View style={[styles.card, shadow]}>
                            <View style={styles.progressTop}>
                                <ProgressRing size={96} stroke={11} percent={site.progress} />

                                <View style={styles.progressRight}>
                                    <View style={styles.progressHeader}>
                                        <Text style={styles.progressTitle}>Project Progress</Text>

                                        <View style={[styles.statusPill, { backgroundColor: statusDef.bg }]}>
                                            <Ionicons name={statusDef.icon} size={13} color={statusDef.color} />
                                            <Text style={[styles.statusText, { color: statusDef.color }]}>{statusDef.label}</Text>
                                        </View>
                                    </View>

                                    <View style={styles.barTrack}>
                                        <View style={[styles.barFill, { width: `${Math.min(100, Math.max(0, site.progress))}%` }]} />
                                    </View>

                                    <View style={styles.progressMetaRow}>
                                        <View style={styles.progressMeta}>
                                            <Ionicons name="calendar-outline" size={16} color={colors.textSecondary} />
                                            <View style={styles.progressMetaText}>
                                                <Text style={styles.progressMetaLabel}>Target Completion</Text>
                                                <Text style={styles.progressMetaValue}>{formatShortDate(site.targetDate)}</Text>
                                            </View>
                                        </View>

                                        <View style={styles.progressMeta}>
                                            <Ionicons name="hourglass-outline" size={16} color={colors.textSecondary} />
                                            <View style={styles.progressMetaText}>
                                                <Text style={styles.progressMetaLabel}>Days Left</Text>
                                                <Text style={styles.progressMetaValue}>{daysLeft} days</Text>
                                            </View>
                                        </View>
                                    </View>
                                </View>
                            </View>
                        </View>

                        {/* Today's overview */}
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Today's Overview</Text>
                        </View>

                        {/* Stat tiles */}
                        <View style={styles.statRow}>
                            {overviewStats.map((o) => (
                                <StatTile
                                    key={o.key}
                                    value={o.value}
                                    label={o.label}
                                    icon={o.icon}
                                    color={o.color}
                                    bg={o.bg}
                                    onPress={() => go(o.route, { site, project: site?.raw ?? site })}
                                />
                            ))}
                        </View>

                        {/* Quick actions */}
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Quick Actions</Text>
                        </View>

                        <View style={styles.actionGrid}>
                            {KEY_ACTIONS.map((a) => (
                                <View key={a.key} style={styles.actionCell}>
                                    <ActionCard action={a} onPress={() => go(a.route, { site, project: site?.raw ?? site })} />
                                </View>
                            ))}
                        </View>

                        {/* Recent activity */}
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Recent Activity</Text>
                        </View>

                        <View style={[styles.card, styles.activityCard, shadow]}>
                            {recentActivities.map((item, i) => (
                                <ActivityRow key={item.id} item={item} isLast={i === recentActivities.length - 1} />
                            ))}
                        </View>
                    </>
                )}
            </ScrollView>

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
                    // "Home" in the menu means this dashboard for a Project Coordinator.
                    if (screen === 'Dashboard' || screen === 'DashboardPC') return;
                    go(screen);
                }}
            />

            {/* Bottom Navigation — shared component */}
            <BottomTabBar active="Home" homeRoute="DashboardPC" onNavigate={(route) => go(route)} />

            <SitePicker
                visible={showSitePicker}
                sites={combinedSites}
                selectedId={site?.id ?? siteId}
                onSelect={handleSelectSite}
                onClose={() => setShowSitePicker(false)}
            />
        </SafeAreaView>
    );
}

/* =====================================================
   STYLES
   ===================================================== */

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: colors.white,
    },

    content: {
        paddingBottom: 24,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 10,
    },

    headerLogo: {
        width: 134,
        height: 38,
    },

    bellWrap: {
        padding: 2,
    },

    bellBadge: {
        position: 'absolute',
        top: -3,
        right: -4,
        minWidth: 16,
        height: 16,
        borderRadius: 8,
        paddingHorizontal: 3,
        backgroundColor: colors.red,
        alignItems: 'center',
        justifyContent: 'center',
    },

    bellBadgeText: {
        color: colors.white,
        fontSize: 9.5,
        fontWeight: '800',
    },

    /* Greeting */
    greetingRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 10,
    },

    greetingText: {
        flex: 1,
        marginRight: 10,
    },

    greetingSmall: {
        fontSize: 14,
        color: colors.textPrimary,
    },

    greetingName: {
        fontSize: 22,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 2,
    },

    greetingRole: {
        fontSize: 13,
        color: colors.textSecondary,
        marginTop: 3,
    },

    dateChip: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
        marginTop: 16,
    },

    dateChipText: {
        marginLeft: 6,
        fontSize: 12,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    /* Site card */
    siteCard: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 20,
        marginTop: 16,
        padding: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
    },

    siteImage: {
        width: 50,
        height: 50,
        borderRadius: 8,
        backgroundColor: colors.border,
        marginRight: 12,
    },

    siteText: {
        flex: 1,
        marginRight: 8,
    },

    siteName: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    siteMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 4,
    },

    switchButton: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 6,
        paddingVertical: 6,
    },

    switchText: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
        marginRight: 4,
    },

    /* Generic card */
    card: {
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 14,
        padding: 16,
        borderWidth: 1,
        borderColor: colors.border,
    },

    /* Project progress */
    progressTop: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    progressRight: {
        flex: 1,
        marginLeft: 16,
    },

    progressHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    progressTitle: {
        flex: 1,
        fontSize: 14.5,
        fontWeight: '800',
        color: colors.textPrimary,
        marginRight: 6,
    },

    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },

    statusText: {
        marginLeft: 4,
        fontSize: 11,
        fontWeight: '700',
    },

    barTrack: {
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.blueLight,
        overflow: 'hidden',
        marginTop: 12,
    },

    barFill: {
        height: '100%',
        borderRadius: 4,
        backgroundColor: colors.blue,
    },

    progressMetaRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 14,
    },

    progressMeta: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    progressMetaText: {
        marginLeft: 6,
    },

    progressMetaLabel: {
        fontSize: 10,
        color: colors.textSecondary,
    },

    progressMetaValue: {
        fontSize: 12.5,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 1,
    },

    ringLabelWrap: {
        ...StyleSheet.absoluteFillObject,
        alignItems: 'center',
        justifyContent: 'center',
    },

    ringLabel: {
        fontSize: 21,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    /* Stat tiles */
    statRow: {
        flexDirection: 'row',
        marginHorizontal: 16,
        marginTop: 8,
    },

    statTile: {
        flex: 1,
        marginHorizontal: 4,
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 12,
        minHeight: 96,
    },

    statTileTop: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    statTileValue: {
        fontSize: 20,
        fontWeight: '800',
    },

    statTileLabel: {
        fontSize: 10.5,
        fontWeight: '600',
        color: colors.textPrimary,
        marginTop: 8,
        lineHeight: 14,
    },

    /* Section headers */
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginHorizontal: 20,
        marginTop: 24,
    },

    sectionTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    /* Quick actions */
    actionGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: 16,
        marginTop: 8,
    },

    actionCell: {
        width: '50%',
        padding: 4,
    },

    actionCard: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 72,
        padding: 12,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
    },

    actionIcon: {
        width: 38,
        height: 38,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },

    actionText: {
        flex: 1,
        marginRight: 4,
    },

    actionTitle: {
        fontSize: 13,
        lineHeight: 17,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    actionSubtitle: {
        fontSize: 11,
        color: colors.textSecondary,
        marginTop: 2,
    },

    /* Recent activity */
    activityCard: {
        marginTop: 10,
        paddingVertical: 4,
    },

    activityRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    activityRowLast: {
        borderBottomWidth: 0,
    },

    activityIcon: {
        width: 34,
        height: 34,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },

    activityText: {
        flex: 1,
        marginRight: 8,
    },

    activityTitle: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    activityMeta: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 3,
    },

    /* Site picker */
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'center',
        paddingHorizontal: 24,
    },

    modalCard: {
        backgroundColor: colors.white,
        borderRadius: 16,
        paddingHorizontal: 18,
        paddingBottom: 8,
        elevation: 10,
    },

    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    modalTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    modalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    modalThumb: {
        width: 40,
        height: 40,
        borderRadius: 8,
        backgroundColor: colors.border,
        marginRight: 12,
    },

    modalRowText: {
        flex: 1,
        marginRight: 8,
    },

    modalRowName: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    modalRowNameActive: {
        color: colors.blue,
    },

    modalRowMeta: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 2,
    },

    /* Loading / Error states */
    centeredBox: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
        paddingHorizontal: 24,
    },

    loadingText: {
        marginTop: 12,
        fontSize: 14,
        color: colors.textSecondary,
        textAlign: 'center',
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