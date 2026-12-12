import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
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
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { Feather as Icon } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import BottomTabBar from '../components/BottomTabBar';
import { getPrimaryRole, ROLES } from '../auth/roles';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */
import { BASE_URL } from '../config';


/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

const COLORS = {
    primary: '#1D4ED8',
    primarySoft: '#EEF3FF',
    screen: '#F4F5F7',
    card: '#FFFFFF',
    border: '#E6E8EC',
    text: '#111827',
    muted: '#6B7280',
    open: '#E23B3B',
    openBg: '#FDECEC',
    progress: '#E9930B',
    progressBg: '#FDF3E0',
    closed: '#1F9D51',
    closedBg: '#E8F6ED',
    danger: '#EF4444',
};

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;

const STATUS = {
    open: { label: 'OPEN', color: COLORS.open, bg: COLORS.openBg },
    in_progress: { label: 'IN PROGRESS', color: COLORS.progress, bg: COLORS.progressBg },
    closed: { label: 'CLOSED', color: COLORS.closed, bg: COLORS.closedBg },
    completed: { label: 'COMPLETED', color: COLORS.closed, bg: COLORS.closedBg },
};

/* ------------------------------------------------------------------ */
/* Towers                                                             */
/* ------------------------------------------------------------------ */



/* ------------------------------------------------------------------ */
/* API helpers                                                         */
/* ------------------------------------------------------------------ */

/** Formats an ISO date string as "12 Aug 2026". */
function fmtDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
    });
}

/** Maps a raw API item to the shape the UI components expect. */
function mapShortage(raw) {
    // tower may arrive as a nested object, a plain string, or not at all
    const towerObj = raw.tower && typeof raw.tower === 'object' ? raw.tower : null;

    const towerName =
        raw.tower_name ??
        towerObj?.name ??
        (typeof raw.tower === 'string' ? raw.tower : '');

    const towerId = raw.tower_id ?? towerObj?.id ?? null;

    const reqQty = raw.required_quantity ?? raw.reqQty ?? 0;
    const availQty = raw.available_quantity ?? raw.availQty ?? 0;
    const shortQty = raw.shortage_quantity ?? raw.shortQty ?? Math.max(reqQty - availQty, 0);
    const unitLabel = raw.unit_label ?? (typeof raw.unit === 'string' ? raw.unit : raw.unit?.label ?? '');

    return {
        id: String(raw.id),
        reference: raw.reference ?? `#${raw.id}`,
        material: raw.material_name ?? raw.material ?? '—',
        category: raw.category_label ?? (typeof raw.category === 'string' ? raw.category : raw.category?.label ?? ''),
        status: (raw.status ?? 'open').toLowerCase(),
        reqQty: unitLabel ? `${reqQty} ${unitLabel}` : `${reqQty}`,
        availQty: availQty,
        shortBy: unitLabel ? `${shortQty} ${unitLabel}` : `${shortQty}`,
        raisedOn: fmtDate(raw.created_at ?? raw.raisedOn),
        towerId: towerId != null ? String(towerId) : null,
        towerName: String(towerName ?? ''),
        raw,
    };
}


/* ------------------------------------------------------------------ */
/* Sub-components                                                      */
/* ------------------------------------------------------------------ */

const StatusPill = ({ status }) => {
    const s = STATUS[status] ?? STATUS.open;
    return (
        <View style={[styles.pill, { backgroundColor: s.bg }]}>
            <Text style={[styles.pillText, { color: s.color }]}>{s.label}</Text>
        </View>
    );
};

const TowerDropdown = ({ tower, empty, onPress }) => (
    <TouchableOpacity style={styles.towerBox} activeOpacity={0.7} onPress={onPress}>
        <View style={styles.towerIconWrap}>
            <Icon name="home" size={16} color={COLORS.primary} />
        </View>

        <View style={styles.towerTextWrap}>
            <Text style={styles.towerLabel}>Tower</Text>
            <Text style={styles.towerValue} numberOfLines={1}>
                {tower ? tower.name : empty ? 'No towers' : 'Select tower'}
            </Text>
        </View>

        <Icon name="chevron-down" size={18} color={COLORS.muted} />
    </TouchableOpacity>
);

