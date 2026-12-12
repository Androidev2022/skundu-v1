import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    Platform,
    Pressable,
    RefreshControl,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';
import { getPrimaryRole, ROLES } from '../auth/roles';

/* -------------------------------------------------------------------------- */
/*  Layout constants                                                           */
/* -------------------------------------------------------------------------- */

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;

/* -------------------------------------------------------------------------- */
/*  Theme                                                                      */
/* -------------------------------------------------------------------------- */

// Navy app bar + status bar, same as My Tasks, Dashboard and DPR.
const HEADER_BG = colors?.navy ?? '#16296B';

const COLORS = {
    primary: '#1A56DB',
    primarySoft: '#EEF3FF',
    screen: '#F5F6F8',
    card: '#FFFFFF',
    border: '#E5E7EB',
    title: '#111827',
    body: '#4B5563',
    muted: '#9CA3AF',
    pendingBar: '#F59E0B',
    pendingBg: '#FEF3C7',
    pendingText: '#B45309',
    approvedBar: '#22C55E',
    approvedBg: '#DCFCE7',
    approvedText: '#15803D',
    rejectedBar: '#EF4444',
    rejectedBg: '#FEE2E2',
    rejectedText: '#DC2626',
};

const STATUS_STYLES = {
    pending:     { label: 'PENDING',     bar: COLORS.pendingBar,  bg: COLORS.pendingBg,  text: COLORS.pendingText },
    passed:      { label: 'PASSED',      bar: COLORS.approvedBar, bg: COLORS.approvedBg, text: COLORS.approvedText },
    approved:    { label: 'APPROVED',    bar: COLORS.approvedBar, bg: COLORS.approvedBg, text: COLORS.approvedText },
    rejected:    { label: 'REJECTED',    bar: COLORS.rejectedBar, bg: COLORS.rejectedBg, text: COLORS.rejectedText },
    failed:      { label: 'FAILED',      bar: COLORS.rejectedBar, bg: COLORS.rejectedBg, text: COLORS.rejectedText },
    conditional: { label: 'CONDITIONAL', bar: COLORS.pendingBar,  bg: COLORS.pendingBg,  text: COLORS.pendingText },
};

/* -------------------------------------------------------------------------- */
/*  API                                                                        */
/* -------------------------------------------------------------------------- */

import { BASE_URL } from '../config';

/** Fetch all WIRs from the API with auth. */
async function fetchWIRs({ page = 1, perPage = 100, search = '', sort = '', towerId = '' } = {}) {
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

    const params = new URLSearchParams({ per_page: String(perPage), page: String(page) });
    if (search) params.append('search', search);
    if (sort) params.append('sort', sort);
    if (towerId && towerId !== 'ALL') params.append('tower_id', String(towerId));

    const res = await fetch(`${BASE_URL}/api/wirs?${params.toString()}`, {
        method: 'GET',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `${tokenType} ${token}`,
        },
    });

    const json = await res.json().catch(() => ({}));

    if (!res.ok || json?.success === false) {
        throw new Error(json?.message ?? `Failed to load WIRs (Status ${res.status}).`);
    }

    // Resolve to a flat array regardless of response shape:
    //   { data: { items: [...] } }  →  json.data.items
    //   { data: [...] }             →  json.data
    //   { items: [...] }            →  json.items
    //   [...]                       →  json
    const resolved =
        json?.data?.items ??
        (Array.isArray(json?.data) ? json.data : null) ??
        json?.items ??
        (Array.isArray(json) ? json : []);

    return Array.isArray(resolved) ? resolved : [];
}

