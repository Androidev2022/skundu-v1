import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Image,
    Modal,
    ActivityIndicator,
    Animated,
    Easing,
    RefreshControl,
} from 'react-native';

import Svg, { Circle } from 'react-native-svg';

import { useProjects } from '../hooks/useProjects';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';

import * as SecureStore from 'expo-secure-store';

import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';
import PerformersCard, {
    SAMPLE_TOP_PERFORMERS,
    SAMPLE_BOTTOM_PERFORMERS,
} from '../components/PerformersCard';

import { apiFetch } from '../utils/api';
import { fetchTowerOverview } from '../utils/towerOverview';
import { setSelectedProject } from '../utils/projectHelper';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

// =====================================================
// STATUS STYLE MAP  (derived from API `status` or `health`)
// =====================================================

const STATUS_PMO = {
    active: { label: 'On Track', color: colors.green, bg: colors.greenBg, key: 'on_track' },
    on_track: { label: 'On Track', color: colors.green, bg: colors.greenBg, key: 'on_track' },
    at_risk: { label: 'At Risk', color: colors.amber, bg: colors.amberBg, key: 'at_risk' },
    delayed: { label: 'Delayed', color: colors.red, bg: colors.redBg, key: 'delayed' },
};

const DEFAULT_STATUS_PMO = { label: 'On Track', color: colors.green, bg: colors.greenBg, key: 'on_track' };

/** Map an API project object to the shape DashboardPMO expects */
function mapProjectPMO(p) {
    const healthKey = (p.health || p.status || 'on_track').toLowerCase();
    const statusObj = STATUS_PMO[healthKey] ?? STATUS_PMO[p.status] ?? DEFAULT_STATUS_PMO;
    const progress = p.progress_percent ?? p.tower_progress_percent ?? 0;

    return {
        id: String(p.id),
        rawId: p.id,
        name: p.name ?? 'Unnamed Project',
        code: p.code ?? '',
        towers: p.towers_count ? `Tower(s): ${p.towers_count}` : '—',
        towersCount: p.towers_count ?? 0,
        progress,
        status: statusObj.key,
        statusLabel: statusObj.label,
        statusColor: statusObj.color,
        statusBg: statusObj.bg,
        image: `https://picsum.photos/seed/${p.id}/160/160`,
        company: p.company?.name,
        pmo: p.pmo?.name,
        startDate: p.start_date,
        expectedEndDate: p.expected_end_date,
        currentStage: p.current_stage?.label,
        worstDelayDays: p.worst_delay_days,
        counts: { tasks: 0, issues: 0, safetyScreens: 0, inspections: 0 },
        raw: p,
    };
}

// Popup: Today's Overview — Tasks, Issues, Safety Checklist, WIR
// Count comes from project.counts[countKey]
// Popup: Today's Overview — Tasks, Issues, Safety Screen Status, WIR
// Count comes from project.counts[countKey]
const OVERVIEW = [
    { key: 'tasks', label: 'Tasks', countKey: 'tasks', icon: 'clipboard-check-outline', color: colors.green, bg: colors.greenBg, route: 'MyTasks' },
    { key: 'issues', label: 'Hindrance\nRegister', countKey: 'issues', icon: 'alert-outline', color: colors.red, bg: colors.redBg, route: 'IssueListScreen' },
    { key: 'safety_screen', label: 'Safety Screen\nStatus', countKey: 'safetyScreens', icon: 'shield-alert-outline', color: colors.red, bg: colors.redBg, route: 'SaftyScreenStatusList' },
    { key: 'wir', label: 'WIR', countKey: 'inspections', icon: 'file-search-outline', color: colors.amber, bg: colors.amberBg, route: 'WorkInspectionReports' },
];