const TowerPickerModal = ({ visible, towers, selected, onSelect, onClose }) => (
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
                        <Icon name="x" size={20} color={COLORS.muted} />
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
                                            isSelected && { color: COLORS.primary },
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

                                <Icon
                                    name={isSelected ? 'check-circle' : 'circle'}
                                    size={19}
                                    color={isSelected ? COLORS.primary : COLORS.border}
                                />
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </Pressable>
        </Pressable>
    </Modal>
);

const SearchRow = ({ value, onChangeText, onAddPress }) => (
    <View style={styles.searchRow}>
        <View style={styles.searchBox}>
            <Icon name="search" size={17} color={COLORS.muted} />
            <TextInput
                style={styles.searchInput}
                placeholder="Search shortages"
                placeholderTextColor={COLORS.muted}
                value={value}
                onChangeText={onChangeText}
                returnKeyType="search"
            />
        </View>
        {!!onAddPress && (
            <TouchableOpacity style={styles.addBtn} activeOpacity={0.8} onPress={onAddPress}>
                <Icon name="plus" size={17} color="#FFF" />
                <Text style={styles.addText}>Add</Text>
            </TouchableOpacity>
        )}
    </View>
);

const Tabs = ({ tabs, active, onChange }) => (
    <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsRow}>
        {tabs.map(tab => {
            const isActive = tab.key === active;
            return (
                <TouchableOpacity
                    key={tab.key}
                    activeOpacity={0.7}
                    style={[styles.tab, isActive && styles.tabActive]}
                    onPress={() => onChange(tab.key)}>
                    <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                        {tab.label} ({tab.count})
                    </Text>
                </TouchableOpacity>
            );
        })}
    </ScrollView>
);

const ShortageCard = ({ item, onPress }) => {
    const s = STATUS[item.status] ?? STATUS.open;
    return (
        <TouchableOpacity style={styles.shortageCard} activeOpacity={0.8} onPress={onPress}>
            <View style={[styles.stripe, { backgroundColor: s.color }]} />
            <View style={styles.shortageBody}>
                <View style={styles.shortageHeader}>
                    <Text style={styles.materialName} numberOfLines={1}>
                        {item.material}
                    </Text>
                    <StatusPill status={item.status} />
                </View>
                {item.category ? (
                    <Text style={styles.categoryText}>{item.category}</Text>
                ) : null}
                <Text style={styles.metaText}>Req. Qty: {item.reqQty}</Text>
                <Text style={styles.metaText}>Raised on: {item.raisedOn}</Text>
                <Text style={[styles.shortBy, { color: s.color }]}>Short by: {item.shortBy}</Text>
            </View>
            <Icon name="chevron-right" size={20} color={COLORS.muted} style={styles.cardChevron} />
        </TouchableOpacity>
    );
};

const SkeletonCard = () => (
    <View style={[styles.shortageCard, { paddingVertical: 16, paddingHorizontal: 14 }]}>
        <View style={[styles.stripe, { backgroundColor: COLORS.border }]} />
        <View style={{ flex: 1, paddingLeft: 14 }}>
            <View style={[styles.skeletonLine, { width: '60%', marginBottom: 10 }]} />
            <View style={[styles.skeletonLine, { width: '40%', marginBottom: 8 }]} />
            <View style={[styles.skeletonLine, { width: '50%' }]} />
        </View>
    </View>
);

const EmptyState = () => (
    <View style={styles.empty}>
        <Icon name="package" size={34} color={COLORS.muted} />
        <Text style={styles.emptyTitle}>No shortages here</Text>
        <Text style={styles.emptyText}>Try another tower or tab, or clear your search.</Text>
    </View>
);


/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

