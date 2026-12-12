import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Image,
    Modal,
    Pressable,
    StatusBar,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
    Ionicons,
    MaterialCommunityIcons,
    Feather,
} from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors, shadow } from '../theme';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';

// =====================================================
// CONFIG
// =====================================================
import { BASE_URL } from '../config';

// Navy app bar + status bar, same as the other screens.
const HEADER_BG = colors?.navy ?? '#16296B';



// =====================================================
// STATUS STYLES
// API statuses: open | in_progress | completed | closed
// UI tabs:      All  | Pending      | Completed
// =====================================================
const STATUS_STYLES = {
    Pending: { bg: colors.amberBg, color: colors.amber },
    Completed: { bg: colors.greenBg, color: colors.green },
};

/** Map API status → UI tab bucket */
const toUIStatus = apiStatus => {
    if (!apiStatus) return 'Pending';
    const s = apiStatus.toLowerCase();
    if (s === 'completed' || s === 'closed' || s === 'resolved') return 'Completed';
    return 'Pending'; // open | in_progress | pending | any other
};


/** Pick icon + colours based on API status / category */
const getIssueVisuals = issue => {
    const status = (issue.status ?? '').toLowerCase();
    if (status === 'completed' || status === 'closed') {
        return {
            icon: 'checkmark-circle-outline', lib: 'ion',
            iconColor: colors.green, iconBg: colors.greenBg, accent: colors.green,
        };
    }
    if (status === 'in_progress') {
        return {
            icon: 'time-outline', lib: 'ion',
            iconColor: colors.amber, iconBg: colors.amberBg, accent: colors.amber,
        };
    }
    // default – open / pending
    return {
        icon: 'alert-circle-outline', lib: 'ion',
        iconColor: colors.red, iconBg: colors.redBg, accent: colors.red,
    };
};

/** Format ISO date → readable string */
const fmtDate = iso => {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
};

// =====================================================
// SUB-COMPONENTS
// =====================================================
function IssueIcon({ item }) {
    const IconComp = item.lib === 'mci' ? MaterialCommunityIcons : Ionicons;
    return (
        <View style={[styles.issueIconWrap, { backgroundColor: item.iconBg }]}>
            <IconComp name={item.icon} size={19} color={item.iconColor} />
        </View>
    );
}

function TowerDropdown({ tower, empty, onPress }) {
    return (
        <TouchableOpacity style={styles.towerBox} activeOpacity={0.7} onPress={onPress}>
            <View style={styles.towerIconWrap}>
                <MaterialCommunityIcons
                    name="office-building-outline"
                    size={18}
                    color={colors.blue}
                />
            </View>

            <View style={styles.towerTextWrap}>
                <Text style={styles.towerLabel}>Tower</Text>
                <Text style={styles.towerValue} numberOfLines={1}>
                    {tower ? tower.name : empty ? 'No towers' : 'Select tower'}
                </Text>
            </View>

            <Ionicons name="chevron-down" size={19} color={colors.textMuted} />
        </TouchableOpacity>
    );
}