/** Map one API WIR item to the shape this screen uses. */
function mapItem(item) {
    const towerObj = item.tower && typeof item.tower === 'object' ? item.tower : null;
    const projectObj = item.project && typeof item.project === 'object' ? item.project : null;

    return {
        id: item.wir_number ?? (item.id ? `WIR-${String(item.id).padStart(4, '0')}` : '—'),
        rawId: item.id,
        title: item.title || '',
        status: String(item.status ?? 'pending').toLowerCase(),
        date: item.date ?? (item.created_at ? item.created_at.split('T')[0] : '—'),
        raisedBy: item.inspector?.name ?? item.raised_by ?? 'Unknown',
        type: item.inspection_type_label ?? (item.inspection_type ? item.inspection_type.replace(/_/g, ' ') : (item.items?.[0]?.description ?? 'Work Inspection')),
        towerId: item.tower_id != null ? String(item.tower_id) : (towerObj?.id != null ? String(towerObj.id) : null),
        tower: towerObj?.name ?? (typeof item.tower === 'string' ? item.tower : ''),
        project: projectObj?.name ?? (typeof item.project === 'string' ? item.project : ''),
        projectId: item.project_id ?? projectObj?.id,
        reportUrl: item.report_url ?? null,
        reportPath: item.report_path ?? null,
        items: item.items ?? [],
        itemSummary: item.item_summary ?? null,
        raw: item,
    };
}

/* -------------------------------------------------------------------------- */
/*  Towers list                                                                */
/* -------------------------------------------------------------------------- */


import { getSelectedProject } from '../utils/projectHelper';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

/** Fetch all towers from the API filtered by project ID. */
async function fetchTowersApi(projectId) {
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

    const url = projectId
        ? `${BASE_URL}/api/towers?project_id=${projectId}&per_page=100`
        : `${BASE_URL}/api/towers?per_page=100`;

    const res = await fetch(url, {
        method: 'GET',
        headers: {
            Accept: 'application/json',
            Authorization: `${tokenType} ${token}`,
        },
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.message || 'Failed to fetch towers');

    const rawList = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.data?.data)
                ? json.data.data
                : Array.isArray(json)
                    ? json
                    : [];

    // Keep only this project's towers — never fall back to other projects' towers.
    let filtered = rawList;
    if (projectId) {
        const pIdStr = String(projectId).trim();
        filtered = rawList.filter((t) => {
            const tProjId = t.project_id ?? t.projectId ?? t.project?.id;
            return tProjId == null || String(tProjId).trim() === pIdStr;
        });
    }

    const apiTowers = filtered.map((t) => ({
        id: String(t.id),
        name: t.name || t.code || `Tower #${t.id}`,
        meta: t.code ? `Code: ${t.code}` : (t.system_type ? `Type: ${t.system_type}` : ''),
        raw: t,
    }));

    return apiTowers;
}

const SITE = { name: 'Greenfield Business Park', siteId: 'ST-012' };

/** Shape the logged-in user for the side menu header. */
function toMenuUser(user) {
    if (!user) return {};
    const firstRole = Array.isArray(user.roles) ? user.roles[0] : user.role;
    const roleName = typeof firstRole === 'string' ? firstRole : firstRole?.name || '';
    return {
        name: user.name || '',
        designation:
            user.designation ||
            roleName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    };
}

/* -------------------------------------------------------------------------- */
/*  Small icon primitives (no extra package needed)                            */
/* -------------------------------------------------------------------------- */

const MenuIcon = ({ color = COLORS.title }) => (
    <View style={styles.iconBox}>
        {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.menuBar, { backgroundColor: color }]} />
        ))}
    </View>
);

const ChevronDown = ({ color = COLORS.body }) => (
    <View style={[styles.chevron, { borderColor: color }]} />
);

const CloseIcon = ({ color = COLORS.muted, size = 15, thickness = 1.8 }) => (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ position: 'absolute', width: size, height: thickness, borderRadius: thickness, backgroundColor: color, transform: [{ rotate: '45deg' }] }} />
        <View style={{ position: 'absolute', width: size, height: thickness, borderRadius: thickness, backgroundColor: color, transform: [{ rotate: '-45deg' }] }} />
    </View>
);

const RadioIcon = ({ selected }) => (
    <View style={[styles.radioOuter, selected && { borderColor: COLORS.primary }]}>
        {selected && <View style={styles.radioInner} />}
    </View>
);