const MaterialShortageListingScreen = ({ navigation, route }) => {
    const [allShortages, setAllShortages] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [activeTab, setActiveTab] = useState('all');

    const [userRole, setUserRole] = useState(null);

    useEffect(() => {
        (async () => {
            try {
                const raw = await SecureStore.getItemAsync('auth_user');
                if (raw) {
                    const user = JSON.parse(raw);
                    setUserRole(getPrimaryRole(user));
                }
            } catch (_) {}
        })();
    }, []);

    const isPcOrPmo = userRole === ROLES.PC || userRole === ROLES.PMO;
    const canAddMaterial = !isPcOrPmo;

    // Tower selection
    const [towers, setTowers] = useState([]);
    const [towersLoaded, setTowersLoaded] = useState(false);
    const [selectedTower, setSelectedTower] = useState(null);
    const [showTowerModal, setShowTowerModal] = useState(false);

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
            const rawTowers = Array.isArray(json.data?.items) ? json.data.items
                : Array.isArray(json.data) ? json.data
                : Array.isArray(json.data?.data) ? json.data.data : [];

            const filtered = filterTowersByProject(rawTowers, projId);

            const mapped = filtered.map(t => ({
                id: String(t.id),
                name: t.name,
                meta: t.code ? `Tower Code: ${t.code}` : undefined,
            }));
            setTowers(mapped);
            setTowersLoaded(true);
            if (mapped.length > 0) {
                setSelectedTower(prev => (!prev || prev.id === 'ALL' ? mapped[0] : prev));
            }
        } catch (err) {
            console.warn('Failed to fetch towers:', err);
        }
    }, [route?.params]);

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    const handleSelectTower = tower => {
        setSelectedTower(tower);
        setShowTowerModal(false);
    };

    // --------------------------------------------------
    // FETCH
    // --------------------------------------------------
    const loadShortages = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setError(null);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const response = await fetch(
                `${BASE_URL}/api/material-shortages?per_page=100&page=1`,
                {
                    method: 'GET',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        Authorization: `${tokenType} ${token}`,
                    },
                }
            );

            const json = await response.json();

            if (!response.ok || !json?.success) {
                throw new Error(json?.message ?? 'Failed to load shortages.');
            }

            const rawItems = json?.data?.items ?? json?.data ?? [];
            setAllShortages(rawItems.map(mapShortage));
        } catch (err) {
            setError(err.message ?? 'Something went wrong.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => { loadShortages(); }, [loadShortages]);

    useFocusEffect(
        useCallback(() => {
            loadShortages(true);
        }, [loadShortages])
    );

    const onRefresh = useCallback(() => {
        setRefreshing(true);
        loadShortages(true);
    }, [loadShortages]);

    // --------------------------------------------------
    // DERIVED
    // --------------------------------------------------

    // Everything from the selected tower. Items with no tower info
    // are kept so the list never silently empties.
    const towerShortages = useMemo(() => {
        // /api/material-shortages isn't filtered by project: with no tower
        // (project has none) show nothing rather than other projects' shortages
        if (!selectedTower) return [];
        if (selectedTower.id === 'ALL') return allShortages;

        const wantedId = String(selectedTower.id);
        const wantedName = String(selectedTower.name).toLowerCase();

        return allShortages.filter(item => {
            const id = item.towerId ? String(item.towerId) : '';
            const name = item.towerName ? String(item.towerName).toLowerCase() : '';

            if (!id && !name) return true;
            return id === wantedId || name === wantedName;
        });
    }, [allShortages, selectedTower]);

    const counts = useMemo(() => ({
        all: towerShortages.length,
        open: towerShortages.filter(i => i.status === 'open').length,
        in_progress: towerShortages.filter(i => i.status === 'in_progress').length,
        closed: towerShortages.filter(i => i.status === 'closed' || i.status === 'completed').length,
    }), [towerShortages]);

    const tabs = [
        { key: 'all', label: 'All', count: counts.all },
        { key: 'open', label: 'Open', count: counts.open },
        { key: 'in_progress', label: 'In Progress', count: counts.in_progress },
        { key: 'closed', label: 'Closed', count: counts.closed },
    ];

    const data = useMemo(() => {
        const q = query.trim().toLowerCase();
        return towerShortages.filter(item => {
            const isClosedTab = activeTab === 'closed';
            const matchesTab =
                activeTab === 'all' ||
                (isClosedTab
                    ? item.status === 'closed' || item.status === 'completed'
                    : item.status === activeTab);
            const matchesQuery = !q || item.material.toLowerCase().includes(q);
            return matchesTab && matchesQuery;
        });
    }, [query, activeTab, towerShortages]);

    const go = (screen, params) => navigation && navigation.navigate(screen, params);

    const openDetails = item =>
        go('MaterialShortageDetailsScreen', { id: item.id, listItem: item });

    // --------------------------------------------------
    // RENDER
    // --------------------------------------------------
    return (
        <View style={styles.safe}>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.card} translucent={false} />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerBtn}
                    onPress={() => navigation?.openDrawer?.()}>
                    <Icon name="menu" size={22} color={COLORS.text} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Material Shortages</Text>

                <TouchableOpacity
                    style={styles.headerBtn}
                    onPress={() => loadShortages()}>
                    <Icon name="refresh-cw" size={18} color={COLORS.primary} />
                </TouchableOpacity>
            </View>

            {/* Loading skeleton */}
            {loading && !refreshing && (
                <View style={styles.listContent}>
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                </View>
            )}

            {/* Error */}
            {!loading && error && (
                <View style={styles.errorContainer}>
                    <Icon name="wifi-off" size={32} color={COLORS.muted} />
                    <Text style={styles.emptyTitle}>Could not load</Text>
                    <Text style={styles.emptyText}>{error}</Text>
                    <TouchableOpacity
                        style={styles.retryBtn}
                        onPress={() => loadShortages()}>
                        <Text style={styles.retryText}>Retry</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* List */}
            {!loading && !error && (
                <FlatList
                    data={data}
                    keyExtractor={item => item.id}
                    contentContainerStyle={styles.listContent}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            colors={[COLORS.primary]}
                            tintColor={COLORS.primary}
                        />
                    }
                    ListHeaderComponent={
                        <View>
                            <TowerDropdown
                                tower={selectedTower}
                                empty={towersLoaded && towers.length === 0}
                                onPress={() => {
                                    if (towersLoaded && towers.length === 0) return;
                                    setShowTowerModal(true);
                                }}
                            />
                            <SearchRow
                                value={query}
                                onChangeText={setQuery}
                                onAddPress={canAddMaterial ? () => go('AddNewMaterialShortageScreen', { selectedTower }) : undefined}
                            />
                            <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />
                        </View>
                    }
                    ListEmptyComponent={<EmptyState />}
                    renderItem={({ item }) => (
                        <ShortageCard item={item} onPress={() => openDetails(item)} />
                    )}
                />
            )}

            {/* Tower selection popup */}
            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                onSelect={handleSelectTower}
                onClose={() => setShowTowerModal(false)}
            />

            {/* Bottom Navigation */}
            <BottomTabBar active="Sites" onNavigate={route => go(route)} />
        </View>
    );
};