function TowerPickerModal({ visible, towers, selected, onSelect, onClose }) {
    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}>
            <Pressable style={styles.dialogOverlay} onPress={onClose}>
                {/* Stops taps inside the dialog from closing it */}
                <Pressable style={styles.dialog} onPress={() => { }}>
                    <View style={styles.dialogHeader}>
                        <Text style={styles.dialogTitle}>Select Tower</Text>

                        <TouchableOpacity
                            onPress={onClose}
                            activeOpacity={0.7}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                            <Ionicons name="close" size={22} color={colors.textSecondary} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        style={styles.dialogList}
                        contentContainerStyle={styles.dialogListContent}
                        showsVerticalScrollIndicator={false}
                        bounces={false}>
                        {towers.map(tower => {
                            const isSelected = tower.id === selected?.id;
                            return (
                                <TouchableOpacity
                                    key={tower.id}
                                    style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                    activeOpacity={0.7}
                                    onPress={() => onSelect(tower)}>
                                    <View style={styles.dialogRowText}>
                                        <Text
                                            style={[
                                                styles.dialogRowTitle,
                                                isSelected && { color: colors.blue },
                                            ]}
                                            numberOfLines={1}>
                                            {tower.name}
                                        </Text>

                                        {!!tower.meta && (
                                            <Text style={styles.dialogRowMeta} numberOfLines={1}>
                                                {tower.meta}
                                            </Text>
                                        )}
                                    </View>

                                    <Ionicons
                                        name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                                        size={20}
                                        color={isSelected ? colors.blue : colors.textMuted}
                                    />
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

// =====================================================
// SCREEN
// =====================================================
/** Roles that can only VIEW issues — no creation allowed. */
const READ_ONLY_ROLES = ['pmo', 'pmo_head', 'pmo-head', 'pc', 'project_coordinator'];

/** Shapes the stored user for the SideMenu header. */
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

export default function IssueListScreen({ navigation, route }) {
    const [issues, setIssues] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [refreshing, setRefreshing] = useState(false);

    const [activeTab, setActiveTab] = useState('All');

    const [search, setSearch] = useState('');

    // Dynamic Towers
    const [towers, setTowers] = useState([]);
    const [towersLoaded, setTowersLoaded] = useState(false);
    const [selectedTower, setSelectedTower] = useState(null);
    const [showTowerModal, setShowTowerModal] = useState(false);

    // Hide create-issue actions for PMO / PC roles
    const [canCreate, setCanCreate] = useState(false);

    // Side drawer + logged-in user shown in it
    const [menuVisible, setMenuVisible] = useState(false);
    const [menuUser, setMenuUser] = useState({});

    useEffect(() => {
        SecureStore.getItemAsync('auth_user').then((raw) => {
            try {
                const user = raw ? JSON.parse(raw) : null;
                const role = (user?.roles?.[0] ?? '').toLowerCase().trim();
                setCanCreate(!READ_ONLY_ROLES.includes(role));
                setMenuUser(toMenuUser(user));
            } catch (_) {
                setCanCreate(true);
            }
        });
    }, []);

    const fetchTowers = useCallback(async () => {
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            const selProj = await getSelectedProject(route?.params);
            const projId = selProj?.id;

            const url = projId ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100` : `${BASE_URL}/api/towers?per_page=100`;
            const res = await fetch(url, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();
            const rawTowers = Array.isArray(json.data?.items)
                ? json.data.items
                : Array.isArray(json.data)
                    ? json.data
                    : Array.isArray(json.data?.data)
                        ? json.data.data
                        : [];

            const filteredTowers = filterTowersByProject(rawTowers, projId);

            const mapped = filteredTowers.map((t) => ({
                id: String(t.id),
                name: t.name,
                meta: t.code || t.system_type || (t.status ? `Status: ${t.status}` : ''),
            }));

            setTowers(mapped);
            setTowersLoaded(true);
            if (mapped.length > 0) {
                setSelectedTower((prev) => (!prev || prev.id === 'ALL' ? mapped[0] : prev));
            }
        } catch (err) {
            console.warn('[IssueList] Failed to fetch towers:', err);
        }
    }, [route?.params]);

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    const handleSelectTower = tower => {
        setSelectedTower(tower);
        setShowTowerModal(false);
    };

    // Site info from route params (optional)
    const routeSite = route?.params?.site ?? null;

    // --------------------------------------------------
    // FETCH  GET /api/site-issues
    // --------------------------------------------------
    const fetchIssues = useCallback(async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const params = new URLSearchParams({ per_page: '100', page: '1' });
            if (routeSite?.tower_id) params.append('tower_id', routeSite.tower_id);

            const res = await fetch(`${BASE_URL}/api/site-issues?${params.toString()}`, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();
            console.log('[IssueList] API raw response:', JSON.stringify(json));

            if (!res.ok || json?.success === false) {
                setError(json?.message ?? 'Failed to load site issues.');
                console.warn('[IssueList] API error:', json);
                return;
            }

            const rawItems = Array.isArray(json.data?.items)
                ? json.data.items
                : Array.isArray(json.data?.data)
                    ? json.data.data
                    : Array.isArray(json.data)
                        ? json.data
                        : Array.isArray(json.items)
                            ? json.items
                            : [];

            console.log('[IssueList] extracted rawItems count:', rawItems.length);

            // Map API items → UI shape
            const mapped = rawItems.map(item => {
                const visuals = getIssueVisuals(item);
                const uiStatus = toUIStatus(item.status);
                return {
                    _raw: item,
                    id: item.reference ?? item.issue_code ?? (item.id ? `#${item.id}` : '#0'),
                    title: item.title ?? item.subject ?? item.heading
                        ?? item.issue_title ?? item.description ?? item.reason ?? 'Untitled Issue',
                    raisedOn: fmtDate(item.created_at || item.reported_date),
                    status: uiStatus,
                    towerId: item.tower_id != null ? String(item.tower_id) : (item.tower?.id != null ? String(item.tower.id) : null),
                    towerName: item.tower_name ?? item.tower?.name ?? (typeof item.tower === 'string' ? item.tower : ''),
                    ...visuals,
                };
            });

            setIssues(mapped);
        } catch (err) {
            setError(err.message ?? 'Network error.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [routeSite]);

    useFocusEffect(
        useCallback(() => {
            fetchIssues();
        }, [fetchIssues])
    );

    // --------------------------------------------------
    // DERIVED DATA
    // --------------------------------------------------

    const towerIssues = useMemo(() => {
        // /api/site-issues isn't filtered by project: with no tower (project
        // has none) show nothing rather than other projects' issues
        if (!selectedTower) return [];
        if (selectedTower.id === 'ALL') return issues;

        return issues.filter(item => {
            if (!item.towerId && !item.towerName) return true;
            return (
                item.towerId === selectedTower.id ||
                item.towerName?.toLowerCase() === selectedTower.name.toLowerCase()
            );
        });
    }, [issues, selectedTower]);

    const counts = useMemo(() => ({
        All: towerIssues.length,
        Pending: towerIssues.filter(i => i.status === 'Pending').length,
        Completed: towerIssues.filter(i => i.status === 'Completed').length,
    }), [towerIssues]);

    const visibleIssues = useMemo(() => {
        const byTab = activeTab === 'All'
            ? towerIssues
            : towerIssues.filter(item => item.status === activeTab);

        const query = search.trim().toLowerCase();
        if (!query) return byTab;

        return byTab.filter(item =>
            item.title.toLowerCase().includes(query) ||
            item.id.toLowerCase().includes(query)
        );
    }, [towerIssues, activeTab, search]);

    const TABS = [
        { key: 'All', label: `All (${counts.All})` },
        { key: 'Pending', label: `Pending (${counts.Pending})` },
        { key: 'Completed', label: `Completed (${counts.Completed})` },
    ];

    // --------------------------------------------------
    // RENDER
    // --------------------------------------------------
    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Light icons on navy. backgroundColor paints the Android status
                bar; on iOS the navy SafeAreaView fills the notch area. */}
            <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

            {/* ============================================
                HEADER
            ============================================ */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => setMenuVisible(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <Feather name="menu" size={22} color={colors.white} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Hindrance Register</Text>

                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => fetchIssues(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    {refreshing
                        ? <ActivityIndicator size="small" color={colors.white} />
                        : <Ionicons name="refresh-outline" size={20} color={colors.white} />
                    }
                </TouchableOpacity>
            </View>

            {/* Everything below the header keeps the light page background */}
            <View style={styles.body}>
                {/* ============================================
                    LOADING / ERROR
                ============================================ */}
                {loading ? (
                    <View style={styles.centeredBox}>
                        <ActivityIndicator size="large" color={colors.blue} />
                        <Text style={styles.loadingText}>Loading issues…</Text>
                    </View>
                ) : error ? (
                    <View style={styles.centeredBox}>
                        <Ionicons name="wifi-off-outline" size={36} color={colors.textMuted} />
                        <Text style={styles.errorText}>{error}</Text>
                        <TouchableOpacity style={styles.retryBtn} onPress={() => fetchIssues()}>
                            <Text style={styles.retryText}>Retry</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={styles.scrollContent}
                        keyboardShouldPersistTaps="handled">

                        {/* ============================================
                            SITE CARD (if site info available via route)
                        ============================================ */}
                        {routeSite && (
                            <TouchableOpacity
                                style={[styles.siteCard, shadow]}
                                activeOpacity={0.7}
                                onPress={() => navigation?.navigate?.('SiteDetail', { site: routeSite })}>
                                {routeSite.image ? (
                                    <Image source={{ uri: routeSite.image }} style={styles.siteImage} />
                                ) : (
                                    <View style={[styles.siteImage, styles.siteImageEmpty]}>
                                        <Ionicons name="business-outline" size={20} color={colors.textMuted} />
                                    </View>
                                )}
                                <View style={styles.siteInfo}>
                                    <Text style={styles.siteName} numberOfLines={1}>{routeSite.name}</Text>
                                    <Text style={styles.siteId}>Site ID: {routeSite.id ?? routeSite.code}</Text>
                                </View>
                                <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                            </TouchableOpacity>
                        )}

                        {/* ============================================
                            TOWER
                        ============================================ */}
                        <TowerDropdown
                            tower={selectedTower}
                            empty={towersLoaded && towers.length === 0}
                            onPress={() => {
                                if (towersLoaded && towers.length === 0) return;
                                setShowTowerModal(true);
                            }}
                        />

                        {/* ============================================
                            TABS
                        ============================================ */}
                        <View style={styles.tabRow}>
                            {TABS.map(tab => {
                                const active = tab.key === activeTab;
                                return (
                                    <TouchableOpacity
                                        key={tab.key}
                                        style={[styles.tab, active && styles.tabActive]}
                                        activeOpacity={0.7}
                                        onPress={() => setActiveTab(tab.key)}>
                                        <Text
                                            style={[styles.tabText, active && styles.tabTextActive]}
                                            numberOfLines={1}>
                                            {tab.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        {/* ============================================
                            SEARCH
                        ============================================ */}
                        <View style={styles.searchRow}>
                            <View style={styles.searchBox}>
                                <Ionicons name="search" size={17} color={colors.textMuted} />
                                <TextInput
                                    style={styles.searchInput}
                                    value={search}
                                    onChangeText={setSearch}
                                    placeholder="Search issues"
                                    placeholderTextColor={colors.textMuted}
                                    returnKeyType="search"
                                />
                                {search.length > 0 && (
                                    <TouchableOpacity
                                        activeOpacity={0.7}
                                        onPress={() => setSearch('')}
                                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                                        <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                                    </TouchableOpacity>
                                )}
                            </View>
                        </View>

                        {/* ============================================
                            ISSUE LIST
                        ============================================ */}
                        {visibleIssues.length === 0 ? (
                            <View style={styles.emptyContainer}>
                                <View style={styles.emptyIcon}>
                                    <Ionicons name="documents-outline" size={28} color={colors.textMuted} />
                                </View>
                                <Text style={styles.emptyTitle}>No issues found</Text>
                                <Text style={styles.emptySubtitle}>
                                    Try another tower, a different search, or another tab.
                                </Text>
                            </View>
                        ) : (
                            visibleIssues.map(item => {
                                const pill = STATUS_STYLES[item.status] ?? STATUS_STYLES.Pending;
                                return (
                                    <TouchableOpacity
                                        key={item.id}
                                        style={styles.issueCard}
                                        activeOpacity={0.7}
                                        onPress={() =>
                                            navigation?.navigate?.('IssueDetails', {
                                                issueId: item._raw?.id,
                                                issue: item._raw,
                                            })
                                        }>
                                        <View style={[styles.issueAccent, { backgroundColor: item.accent }]} />

                                        <View style={styles.issueBody}>
                                            <IssueIcon item={item} />

                                            <View style={styles.issueContent}>
                                                <Text style={styles.issueTitle} numberOfLines={2}>
                                                    {item.title}
                                                </Text>
                                                <Text style={styles.issueMeta}>ID: {item.id}</Text>
                                                <Text style={styles.issueMeta}>Raised on: {item.raisedOn}</Text>
                                            </View>

                                            <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
                                                <Text style={[styles.statusPillText, { color: pill.color }]}>
                                                    {item.status}
                                                </Text>
                                            </View>
                                        </View>
                                    </TouchableOpacity>
                                );
                            })
                        )}

                        {/* ============================================
                            RAISE NEW ISSUE — hidden for PMO / PC
                        ============================================ */}
                        {canCreate && (
                            <TouchableOpacity
                                style={styles.raiseButton}
                                activeOpacity={0.85}
                                onPress={() => navigation?.navigate?.('SiteIssueReport')}>
                                <Ionicons name="add" size={19} color={colors.white} />
                                <Text style={styles.raiseButtonText}>Raise New Issue</Text>
                            </TouchableOpacity>
                        )}
                    </ScrollView>
                )}
            </View>

            {/* ============================================
                TOWER SELECTION POPUP
            ============================================ */}
            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                onSelect={handleSelectTower}
                onClose={() => setShowTowerModal(false)}
            />

            <SideMenu
                visible={menuVisible}
                onClose={() => setMenuVisible(false)}
                active=""
                user={menuUser}
                onNavigate={(screen) => navigation.navigate(screen)}
            />

            {/* ============================================
                BOTTOM NAVIGATION
            ============================================ */}
            <BottomTabBar
                active="Sites"
                onNavigate={route => navigation.navigate(route)}
            />
        </SafeAreaView>
    );
}

// =====================================================
// STYLES
// =====================================================
const styles = StyleSheet.create({
    // Navy, so the status-bar strip above the header matches it.
    safe: { flex: 1, backgroundColor: HEADER_BG },

    // Light page background for everything under the header.
    body: { flex: 1, backgroundColor: colors.bg },

    scrollContent: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 110,
    },

    // HEADER
    header: {
        height: 54,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },
    headerButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { fontSize: 16, fontWeight: '800', color: colors.white },

    // LOADING / ERROR
    centeredBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
    loadingText: { fontSize: 13, color: colors.textSecondary, marginTop: 12 },
    errorText: { fontSize: 13.5, color: colors.textSecondary, textAlign: 'center', marginTop: 12, marginBottom: 20 },
    retryBtn: { paddingHorizontal: 28, paddingVertical: 10, borderRadius: 8, backgroundColor: colors.blue },
    retryText: { fontSize: 14, fontWeight: '700', color: colors.white },

    // SITE CARD
    siteCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 12, padding: 12 },
    siteImage: { width: 46, height: 46, borderRadius: 8, backgroundColor: colors.border },
    siteImageEmpty: { alignItems: 'center', justifyContent: 'center' },
    siteInfo: { flex: 1, marginLeft: 12 },
    siteName: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
    siteId: { fontSize: 12.5, color: colors.textSecondary, marginTop: 2 },

    // TOWER DROPDOWN
    towerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginTop: 12,
    },
    towerIconWrap: {
        width: 34,
        height: 34,
        borderRadius: 9,
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    towerTextWrap: { flex: 1 },
    towerLabel: { fontSize: 10.5, fontWeight: '600', color: colors.textMuted, marginBottom: 1 },
    towerValue: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },

    // TABS
    tabRow: { flexDirection: 'row', marginTop: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
    tab: {
        flex: 1, height: 42, alignItems: 'center', justifyContent: 'center',
        borderBottomWidth: 2.5, borderBottomColor: 'transparent', marginBottom: -1,
    },
    tabActive: { borderBottomColor: colors.blue },
    tabText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
    tabTextActive: { color: colors.blue },

    // SEARCH
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14, marginBottom: 14 },
    searchBox: {
        flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', gap: 8,
        backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border,
        borderRadius: 10, paddingHorizontal: 12,
    },
    searchInput: { flex: 1, fontSize: 13.5, color: colors.textPrimary, paddingVertical: 0 },

    // ISSUE CARD
    issueCard: { flexDirection: 'row', backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginBottom: 12 },
    issueAccent: { width: 4 },
    issueBody: { flex: 1, flexDirection: 'row', alignItems: 'flex-start', padding: 13 },
    issueIconWrap: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    issueContent: { flex: 1, marginLeft: 12, paddingRight: 8 },
    issueTitle: { fontSize: 14.5, lineHeight: 20, fontWeight: '800', color: colors.textPrimary },
    issueMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 3 },
    statusPill: { borderRadius: 7, paddingHorizontal: 9, paddingVertical: 4 },
    statusPillText: { fontSize: 11, fontWeight: '800' },

    // RAISE BUTTON
    raiseButton: {
        height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: 8, borderRadius: 10, backgroundColor: colors.blue, marginTop: 6,
    },
    raiseButtonText: { fontSize: 15, fontWeight: '800', color: colors.white },

    // EMPTY STATE
    emptyContainer: { backgroundColor: colors.white, borderRadius: 14, paddingVertical: 36, paddingHorizontal: 24, alignItems: 'center', marginBottom: 14 },
    emptyIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
    emptyTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
    emptySubtitle: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginTop: 5 },

    // TOWER POPUP — centred dialog
    dialogOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
    },
    dialog: {
        width: '100%',
        maxHeight: '65%',
        backgroundColor: colors.white,
        borderRadius: 16,
        overflow: 'hidden',
    },
    dialogHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    dialogTitle: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
    dialogList: { paddingHorizontal: 16 },
    dialogListContent: { paddingBottom: 16 },
    dialogRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        paddingHorizontal: 12,
        borderRadius: 10,
        marginTop: 8,
        borderWidth: 1,
        borderColor: colors.border,
    },
    dialogRowSelected: {
        borderColor: colors.blue,
        backgroundColor: colors.blueLight,
    },
    dialogRowText: { flex: 1, marginRight: 10 },
    dialogRowTitle: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    dialogRowMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
});