const PlusIcon = ({ color = '#FFFFFF', size = 16, thickness = 2 }) => (
    <View style={{ width: size, height: size, justifyContent: 'center', alignItems: 'center' }}>
        <View style={{ position: 'absolute', width: size, height: thickness, borderRadius: thickness, backgroundColor: color }} />
        <View style={{ position: 'absolute', width: thickness, height: size, borderRadius: thickness, backgroundColor: color }} />
    </View>
);

const TowerThumb = () => (
    <View style={styles.thumb}>
        <View style={[styles.thumbTower, { height: 22 }]} />
        <View style={[styles.thumbTower, { height: 30 }]} />
        <View style={[styles.thumbTower, { height: 16 }]} />
    </View>
);

/* -------------------------------------------------------------------------- */
/*  Tower picker popup                                                         */
/* -------------------------------------------------------------------------- */

const hit = { top: 10, bottom: 10, left: 10, right: 10 };

const TowerPickerModal = ({ visible, towers, selected, onSelect, onClose }) => (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.dialogOverlay} onPress={onClose}>
            <Pressable style={styles.dialog} onPress={() => { }}>
                <View style={styles.dialogHeader}>
                    <Text style={styles.dialogTitle}>Select Tower</Text>
                    <TouchableOpacity onPress={onClose} activeOpacity={0.7} hitSlop={hit}>
                        <CloseIcon />
                    </TouchableOpacity>
                </View>

                <ScrollView
                    style={styles.dialogList}
                    contentContainerStyle={styles.dialogListContent}
                    showsVerticalScrollIndicator={false}
                    bounces={false}
                >
                    {towers.map((tower) => {
                        const isSelected = tower.id === selected?.id;
                        return (
                            <TouchableOpacity
                                key={tower.id}
                                style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                activeOpacity={0.7}
                                onPress={() => onSelect(tower)}
                            >
                                <View style={styles.dialogRowText}>
                                    <Text
                                        style={[styles.dialogRowTitle, isSelected && { color: COLORS.primary }]}
                                        numberOfLines={1}
                                    >
                                        {tower.name}
                                    </Text>
                                    {!!tower.meta && (
                                        <Text style={styles.dialogRowMeta} numberOfLines={1}>
                                            {tower.meta}
                                        </Text>
                                    )}
                                </View>
                                <RadioIcon selected={isSelected} />
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </Pressable>
        </Pressable>
    </Modal>
);

/* -------------------------------------------------------------------------- */
/*  Screen                                                                     */
/* -------------------------------------------------------------------------- */

const WorkInspectionReport = ({ navigation, route }) => {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => onRefresh());

    const [reports, setReports] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refreshing, setRefreshing] = useState(false);
    const [activeTab, setActiveTab] = useState('all');
    const [currentProject, setCurrentProject] = useState(null);

    /* Tower selection */
    const [towers, setTowers] = useState([]);
    const [selectedTower, setSelectedTower] = useState(null);
    const [showTowerModal, setShowTowerModal] = useState(false);

    const handleSelectTower = (tower) => {
        setSelectedTower(tower);
        setShowTowerModal(false);
        // Tower filtering is done client-side below via useMemo
    };

    /* ── Data fetching ────────────────────────────────────────────────────── */

    const loadReports = useCallback(async (isRefresh = false) => {
        if (isRefresh) {
            setRefreshing(true);
        } else {
            setLoading(true);
            setError(null);
        }

        try {
            const selectedProj = await getSelectedProject(route?.params);
            if (selectedProj) setCurrentProject(selectedProj);
            const projId = selectedProj?.id;

            const [raw, liveTowers] = await Promise.all([
                fetchWIRs({ perPage: 50, page: 1 }),
                fetchTowersApi(projId).catch(() => null),
            ]);
            const allItems = Array.isArray(raw) ? raw.map(mapItem) : [];
            // Only this project's WIRs
            const items = projId
                ? allItems.filter((r) => r.projectId == null || String(r.projectId) === String(projId))
                : allItems;
            setReports(items);

            const projectTowers = Array.isArray(liveTowers) ? liveTowers : [];
            setTowers(projectTowers);
            // Keep the current tower if it belongs to this project, else default to its first tower
            setSelectedTower((current) =>
                projectTowers.find((t) => t.id === current?.id) ?? projectTowers[0] ?? null
            );
            setError(null);
        } catch (err) {
            console.warn('[WorkInspectionReports] fetch error:', err);
            setError(err?.message ?? 'Something went wrong.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [route?.params]);

    const [userRole, setUserRole] = useState(null);

    // Side drawer + logged-in user shown in it
    const [menuVisible, setMenuVisible] = useState(false);
    const [menuUser, setMenuUser] = useState({});

    useEffect(() => {
        (async () => {
            try {
                const raw = await SecureStore.getItemAsync('auth_user');
                if (raw) {
                    const user = JSON.parse(raw);
                    setUserRole(getPrimaryRole(user));
                    setMenuUser(toMenuUser(user));
                }
            } catch (_) {}
        })();
    }, []);

    const isPcOrPmo = userRole === ROLES.PC || userRole === ROLES.PMO;
    const canCreateWIR = !isPcOrPmo;

    useEffect(() => { loadReports(); }, [loadReports]);

    const onRefresh = useCallback(() => loadReports(true), [loadReports]);

    /* ── Derived data ─────────────────────────────────────────────────────── */

    /** Filter by selected tower (rows with no tower info are kept). */
    const towerReports = useMemo(() => {
        if (!selectedTower) return reports;
        const wantedName = String(selectedTower.name).toLowerCase();
        const wantedId = String(selectedTower.id).toLowerCase();
        return reports.filter((r) => {
            const id = r.towerId ? String(r.towerId).toLowerCase() : '';
            const name = r.tower ? String(r.tower).toLowerCase() : '';
            if (!id && !name) return true;
            return id === wantedId || name === wantedName || (name && wantedName && (name.includes(wantedName) || wantedName.includes(name)));
        });
    }, [reports, selectedTower]);

    const counts = useMemo(() => ({
        all: towerReports.length,
        pending: towerReports.filter((r) => r.status === 'pending' || r.status === 'conditional').length,
        approved: towerReports.filter((r) => r.status === 'approved' || r.status === 'passed').length,
        rejected: towerReports.filter((r) => r.status === 'rejected' || r.status === 'failed').length,
    }), [towerReports]);

    const tabs = [
        { key: 'all', label: 'All' },
        { key: 'pending', label: 'Pending' },
        { key: 'approved', label: 'Approved' },
        { key: 'rejected', label: 'Rejected' },
    ];

    const data = useMemo(() => {
        if (activeTab === 'all') return towerReports;
        if (activeTab === 'pending') return towerReports.filter((r) => r.status === 'pending' || r.status === 'conditional');
        if (activeTab === 'approved') return towerReports.filter((r) => r.status === 'approved' || r.status === 'passed');
        if (activeTab === 'rejected') return towerReports.filter((r) => r.status === 'rejected' || r.status === 'failed');
        return towerReports;
    }, [towerReports, activeTab]);

    /* ── Navigation helpers ───────────────────────────────────────────────── */

    const openReport = (report) =>
        navigation?.navigate?.('WorkInspectionReportDetails', {
            ...report,
            wir: report.raw || report,
            id: report.rawId || report.id,
            wir_number: report.id,
            site: report.project || `${SITE.name} (${SITE.siteId})`,
            tower: report.tower || selectedTower?.name,
            inspectionType: report.type,
            inspectionDate: report.date,
            report_url: report.reportUrl,
            reportUrl: report.reportUrl,
        });

    const openCreateWIR = () =>
        navigation?.navigate?.('CreateNewWorkInspectionReport', {
            project: currentProject,
            selectedProject: currentProject,
            projectId: currentProject?.id,
            site: currentProject?.name ?? `${SITE.name} (${SITE.siteId})`,
            tower: selectedTower?.name,
            towerId: selectedTower?.id,
            towerList: towers,
        });

    /* ── Render helpers ───────────────────────────────────────────────────── */

    const renderCard = ({ item }) => {
        const st = STATUS_STYLES[item.status] ?? STATUS_STYLES.pending;
        const towerAndProject = [item.tower, item.project].filter(Boolean).join(' • ');

        return (
            <TouchableOpacity activeOpacity={0.85} style={styles.card} onPress={() => openReport(item)}>
                <View style={[styles.cardStrip, { backgroundColor: st.bar }]} />
                <View style={styles.cardBody}>
                    <View style={styles.cardTop}>
                        <Text style={styles.cardId}>{item.id}</Text>
                        <View style={[styles.badge, { backgroundColor: st.bg }]}>
                            <Text style={[styles.badgeText, { color: st.text }]}>{st.label}</Text>
                        </View>
                    </View>

                    <Text style={[styles.cardTitle, !item.title && styles.cardTitleEmpty]} numberOfLines={1}>
                        {item.title || 'Untitled'}
                    </Text>

                    {!!towerAndProject && (
                        <Text style={styles.cardLocation} numberOfLines={1}>
                            {towerAndProject}
                        </Text>
                    )}

                    <View style={styles.cardMetaRow}>
                        <Text style={styles.cardMeta}>Date: {item.date}</Text>
                        <Text style={styles.cardMeta}>Type: {item.type}</Text>
                    </View>

                    <View style={styles.cardBottomRow}>
                        {item.itemSummary && (
                            <View style={styles.summaryBadge}>
                                <Text style={styles.summaryBadgeText}>
                                    Pass: {item.itemSummary.pass ?? 0} | Fail: {item.itemSummary.fail ?? 0}
                                </Text>
                            </View>
                        )}
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    const ListHeader = (
        <View>
            {/* Tower selector */}
            <TouchableOpacity
                activeOpacity={0.85}
                style={styles.towerCard}
                onPress={() => setShowTowerModal(true)}
            >
                <TowerThumb />
                <View style={styles.towerText}>
                    <Text style={styles.towerLabel}>Tower</Text>
                    <Text style={styles.towerName} numberOfLines={1}>
                        {selectedTower ? selectedTower.name : 'No towers in this project'}
                    </Text>
                    {!!selectedTower?.meta && (
                        <Text style={styles.towerMeta} numberOfLines={1}>{selectedTower.meta}</Text>
                    )}
                </View>
                <ChevronDown />
            </TouchableOpacity>

            {/* Tab bar */}
            <View style={styles.tabRow}>
                {tabs.map((tab) => {
                    const isActive = activeTab === tab.key;
                    return (
                        <TouchableOpacity
                            key={tab.key}
                            style={styles.tab}
                            activeOpacity={0.7}
                            onPress={() => setActiveTab(tab.key)}
                        >
                            <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                                {tab.label} ({counts[tab.key]})
                            </Text>
                            <View style={[styles.tabUnderline, isActive && styles.tabUnderlineActive]} />
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );

    /* ── Shared navy header ───────────────────────────────────────────────── */

    const Header = (
        <>
            {/* Light icons on the navy bar. On Android the bar is drawn under
                the translucent status bar, so the navy fills it too. */}
            <StatusBar
                barStyle="light-content"
                backgroundColor="transparent"
                translucent={Platform.OS === 'android'}
            />

            <View style={styles.appBar}>
                <TouchableOpacity hitSlop={hit} activeOpacity={0.7} onPress={() => setMenuVisible(true)}>
                    <MenuIcon color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.appTitle}>Work Inspection Reports</Text>
                <View style={styles.appBarSpacer} />
            </View>
        </>
    );

    const SideDrawer = (
        <SideMenu
            visible={menuVisible}
            onClose={() => setMenuVisible(false)}
            active=""
            user={menuUser}
            onNavigate={(screen) => navigation?.navigate?.(screen)}
        />
    );

    /* ── Full-screen loading on first fetch ──────────────────────────────── */
    if (loading) {
        return (
            <SafeAreaView style={styles.safe}>
                {Header}

                <View style={[styles.body, styles.centered]}>
                    <ActivityIndicator size="large" color={COLORS.primary} />
                    <Text style={[styles.emptyText, { marginTop: 12 }]}>Loading reports…</Text>
                </View>

                {SideDrawer}
            </SafeAreaView>
        );
    }

    /* ── Main render ──────────────────────────────────────────────────────── */

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {Header}

            <FlatList
                style={styles.body}
                data={data}
                keyExtractor={(item, index) => String(item.rawId ?? item.id ?? index)}
                renderItem={renderCard}
                ListHeaderComponent={ListHeader}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        colors={[COLORS.primary]}
                    />
                }
                ListEmptyComponent={
                    error ? (
                        /* ── Error state ── */
                        <View style={styles.empty}>
                            <Text style={styles.emptyTitle}>Failed to load reports</Text>
                            <Text style={styles.emptyText}>{error}</Text>
                            <TouchableOpacity
                                style={styles.retryBtn}
                                activeOpacity={0.8}
                                onPress={() => loadReports()}
                            >
                                <Text style={styles.retryText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        /* ── Empty state ── */
                        <View style={styles.empty}>
                            <Text style={styles.emptyTitle}>No reports here yet</Text>
                            <Text style={styles.emptyText}>
                                {canCreateWIR
                                    ? 'Change the tower or tab, or create a new WIR to get started.'
                                    : 'Change the tower or tab to get started.'}
                            </Text>
                        </View>
                    )
                }
            />

            {/* Primary action */}
            {canCreateWIR && (
                <View style={styles.ctaWrap}>
                    <TouchableOpacity activeOpacity={0.9} style={styles.cta} onPress={openCreateWIR}>
                        <PlusIcon />
                        <Text style={styles.ctaText}>Create New WIR</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* Tower picker popup */}
            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                onSelect={handleSelectTower}
                onClose={() => setShowTowerModal(false)}
            />

            {/* Side menu */}
            {SideDrawer}

            {/* Bottom navigation */}
            <BottomTabBar
                active="Projects"
                onNavigate={(route) => navigation?.navigate?.(route)}
            />
        </SafeAreaView>
    );
};

/* -------------------------------------------------------------------------- */
/*  Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
    // Navy, so the iOS notch area above the bar matches it.
    safe: { flex: 1, backgroundColor: HEADER_BG },

    // Everything below the bar keeps the light page background.
    body: { flex: 1, backgroundColor: COLORS.screen },
    centered: { alignItems: 'center', justifyContent: 'center' },

    /* App bar */
    appBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: STATUS_BAR_HEIGHT + 14,
        paddingBottom: 16,
        backgroundColor: HEADER_BG,
    },
    appTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
    appBarSpacer: { width: 20 },

    listContent: { paddingHorizontal: 16, paddingBottom: 24 },

    /* Tower card */
    towerCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        padding: 12,
        marginTop: 12,
    },
    towerText: { flex: 1, marginLeft: 12 },
    towerLabel: { fontSize: 11, fontWeight: '600', color: COLORS.muted, marginBottom: 2 },
    towerName: { fontSize: 15, fontWeight: '700', color: COLORS.title },
    towerMeta: { fontSize: 12.5, color: COLORS.body, marginTop: 3 },

    thumb: {
        width: 46, height: 46, borderRadius: 8,
        backgroundColor: '#DCE3EC',
        flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 7,
    },
    thumbTower: { width: 7, marginHorizontal: 1.5, borderRadius: 1, backgroundColor: '#8FA3B8' },

    /* Tabs */
    tabRow: {
        flexDirection: 'row', marginTop: 16, marginBottom: 4,
        borderBottomWidth: 1, borderBottomColor: COLORS.border,
    },
    tab: { flex: 1, alignItems: 'center' },
    tabText: { fontSize: 13, color: COLORS.body, paddingBottom: 9 },
    tabTextActive: { color: COLORS.primary, fontWeight: '700' },
    tabUnderline: { height: 2.5, width: '80%', backgroundColor: 'transparent', borderRadius: 2 },
    tabUnderlineActive: { backgroundColor: COLORS.primary },

    /* Report card */
    card: {
        flexDirection: 'row',
        backgroundColor: COLORS.card,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: COLORS.border,
        marginTop: 12,
        overflow: 'hidden',
    },
    cardStrip: { width: 4 },
    cardBody: { flex: 1, padding: 13 },
    cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    cardId: { fontSize: 14, fontWeight: '700', color: COLORS.title },
    badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 5 },
    badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
    cardTitle: { fontSize: 14, fontWeight: '700', color: COLORS.title, marginTop: 5 },
    cardTitleEmpty: { fontWeight: '500', fontStyle: 'italic', color: '#9CA3AF' },
    cardLocation: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
    cardMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 7 },
    cardBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 },
    cardMeta: { fontSize: 12, color: COLORS.body },
    summaryBadge: {
        backgroundColor: '#F3F4F6',
        paddingHorizontal: 7,
        paddingVertical: 2.5,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: '#E5E7EB',
    },
    summaryBadgeText: { fontSize: 10.5, fontWeight: '700', color: COLORS.body },

    /* Empty / Error state */
    empty: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
    emptyTitle: { fontSize: 15, fontWeight: '600', color: COLORS.title },
    emptyText: { fontSize: 13, color: COLORS.body, marginTop: 6, textAlign: 'center' },
    retryBtn: {
        marginTop: 16, paddingHorizontal: 24, paddingVertical: 10,
        backgroundColor: COLORS.primary, borderRadius: 10,
    },
    retryText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },

    /* CTA */
    ctaWrap: { paddingHorizontal: 16, paddingBottom: 10, backgroundColor: COLORS.screen },
    cta: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        height: 50, borderRadius: 10, backgroundColor: COLORS.primary,
    },
    ctaText: { color: '#FFFFFF', fontSize: 15.5, fontWeight: '700', marginLeft: 9 },

    /* Tower popup */
    dialogOverlay: {
        flex: 1, backgroundColor: 'rgba(0,0,0,0.45)',
        alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28,
    },
    dialog: { width: '100%', maxHeight: '65%', backgroundColor: COLORS.card, borderRadius: 16, overflow: 'hidden' },
    dialogHeader: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12,
        borderBottomWidth: 1, borderBottomColor: COLORS.border,
    },
    dialogTitle: { fontSize: 15.5, fontWeight: '700', color: COLORS.title },
    dialogList: { paddingHorizontal: 16 },
    dialogListContent: { paddingBottom: 16 },
    dialogRow: {
        flexDirection: 'row', alignItems: 'center',
        paddingVertical: 13, paddingHorizontal: 12,
        borderRadius: 10, marginTop: 8,
        borderWidth: 1, borderColor: COLORS.border,
    },
    dialogRowSelected: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
    dialogRowText: { flex: 1, marginRight: 10 },
    dialogRowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.title },
    dialogRowMeta: { fontSize: 12, color: COLORS.body, marginTop: 2 },

    radioOuter: {
        width: 20, height: 20, borderRadius: 10,
        borderWidth: 1.8, borderColor: COLORS.border,
        alignItems: 'center', justifyContent: 'center',
    },
    radioInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.primary },

    /* Icon primitives */
    iconBox: { width: 20, height: 18, justifyContent: 'space-between' },
    menuBar: { height: 2, borderRadius: 2, width: '100%' },
    chevron: {
        width: 9, height: 9,
        borderRightWidth: 1.8, borderBottomWidth: 1.8,
        transform: [{ rotate: '45deg' }],
        marginBottom: 4,
    },
});

export default WorkInspectionReport;