export default MaterialShortageListingScreen;


/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const shadow = Platform.select({
    ios: {
        shadowColor: '#000',
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
    },
    android: { elevation: 2 },
});

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: COLORS.screen },
    flex1: { flex: 1 },

    /* Header */
    header: {
        height: 54 + STATUS_BAR_HEIGHT,
        paddingTop: STATUS_BAR_HEIGHT,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        backgroundColor: COLORS.card,
    },
    headerBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { fontSize: 17, fontWeight: '700', color: COLORS.text },

    /* List */
    listContent: { paddingHorizontal: 14, paddingBottom: 120 },

    /* Site card */
    siteCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: COLORS.border,
        padding: 12,
        marginTop: 12,
        ...shadow,
    },
    siteThumb: { width: 46, height: 40, borderRadius: 6, marginRight: 12, backgroundColor: '#DDE1E7' },
    siteName: { fontSize: 15.5, fontWeight: '700', color: COLORS.text },
    siteId: { fontSize: 12.5, color: COLORS.muted, marginTop: 3 },

    /* Tower dropdown */
    towerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: COLORS.border,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginTop: 14,
        ...shadow,
    },
    towerIconWrap: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: COLORS.primarySoft,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    towerTextWrap: { flex: 1 },
    towerLabel: { fontSize: 10.5, fontWeight: '600', color: COLORS.muted, marginBottom: 1 },
    towerValue: { fontSize: 14, fontWeight: '700', color: COLORS.text },

    /* Search + filter */
    searchRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
    searchBox: {
        flex: 1,
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: COLORS.border,
        paddingHorizontal: 12,
    },
    searchInput: {
        flex: 1,
        marginLeft: 8,
        fontSize: 14,
        color: COLORS.text,
        padding: 0,
    },
    addBtn: {
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
        marginLeft: 10,
        borderRadius: 9,
        borderWidth: 1,
        borderColor: COLORS.primary,
        backgroundColor: COLORS.primary,
    },
    addText: { marginLeft: 6, fontSize: 14, fontWeight: '600', color: '#FFF' },

    /* Tabs */
    tabsRow: { paddingTop: 14, paddingBottom: 4 },
    tab: {
        paddingHorizontal: 14,
        paddingBottom: 9,
        borderBottomWidth: 2,
        borderBottomColor: 'transparent',
    },
    tabActive: { borderBottomColor: COLORS.primary },
    tabText: { fontSize: 13.5, color: COLORS.muted, fontWeight: '500' },
    tabTextActive: { color: COLORS.primary, fontWeight: '700' },

    /* Shortage card */
    shortageCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: COLORS.border,
        marginTop: 12,
        overflow: 'hidden',
        ...shadow,
    },
    stripe: { width: 4, alignSelf: 'stretch' },
    shortageBody: { flex: 1, paddingVertical: 13, paddingLeft: 13, paddingRight: 6 },
    shortageHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
    materialName: { flex: 1, fontSize: 15, fontWeight: '700', color: COLORS.text, marginRight: 8 },
    categoryText: { fontSize: 11.5, color: COLORS.primary, fontWeight: '600', marginTop: 3 },
    metaText: { fontSize: 12.5, color: COLORS.muted, marginTop: 5 },
    shortBy: { fontSize: 12.5, fontWeight: '700', marginTop: 6 },
    cardChevron: { marginRight: 10 },

    /* Pill */
    pill: { paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 5 },
    pillText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },

    /* Skeleton */
    skeletonLine: {
        height: 11,
        borderRadius: 6,
        backgroundColor: '#E2E8F0',
    },

    /* Tower popup — centred dialog */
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
        backgroundColor: COLORS.card,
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
        borderBottomColor: COLORS.border,
    },
    dialogTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.text },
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
        borderColor: COLORS.border,
    },
    dialogRowSelected: {
        borderColor: COLORS.primary,
        backgroundColor: COLORS.primarySoft,
    },
    dialogRowText: { flex: 1, marginRight: 10 },
    dialogRowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.text },
    dialogRowMeta: { fontSize: 12, color: COLORS.muted, marginTop: 2 },

    /* Empty / Error */
    errorContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
    retryBtn: {
        marginTop: 16,
        paddingHorizontal: 24,
        paddingVertical: 10,
        borderRadius: 8,
        backgroundColor: COLORS.primary,
    },
    retryText: { fontSize: 14, fontWeight: '700', color: '#FFF' },
    empty: { alignItems: 'center', paddingTop: 60 },
    emptyTitle: { marginTop: 12, fontSize: 15, fontWeight: '700', color: COLORS.text },
    emptyText: { marginTop: 4, fontSize: 13, color: COLORS.muted },
});