// Popup: Quick Actions — Safety Checklist, DPR, DLR, Material Shortage
const QUICK_ACTIONS = [
    { key: 'checklist', label: 'Safety\nChecklist', icon: 'shield-check-outline', color: colors.purple, bg: colors.purpleBg, route: 'SafetyChecklistListPage' },
    { key: 'dpr', label: 'DPR', icon: 'file-document-outline', color: colors.blue, bg: colors.blueLight, route: 'DPRList' },
    { key: 'dlr', label: 'DLR', icon: 'clipboard-text-outline', color: colors.purple, bg: colors.purpleBg, route: 'DLRList' },
    { key: 'shortage', label: 'Material\nShortage', icon: 'package-variant-closed', color: colors.amber, bg: colors.amberBg, route: 'MaterialShortageListingScreen' },
];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Tue, 12 Aug 2026
const formatDate = (d) => `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

const greetingFor = (d) => {
    const h = d.getHours();
    if (h < 12) return 'Good morning,';
    if (h < 17) return 'Good afternoon,';
    return 'Good evening,';
};

/* =====================================================
   ANIMATED STATUS PIE
   Donut-style pie: each slice draws in turn as one
   continuous clockwise sweep. Replays when data changes.
   Needs: npx expo install react-native-svg
   ===================================================== */

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function StatusPie({ size = 112, stroke = 18, segments, centerValue = 0, centerLabel }) {
    const radius = (size - stroke) / 2;
    const circumference = 2 * Math.PI * radius;
    const center = size / 2;

    const visible = segments.filter((seg) => seg.value > 0);
    const total = visible.reduce((sum, seg) => sum + seg.value, 0);

    // Small gap between slices, none when there's only one
    const gap = visible.length > 1 ? 4 : 0;

    const sweep = useRef(new Animated.Value(0)).current;
    const [shownValue, setShownValue] = useState(0);

    // Replay whenever the numbers change (e.g. after the API loads)
    const dataKey = segments.map((seg) => seg.value).join('-');

    useEffect(() => {
        sweep.setValue(0);
        setShownValue(0);

        // Count the centre number up alongside the sweep
        const id = sweep.addListener(({ value }) => setShownValue(Math.round(value * centerValue)));

        const anim = Animated.timing(sweep, {
            toValue: 1,
            duration: 1100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false, // SVG props can't use the native driver
        });

        anim.start();

        return () => {
            anim.stop();
            sweep.removeListener(id);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dataKey, centerValue]);

    let cursor = 0;

    return (
        <View style={{ width: size, height: size }}>
            <Svg width={size} height={size}>
                {/* Track */}
                <Circle
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={colors.border}
                    strokeWidth={stroke}
                    fill="none"
                />

                {total > 0 &&
                    visible.map((seg) => {
                        const startFrac = cursor / total;
                        cursor += seg.value;
                        const endFrac = cursor / total;

                        const length = Math.max((endFrac - startFrac) * circumference - gap, 0.01);

                        // This slice only draws while the sweep is inside its range
                        const dashOffset = sweep.interpolate({
                            inputRange: [startFrac, endFrac],
                            outputRange: [length, 0],
                            extrapolate: 'clamp',
                        });

                        return (
                            <AnimatedCircle
                                key={seg.key}
                                cx={center}
                                cy={center}
                                r={radius}
                                stroke={seg.color}
                                strokeWidth={stroke}
                                fill="none"
                                strokeDasharray={`${length} ${circumference}`}
                                strokeDashoffset={dashOffset}
                                // Start at 12 o'clock, then offset to this slice's position
                                rotation={-90 + startFrac * 360}
                                origin={`${center}, ${center}`}
                            />
                        );
                    })}
            </Svg>

            {/* Percentage above the label, both centred together inside the ring */}
            <View style={styles.pieCenter} pointerEvents="none">
                <View style={[styles.pieStack, { maxWidth: size - stroke * 2 - 6 }]}>
                    <Text
                        style={[styles.pieValue, shownValue >= 100 && styles.pieValueWide]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                    >
                        {shownValue}%
                    </Text>

                    {!!centerLabel && (
                        <Text style={styles.pieLabel} numberOfLines={1}>
                            {centerLabel}
                        </Text>
                    )}
                </View>
            </View>
        </View>
    );
}

function PieLegend({ segments }) {
    const total = segments.reduce((sum, seg) => sum + seg.value, 0);

    return (
        <View style={styles.legend}>
            {segments.map((seg) => {
                const pct = total ? Math.round((seg.value / total) * 100) : 0;

                return (
                    <View key={seg.key} style={styles.legendRow}>
                        <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
                        <Text style={styles.legendLabel}>{seg.label}</Text>
                        <Text style={[styles.legendValue, { color: seg.color }]}>{pct}%</Text>
                    </View>
                );
            })}
        </View>
    );
}

/* =====================================================
   PIECES
   ===================================================== */

function StatItem({ icon, lib = 'ion', value, label, color, bg }) {
    const IconSet = lib === 'mci' ? MaterialCommunityIcons : Ionicons;

    return (
        <View style={styles.statItem}>
            <View style={[styles.statIcon, { backgroundColor: bg }]}>
                <IconSet name={icon} size={17} color={color} />
            </View>

            <View>
                <Text style={[styles.statValue, { color }]}>{value}</Text>
                <Text style={styles.statLabel}>{label}</Text>
            </View>
        </View>
    );
}

function ProjectRow({ project, isLast, onPress }) {
    const status = STATUS_PMO[project.status] ?? DEFAULT_STATUS_PMO;

    return (
        <TouchableOpacity
            style={[styles.projectRow, isLast && styles.projectRowLast]}
            activeOpacity={0.7}
            onPress={onPress}
        >
            <Image source={{ uri: project.image }} style={styles.projectImage} />

            <View style={styles.projectBody}>
                <Text style={styles.projectName} numberOfLines={1}>
                    {project.name}
                </Text>

                <Text style={styles.projectMeta}>
                    {project.code} | {project.towers}
                </Text>

                <View style={styles.projectProgressRow}>
                    <View style={styles.barTrack}>
                        <View
                            style={[
                                styles.barFill,
                                { width: `${project.progress}%`, backgroundColor: colors.blue },
                            ]}
                        />
                    </View>

                    <Text style={styles.projectPercent}>{project.progress}%</Text>
                </View>
            </View>

            <View style={[styles.statusPill, { backgroundColor: status.bg }]}>
                <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
            </View>

            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
    );
}

function ProjectActionsSheet({ project, onClose, onPick }) {
    return (
        <Modal
            visible={!!project}
            transparent
            animationType="slide"
            onRequestClose={onClose}
            statusBarTranslucent
        >
            <TouchableOpacity style={styles.sheetOverlay} activeOpacity={1} onPress={onClose}>
                {/* Inner press is swallowed so taps inside don't close the sheet */}
                <TouchableOpacity style={styles.sheet} activeOpacity={1}>
                    <View style={styles.sheetHandle} />

                    {!!project && (
                        <>
                            {/* Project header */}
                            <View style={styles.sheetHeader}>
                                <Image source={{ uri: project.image }} style={styles.sheetThumb} />

                                <View style={styles.sheetHeaderText}>
                                    <Text style={styles.sheetTitle} numberOfLines={1}>
                                        {project.name}
                                    </Text>
                                    {!!project.code && (
                                        <Text style={styles.sheetMeta}>{project.code}</Text>
                                    )}
                                </View>

                                <TouchableOpacity
                                    onPress={onClose}
                                    activeOpacity={0.7}
                                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                >
                                    <Ionicons name="close" size={22} color={colors.textSecondary} />
                                </TouchableOpacity>
                            </View>

                            {/* Today's Overview */}
                            <View style={styles.sheetCard}>
                                <Text style={styles.sheetSectionTitle}>Today's Overview</Text>

                                <View style={styles.sheetRow}>
                                    {OVERVIEW.map((o) => (
                                        <TouchableOpacity
                                            key={o.key}
                                            style={styles.sheetItem}
                                            activeOpacity={0.7}
                                            onPress={() => onPick(o.route)}
                                        >
                                            <View style={[styles.sheetIcon, { backgroundColor: o.bg }]}>
                                                <MaterialCommunityIcons name={o.icon} size={22} color={o.color} />
                                            </View>

                                            <Text style={styles.sheetCount}>
                                                {project.counts?.[o.countKey] ?? 0}
                                            </Text>
                                            <Text style={styles.sheetOverviewLabel}>{o.label}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>

                            {/* Quick Actions */}
                            <View style={[styles.sheetCard, styles.sheetCardSpaced]}>
                                <Text style={styles.sheetSectionTitle}>Quick Actions</Text>

                                <View style={styles.sheetRow}>
                                    {QUICK_ACTIONS.map((a) => (
                                        <TouchableOpacity
                                            key={a.key}
                                            style={styles.sheetItem}
                                            activeOpacity={0.7}
                                            onPress={() => onPick(a.route)}
                                        >
                                            <View style={[styles.sheetIcon, styles.sheetIconLarge, { backgroundColor: a.bg }]}>
                                                <MaterialCommunityIcons name={a.icon} size={24} color={a.color} />
                                            </View>

                                            <Text style={styles.sheetActionLabel}>{a.label}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </View>
                        </>
                    )}
                </TouchableOpacity>
            </TouchableOpacity>
        </Modal>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function PMODashboardScreen({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => fetchPMODashboard(true));

    // Logged-in user state
    const [userName, setUserName] = useState(route?.params?.user?.name ?? '');
    const [userRole, setUserRole] = useState(
        route?.params?.user?.roles?.[0]
            ? route.params.user.roles[0]
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (c) => c.toUpperCase())
            : 'PMO / Operations Head'
    );
    const [userDesignation, setUserDesignation] = useState(route?.params?.user?.designation ?? '');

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

    // Live PMO Dashboard API state
    const [dashboardData, setDashboardData] = useState(null);
    const [loadingDashboard, setLoadingDashboard] = useState(true);
    const [dashboardError, setDashboardError] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    // Live project data fallback from useProjects
    const { projects: rawProjects, loading: projectsLoading, error: projectsError, refresh: refreshProjects } = useProjects();

    const fetchPMODashboard = useCallback(async (isRefresh = false) => {
        if (isRefresh) {
            setRefreshing(true);
        } else {
            setLoadingDashboard(true);
        }
        setDashboardError(null);

        try {
            // apiFetch adds the token and redirects to Login on 401
            const json = await apiFetch('/api/dashboards/pmo');

            setDashboardData(json.data);

            const apiUser = json.data?.user;
            if (apiUser) {
                if (apiUser.name) setUserName(apiUser.name);
                if (apiUser.designation) setUserDesignation(apiUser.designation);
                if (apiUser.roles?.[0]) {
                    setUserRole(
                        apiUser.roles[0]
                            .replace(/_/g, ' ')
                            .replace(/\b\w/g, (c) => c.toUpperCase())
                    );
                }
            }
        } catch (err) {
            if (err?.status === 401) return;
            console.warn('[DashboardPMO] fetchPMODashboard error:', err);
            setDashboardError(err.message ?? 'Failed to load PMO dashboard.');
        } finally {
            setLoadingDashboard(false);
            setRefreshing(false);
        }
    }, [navigation]);

    useEffect(() => {
        fetchPMODashboard();
    }, [fetchPMODashboard]);

    const rawApiProjects = dashboardData?.projects;
    const PROJECTS = useMemo(() => {
        if (Array.isArray(rawApiProjects) && rawApiProjects.length > 0) {
            return rawApiProjects.map(mapProjectPMO);
        }
        return rawProjects.map(mapProjectPMO);
    }, [rawApiProjects, rawProjects]);

    // Project whose action popup is open; null when closed.
    const [activeProject, setActiveProject] = useState(null);

    // Today's Overview counts for the opened project: GET /api/towers/overview
    useEffect(() => {
        if (!activeProject?.id) return;
        let isMounted = true;
        (async () => {
            try {
                const counts = await fetchTowerOverview(activeProject.id);
                if (counts && isMounted) {
                    setActiveProject((prev) => {
                        if (!prev || String(prev.id) !== String(activeProject.id)) return prev;
                        return { ...prev, counts };
                    });
                }
            } catch (err) {
                if (err?.status !== 401) console.warn('[DashboardPMO] tower overview error:', err);
            }
        })();
        return () => { isMounted = false; };
    }, [activeProject?.id]);

    // Side drawer
    const [menuVisible, setMenuVisible] = useState(false);

    const openFromSheet = (route) => {
        const project = activeProject;
        setActiveProject(null);
        // Screens opened further on (Create Task, or back to the list) read the saved project, not these params
        setSelectedProject({ id: String(project.id), name: project.name, code: project.code });
        navigation?.navigate?.(route, { project, site: project });
    };

    const today = new Date();

    // Rankings are for the last completed month, e.g. "Aug-2026"
    const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const performanceMonth = `${MONTHS[lastMonth.getMonth()]}-${lastMonth.getFullYear()}`;

    // Derive portfolio stats dynamically from API summary or live projects
    const summary = dashboardData?.summary;
    const onTrack = summary?.on_track ?? PROJECTS.filter((p) => p.status === 'on_track').length;
    const atRisk = summary?.at_risk ?? PROJECTS.filter((p) => p.status === 'at_risk').length;
    const delayed = summary?.delayed ?? PROJECTS.filter((p) => p.status === 'delayed').length;
    const total = summary?.total_projects ?? PROJECTS.length;
    const progress = summary?.on_track_pct !== undefined
        ? Math.round(summary.on_track_pct)
        : (total > 0 ? Math.round((onTrack / total) * 100) : 0);

    const stats = { progress, total, onTrack, atRisk, delayed };

    const pieSegments = [
        { key: 'on_track', label: 'On Track', value: onTrack, color: colors.green },
        { key: 'at_risk', label: 'At Risk', value: atRisk, color: colors.amber },
        { key: 'delayed', label: 'Delayed', value: delayed, color: colors.red },
    ];

    const isProjectsLoading = loadingDashboard && PROJECTS.length === 0;
    const effectiveError = dashboardError || projectsError;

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

                <TouchableOpacity
                    style={styles.bellWrap}
                    activeOpacity={0.7}
                    onPress={() => navigation?.navigate?.('Notifications')}
                >
                    <Ionicons name="notifications-outline" size={24} color={colors.textPrimary} />

                    <View style={styles.bellBadge}>
                        <Text style={styles.bellBadgeText}>8</Text>
                    </View>
                </TouchableOpacity>
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => fetchPMODashboard(true)}
                        colors={[colors.blue]}
                        tintColor={colors.blue}
                    />
                }
            >
                {/* Greeting */}
                <View style={styles.greetingRow}>
                    <View style={styles.greetingText}>
                        <Text style={styles.greetingSmall}>{greetingFor(today)}</Text>
                        <Text style={styles.greetingName}>{userName || 'User'}</Text>
                        <Text style={styles.greetingRole}>{userRole || 'PMO / Operations Head'}</Text>
                    </View>

                    <View style={styles.dateChip}>
                        <Ionicons name="calendar-outline" size={15} color={colors.textSecondary} />
                        <Text style={styles.dateChipText}>{formatDate(today)}</Text>
                    </View>
                </View>

                {/* Portfolio progress */}
                <View style={[styles.card, shadow]}>
                    <View style={styles.portfolioTop}>
                        <StatusPie
                            segments={pieSegments}
                            centerValue={stats.progress}
                            centerLabel="On Track"
                        />

                        <View style={styles.portfolioRight}>
                            <Text style={styles.portfolioTitle}>Portfolio Progress</Text>
                            <Text style={styles.portfolioSubtitle}>
                                Status split across {stats.total} {stats.total === 1 ? 'project' : 'projects'}
                            </Text>

                            <PieLegend segments={pieSegments} />
                        </View>
                    </View>

                    <View style={styles.statsRow}>
                        <StatItem
                            icon="office-building-outline"
                            lib="mci"
                            value={stats.total}
                            label="Total Projects"
                            color={colors.blue}
                            bg={colors.blueLight}
                        />
                        <StatItem
                            icon="checkmark-circle-outline"
                            value={stats.onTrack}
                            label="On Track"
                            color={colors.green}
                            bg={colors.greenBg}
                        />
                        <StatItem
                            icon="warning-outline"
                            value={stats.atRisk}
                            label="At Risk"
                            color={colors.amber}
                            bg={colors.amberBg}
                        />
                        <StatItem
                            icon="time-outline"
                            value={stats.delayed}
                            label="Delayed"
                            color={colors.red}
                            bg={colors.redBg}
                        />
                    </View>
                </View>

                {/* Projects overview */}
                <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>Projects Overview</Text>

                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={() => navigation?.navigate?.('MySites')}
                    >
                        <Text style={styles.viewAll}>View All</Text>
                    </TouchableOpacity>
                </View>

                <View style={[styles.card, styles.projectsCard, shadow]}>
                    {isProjectsLoading && (
                        <View style={styles.centeredBox}>
                            <ActivityIndicator size="large" color={colors.blue} />
                            <Text style={styles.loadingText}>Loading projects…</Text>
                        </View>
                    )}

                    {!isProjectsLoading && effectiveError && PROJECTS.length === 0 && (
                        <View style={styles.centeredBox}>
                            <Ionicons name="cloud-offline-outline" size={28} color={colors.red} />
                            <Text style={styles.loadingText}>{effectiveError}</Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => fetchPMODashboard(false)} activeOpacity={0.7}>
                                <Text style={styles.retryText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {!isProjectsLoading && !effectiveError && PROJECTS.length === 0 && (
                        <View style={styles.centeredBox}>
                            <Text style={styles.loadingText}>No projects found.</Text>
                        </View>
                    )}

                    {!isProjectsLoading && !effectiveError && PROJECTS.map((p, i) => (
                        <ProjectRow
                            key={p.id}
                            project={p}
                            isLast={i === PROJECTS.length - 1}
                            onPress={() => setActiveProject(p)}
                        />
                    ))}
                </View>

                {/* Rankers — one box */}
                <PerformersCard
                    title={`Rankers - ${performanceMonth}`}
                    topData={SAMPLE_TOP_PERFORMERS}
                    bottomData={SAMPLE_BOTTOM_PERFORMERS}
                    style={{ marginTop: 24 }}
                />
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
                    // "Home" in the menu means this dashboard for a PMO user.
                    if (screen === 'Dashboard' || screen === 'DashboardPMO') return;
                    navigation?.navigate?.(screen);
                }}
            />

            {/* Bottom Navigation — shared component */}
            <BottomTabBar active="Home" homeRoute="DashboardPMO" onNavigate={(route) => navigation?.navigate?.(route)} />

            <ProjectActionsSheet
                project={activeProject}
                onClose={() => setActiveProject(null)}
                onPick={openFromSheet}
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

    /* Cards */
    card: {
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 18,
        padding: 16,
        borderWidth: 1,
        borderColor: colors.border,
    },

    /* Portfolio */
    portfolioTop: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    portfolioRight: {
        flex: 1,
        marginLeft: 18,
    },

    portfolioTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    portfolioSubtitle: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 2,
    },

    /* Pie */
    pieCenter: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },

    // Holds the percentage and label as one block, centred in the ring.
    pieStack: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    pieValue: {
        fontSize: 20,
        lineHeight: 22,
        fontWeight: '800',
        color: colors.textPrimary,
        textAlign: 'center',
        includeFontPadding: false, // Android: removes the extra top/bottom space
    },

    pieValueWide: {
        fontSize: 18, // "100%" is one digit wider
        lineHeight: 20,
    },

    pieLabel: {
        fontSize: 10,
        lineHeight: 12,
        fontWeight: '600',
        color: colors.textSecondary,
        textAlign: 'center',
        marginTop: 2,
        includeFontPadding: false,
    },

    legend: {
        marginTop: 10,
    },

    legendRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 3,
    },

    legendDot: {
        width: 9,
        height: 9,
        borderRadius: 5,
        marginRight: 8,
    },

    legendLabel: {
        flex: 1,
        fontSize: 12.5,
        color: colors.textPrimary,
    },

    legendValue: {
        fontSize: 12.5,
        fontWeight: '800',
    },

    /* Stats row */
    statsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 18,
        paddingTop: 14,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    statItem: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    statIcon: {
        width: 30,
        height: 30,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 6,
    },

    statValue: {
        fontSize: 16,
        fontWeight: '800',
    },

    statLabel: {
        fontSize: 9.5,
        color: colors.textSecondary,
    },

    /* Section header */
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

    viewAll: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
    },

    /* Projects */
    projectsCard: {
        marginTop: 12,
        paddingVertical: 4,
    },

    projectRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    projectRowLast: {
        borderBottomWidth: 0,
    },

    projectImage: {
        width: 52,
        height: 52,
        borderRadius: 8,
        backgroundColor: colors.border,
        marginRight: 12,
    },

    projectBody: {
        flex: 1,
        marginRight: 10,
    },

    projectName: {
        fontSize: 14,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    projectMeta: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 3,
    },

    projectProgressRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8,
    },

    projectPercent: {
        marginLeft: 8,
        fontSize: 13,
        fontWeight: '800',
        color: colors.blue,
    },

    barTrack: {
        flex: 1,
        height: 6,
        borderRadius: 4,
        backgroundColor: colors.blueLight,
        overflow: 'hidden',
    },

    barFill: {
        height: '100%',
        borderRadius: 4,
    },

    statusPill: {
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 6,
        marginRight: 4,
    },

    statusText: {
        fontSize: 11,
        fontWeight: '700',
    },

    /* Project actions popup */
    sheetOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.45)',
        justifyContent: 'flex-end',
    },

    sheet: {
        backgroundColor: colors.bg,
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 28,
    },

    sheetHandle: {
        alignSelf: 'center',
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: colors.border,
        marginBottom: 14,
    },

    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 4,
        marginBottom: 14,
    },

    sheetThumb: {
        width: 44,
        height: 44,
        borderRadius: 8,
        backgroundColor: colors.border,
        marginRight: 12,
    },

    sheetHeaderText: {
        flex: 1,
        marginRight: 10,
    },

    sheetTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    sheetMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 3,
    },

    sheetCard: {
        backgroundColor: colors.white,
        borderRadius: 18,
        paddingHorizontal: 12,
        paddingVertical: 18,
        elevation: 3,
        shadowColor: '#000',
        shadowOpacity: 0.06,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
    },

    sheetSectionTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
        marginLeft: 6,
        marginBottom: 14,
    },

    sheetCardSpaced: {
        marginTop: 14,
    },

    sheetRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },

    sheetItem: {
        flex: 1,
        alignItems: 'center',
    },

    sheetIcon: {
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },

    sheetIconLarge: {
        width: 52,
        height: 52,
        borderRadius: 26,
    },

    sheetCount: {
        fontSize: 18,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 8,
    },

    sheetOverviewLabel: {
        fontSize: 11,
        color: colors.textSecondary,
        textAlign: 'center',
        marginTop: 3,
        lineHeight: 14,
    },

    sheetActionLabel: {
        fontSize: 11.5,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'center',
        marginTop: 8,
        lineHeight: 15,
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