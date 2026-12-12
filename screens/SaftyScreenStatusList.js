/**
 * SaftyScreenStatus.js
 * -------------------------------------------------------------
 * Lists the safety screen progress of every hydraulic unit.
 * Tapping a unit opens SaftyScreenDetails.
 * "Update Status" starts the existing flow:
 *   Select Tower -> Select Unit -> Progress Steps
 * -------------------------------------------------------------
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    FlatList,
    TouchableOpacity,
    Image,
    StyleSheet,
    StatusBar,
    RefreshControl,
    ActivityIndicator,
    Modal,
    Pressable,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import { BASE_URL } from '../config';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import { useIsReviewer } from '../utils/roles';
import BottomTabBar from '../components/BottomTabBar';

// Navy app bar, same as the rest of the safety screen flow.
const HEADER_BG = colors.navy ?? '#16296B';
const RED = colors.red ?? '#DC2626';

/* =====================================================
   STEPS
   Same seven steps as SaftyScreenProgressStep, in order.
   allowCross: the step records ✓ or ✗.
   Exported so SaftyScreenDetails uses the same list.
   ===================================================== */

export const STEPS = [
    { id: 's1', name: 'Installed' },
    { id: 's2', name: 'Horizontal Gap' },
    { id: 's3', name: 'Vertical Gap' },
    { id: 's4', name: '1st Jump' },
    { id: 's5', name: '2nd Jump', allowCross: true },
    { id: 's6', name: '3rd Jump', allowCross: true },
    { id: 's7', name: 'Handover' },
];

/* =====================================================
   HELPERS (shared with SaftyScreenDetails)
   ===================================================== */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const formatDate = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
export const formatLongDate = (d) => `${formatDate(d)}, ${DAYS[d.getDay()]}`;

export const formatTime = (d) => {
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
};

/** Everything the list and details pages show about one unit's progress. */
export const summarise = (record) => {
    let completed = 0;
    for (const step of STEPS) {
        if (!record.steps?.[step.id]) break;
        completed += 1;
    }

    const total = STEPS.length;
    const crossed = STEPS.filter((s) => record.steps?.[s.id]?.result === 'cross');
    // Steps actually done (✓)
    const checked = STEPS.filter((s) => record.steps?.[s.id]?.result === 'check').length;
    // Handover done (✓) = unit Completed, even if earlier steps (e.g. 2nd / 3rd Jump)
    // were skipped or never recorded. Otherwise every step must be ✓.
    const handedOver = record.steps?.[STEPS[STEPS.length - 1].id]?.result === 'check';
    const allDone = handedOver || checked === total;
    // A completed unit has nothing pending and no next step
    const pending = allDone ? 0 : total - completed;
    const nextStep = allDone ? null : STEPS[completed] ?? null;

    let status;
    if (allDone) {
        status = { key: 'completed', label: 'Completed', color: colors.green, bg: colors.greenBg };
    } else {
        status = { key: 'pending', label: 'Pending', color: colors.amber, bg: colors.amberBg };
    }

    return { completed, total, pending, crossed, nextStep, checked, allDone, status };
};

/* =====================================================
   API (GET /api/units)
   Each unit is mapped to the record shape the list and
   SaftyScreenDetails use: { id, unit: { id, name, tower,
   image }, project, reportDate, updatedBy, updatedAt,
   steps: { stepId: { on, result } } }
   ===================================================== */

/** API milestone key for each step, in STEPS order */
const MILESTONE_KEYS = {
    s1: 'installed',
    s2: 'hgap',
    s3: 'vgap',
    s4: 'jump1',
    s5: 'jump2',
    s6: 'jump3',
    s7: 'handover',
};

/** "2026-07-10" -> "10 Jul 2026" (parsed as a local date, not UTC) */
const formatApiDate = (ymd) => {
    const [y, m, d] = String(ymd || '').split('-').map(Number);
    if (!y || !m || !d) return null;
    return formatDate(new Date(y, m - 1, d));
};

/** "Ravi Kumar (Site Incharge)" from an API person object; null when absent */
const personLabel = (p) => {
    if (!p) return null;
    if (typeof p === 'string') return p.trim() || null;
    const name = p.name || p.full_name || p.user_name;
    if (!name) return null;
    return p.designation ? `${name} (${p.designation})` : name;
};

/** Name of whoever last updated the unit, under any of the field names the API may use */
const pickUpdatedBy = (u) => {
    const v = u?.updated_by ?? u?.updatedBy ?? u?.last_updated_by ?? u?.updater ?? u?.updated_by_user ?? u?.user;
    if (!v) return null;
    if (typeof v === 'string') return v.trim() || null;
    return v.name || v.full_name || v.user_name || null;
};

const mapUnit = (u) => {
    // Completed milestones are ✓, skipped ones ✗; anything else is still pending.
    const steps = {};
    for (const step of STEPS) {
        const m = u.milestones?.[MILESTONE_KEYS[step.id]];
        if (m?.completed || m?.skipped) {
            steps[step.id] = {
                on: formatApiDate(m.date) ?? '—',
                result: m.skipped ? 'cross' : 'check',
                // Who recorded this milestone (GET /api/units milestones[].updated_by)
                by: personLabel(m.updated_by),
            };
        }
    }

    // Tower names look like "Westgate Towers, Tower C" → project "Westgate Towers"
    const towerName = u.tower?.name || (u.tower_id ? `Tower #${u.tower_id}` : 'Unknown tower');
    const project = towerName.includes(',') ? towerName.split(',')[0].trim() : null;
    const updatedAt = u.updated_at || u.created_at || new Date().toISOString();

    return {
        id: String(u.id),
        towerId: String(u.tower_id ?? u.tower?.id ?? ''),
        unit: {
            id: String(u.id),
            name: u.unit_code || `Unit #${u.id}`,
            tower: towerName,
            image: null,
        },
        floor: u.floor_number ?? null,
        project,
        reportDate: updatedAt,
        updatedBy: pickUpdatedBy(u),
        updatedAt,
        remarks: u.remarks ?? null,
        steps,
        raw: u,
    };
};

const authHeaders = async () => {
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
    return { Accept: 'application/json', Authorization: `${tokenType} ${token}` };
};

/** GET /api/towers for the selected project → [{ id, name }] */
const fetchTowers = async (routeParams) => {
    const headers = await authHeaders();
    const projId = (await getSelectedProject(routeParams))?.id;

    const url = projId
        ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100`
        : `${BASE_URL}/api/towers?per_page=100`;
    const res = await fetch(url, { headers });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
        throw new Error(json?.message || 'Could not load towers.');
    }

    const rawTowers = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.data?.data)
                ? json.data.data
                : [];

    return filterTowersByProject(rawTowers, projId).map((t) => ({
        id: String(t.id),
        name: t.name || `Tower #${t.id}`,
    }));
};

/** GET /api/units for one tower (all pages) → list records */
const fetchSafetyScreenStatus = async (towerId) => {
    const headers = await authHeaders();

    // The endpoint is paginated (20 per page), so walk every page.
    const units = [];
    let page = 1;
    let lastPage = 1;
    do {
        const res = await fetch(`${BASE_URL}/api/units?tower_id=${towerId}&page=${page}`, { headers });
        const json = await res.json().catch(() => null);
        if (!res.ok || json?.success === false) {
            throw new Error(json?.message || 'Could not load safety screen status.');
        }
        const items = Array.isArray(json?.data?.items) ? json.data.items : [];
        units.push(...items);
        lastPage = Number(json?.data?.meta?.last_page) || 1;
        page += 1;
    } while (page <= lastPage);

    // Filter here too, in case the API ignores tower_id
    return units
        .filter((u) => String(u.tower_id ?? u.tower?.id) === String(towerId))
        .map(mapUnit);
};

const STATUS_FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'pending', label: 'Pending' },
    { key: 'completed', label: 'Completed' },
    { key: 'crossed', label: 'Marked ✗' },
];

/* =====================================================
   PIECES
   ===================================================== */

/** Seven small segments, one per step: blue done, red ✗, grey pending. */
function StepBar({ record }) {
    return (
        <View style={styles.stepBar}>
            {STEPS.map((step) => {
                const entry = record.steps?.[step.id];
                return (
                    <View
                        key={step.id}
                        style={[
                            styles.stepSeg,
                            entry && styles.stepSegDone,
                            entry?.result === 'cross' && styles.stepSegCross,
                        ]}
                    />
                );
            })}
        </View>
    );
}

function UnitCard({ record, onPress }) {
    const s = summarise(record);
    const updated = new Date(record.updatedAt);

    return (
        <TouchableOpacity style={styles.card} activeOpacity={0.75} onPress={onPress}>
            <View style={styles.cardTop}>
                {record.unit.image ? (
                    <Image source={{ uri: record.unit.image }} style={styles.thumb} />
                ) : (
                    <View style={[styles.thumb, styles.thumbEmpty]}>
                        <Ionicons name="shield-outline" size={22} color={colors.textMuted} />
                    </View>
                )}

                <View style={styles.cardTitleWrap}>
                    <Text style={styles.unitName} numberOfLines={1}>
                        {record.unit.name}
                    </Text>
                    <Text style={styles.unitTower}>{record.unit.tower}</Text>
                </View>

                <View style={[styles.statusPill, { backgroundColor: s.status.bg }]}>
                    <Text style={[styles.statusText, { color: s.status.color }]}>{s.status.label}</Text>
                </View>
            </View>

            {/* Progress */}
            <View style={styles.progressRow}>
                <StepBar record={record} />
                <Text style={[styles.progressCount, { color: s.status.color }]}>
                    {s.status.label}
                </Text>
            </View>

            <View style={styles.cardMetaRow}>
                <Text style={styles.nextStep} numberOfLines={1}>
                    {s.nextStep
                        ? `Next: ${s.nextStep.name}`
                        : s.allDone
                            ? 'All steps done'
                            : `${s.checked} of ${s.total} steps done`}
                </Text>

                {s.crossed.length > 0 && (
                    <View style={styles.crossTag}>
                        <Ionicons name="close" size={12} color={RED} />
                        <Text style={styles.crossTagText} numberOfLines={1}>
                            {s.crossed.map((c) => c.name).join(', ')}
                        </Text>
                    </View>
                )}
            </View>

            <View style={styles.cardFooter}>
                <Ionicons name="time-outline" size={13} color={colors.textMuted} />
                <Text style={styles.footerText} numberOfLines={1}>
                    Updated {formatDate(updated)}, {formatTime(updated)}
                    {record.updatedBy ? ` by ${record.updatedBy}` : ''}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
        </TouchableOpacity>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function SaftyScreenStatus({ navigation, route }) {
    const [records, setRecords] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    // Tower selection (GET /api/towers) — units are loaded for the selected tower
    const [towers, setTowers] = useState([]);
    const [tower, setTower] = useState(null); // { id, name }
    const [loadingTowers, setLoadingTowers] = useState(true);
    const [showTowerSheet, setShowTowerSheet] = useState(false);
    const [towerSearch, setTowerSearch] = useState('');
    const insets = useSafeAreaInsets();

    const loadTowers = useCallback(async () => {
        setLoadingTowers(true);
        setError(null);
        try {
            const list = await fetchTowers(route?.params);
            setTowers(list);
            setTower((prev) => list.find((t) => t.id === prev?.id) ?? list[0] ?? null);
            if (list.length === 0) setLoading(false);
        } catch (e) {
            setError(e?.message || 'Could not load towers. Check your connection and try again.');
            setLoading(false);
        } finally {
            setLoadingTowers(false);
        }
    }, [route?.params]);

    const load = useCallback(async (isRefresh = false) => {
        if (!tower?.id) return;
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        try {
            setRecords(await fetchSafetyScreenStatus(tower.id));
        } catch (e) {
            setError(e?.message || 'Could not load safety screen status. Check your connection and try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [tower?.id]);

    useEffect(() => {
        loadTowers();
    }, [loadTowers]);

    useEffect(() => {
        setRecords([]);
        load();
    }, [load]);

    // Reload when coming back from the update flow.
    useEffect(() => {
        const unsubscribe = navigation?.addListener?.('focus', () => load(true));
        return unsubscribe;
    }, [navigation, load]);

    const pickTower = (t) => {
        setShowTowerSheet(false);
        setTowerSearch('');
        if (t.id !== tower?.id) setTower(t);
    };

    const filteredTowers = useMemo(() => {
        const q = towerSearch.trim().toLowerCase();
        return q ? towers.filter((t) => t.name.toLowerCase().includes(q)) : towers;
    }, [towers, towerSearch]);

    const totals = useMemo(() => {
        const all = records.map(summarise);
        return {
            units: records.length,
            completed: all.filter((s) => s.status.key === 'completed').length,
            pending: all.filter((s) => s.status.key === 'pending').length,
            crossed: all.filter((s) => s.crossed.length > 0).length,
        };
    }, [records]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();

        return records.filter((r) => {
            const s = summarise(r);
            if (statusFilter === 'pending' && s.status.key !== 'pending') return false;
            if (statusFilter === 'completed' && s.status.key !== 'completed') return false;
            if (statusFilter === 'crossed' && s.crossed.length === 0) return false;
            if (q && !`${r.unit.name} ${r.floor ?? ''}`.toLowerCase().includes(q)) return false;
            return true;
        });
    }, [records, query, statusFilter]);

    const openDetails = (record) => navigation?.navigate?.('SaftyScreenDetails', { record });

    // PC/PMO can only view progress; updating is for site users.
    const { isReviewer, roleChecked } = useIsReviewer();
    const canUpdate = roleChecked && !isReviewer;

    // Starts the update flow (the tower picker screen).
    const startUpdate = () => navigation?.navigate?.('SaftyScreenSelectTower');

    const renderEmpty = () => {
        if (loading) return null;

        if (error) {
            return (
                <View style={styles.emptyBox}>
                    <Ionicons name="cloud-offline-outline" size={34} color={RED} />
                    <Text style={styles.emptyTitle}>Status didn't load</Text>
                    <Text style={styles.emptyText}>{error}</Text>
                    <TouchableOpacity
                        style={styles.emptyButton}
                        onPress={() => (tower ? load() : loadTowers())}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.emptyButtonText}>Try again</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        if (!loadingTowers && towers.length === 0) {
            return (
                <View style={styles.emptyBox}>
                    <Ionicons name="business-outline" size={36} color={colors.textMuted} />
                    <Text style={styles.emptyTitle}>No towers found</Text>
                    <Text style={styles.emptyText}>This project has no towers yet.</Text>
                </View>
            );
        }

        const filtered = records.length > 0 && (query.trim() || statusFilter !== 'all');

        return (
            <View style={styles.emptyBox}>
                <Ionicons name="shield-outline" size={36} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>{filtered ? 'No units match' : 'No units yet'}</Text>
                <Text style={styles.emptyText}>
                    {filtered
                        ? 'Try another search or clear the filters.'
                        : canUpdate
                            ? 'Update a unit’s progress to see it here.'
                            : 'No safety screen progress recorded for this tower yet.'}
                </Text>
                {!filtered && canUpdate && (
                    <TouchableOpacity style={styles.emptyButton} onPress={startUpdate} activeOpacity={0.8}>
                        <Text style={styles.emptyButtonText}>Update Status</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerBtn}
                    activeOpacity={0.7}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="chevron-back" size={24} color={colors.white} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Safety Screen Status</Text>

                <View style={styles.headerBtn} />
            </View>

            <View style={styles.body}>
                {/* Tower selection + search + filters */}
                <View style={styles.topPanel}>
                    <Text style={styles.towerLabel}>Tower</Text>
                    <TouchableOpacity
                        style={styles.towerSelect}
                        activeOpacity={0.75}
                        onPress={() => setShowTowerSheet(true)}
                        disabled={loadingTowers || towers.length === 0}
                    >
                        <Ionicons name="business-outline" size={18} color={colors.blue} />
                        <Text
                            style={[styles.towerSelectText, !tower && { color: colors.textMuted }]}
                            numberOfLines={1}
                        >
                            {loadingTowers ? 'Loading towers…' : tower?.name ?? 'Select tower'}
                        </Text>
                        {loadingTowers ? (
                            <ActivityIndicator size="small" color={colors.blue} />
                        ) : (
                            <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
                        )}
                    </TouchableOpacity>

                    <View style={styles.searchBar}>
                        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                        <TextInput
                            style={styles.searchInput}
                            value={query}
                            onChangeText={setQuery}
                            placeholder="Search unit or floor"
                            placeholderTextColor={colors.textMuted}
                            autoCorrect={false}
                        />
                        {!!query && (
                            <TouchableOpacity
                                onPress={() => setQuery('')}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                            </TouchableOpacity>
                        )}
                    </View>

                    <View style={styles.statusRow}>
                        {STATUS_FILTERS.map((f) => (
                            <TouchableOpacity
                                key={f.key}
                                style={[styles.segment, statusFilter === f.key && styles.segmentActive]}
                                activeOpacity={0.75}
                                onPress={() => setStatusFilter(f.key)}
                            >
                                <Text
                                    style={[
                                        styles.segmentText,
                                        statusFilter === f.key && styles.segmentTextActive,
                                    ]}
                                >
                                    {f.label}
                                </Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </View>

                {loading || loadingTowers ? (
                    <View style={styles.loadingBox}>
                        <ActivityIndicator size="large" color={colors.blue} />
                        <Text style={styles.loadingText}>Loading units…</Text>
                    </View>
                ) : (
                    <FlatList
                        data={visible}
                        keyExtractor={(item) => item.id}
                        renderItem={({ item }) => <UnitCard record={item} onPress={() => openDetails(item)} />}
                        contentContainerStyle={[
                            styles.listContent,
                            visible.length === 0 && styles.listContentEmpty,
                        ]}
                        ListHeaderComponent={
                            records.length > 0 ? (
                                <Text style={styles.summaryText}>
                                    {totals.units} units, {totals.completed} completed, {totals.pending} pending
                                    {totals.crossed ? `, ${totals.crossed} with ✗` : ''}
                                </Text>
                            ) : null
                        }
                        ListEmptyComponent={renderEmpty}
                        showsVerticalScrollIndicator={false}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={() => load(true)}
                                colors={[colors.blue]}
                                tintColor={colors.blue}
                            />
                        }
                    />
                )}

                {/* Update status
                <TouchableOpacity style={styles.fab} activeOpacity={0.85} onPress={startUpdate}>
                    <Ionicons name="add" size={22} color={colors.white} />
                    <Text style={styles.fabText}>Update Status</Text>
                </TouchableOpacity> */}
            </View>

            {/* Tower picker sheet */}
            <Modal
                visible={showTowerSheet}
                transparent
                animationType="slide"
                onRequestClose={() => { setShowTowerSheet(false); setTowerSearch(''); }}
            >
                <Pressable
                    style={styles.sheetOverlay}
                    onPress={() => { setShowTowerSheet(false); setTowerSearch(''); }}
                >
                    <Pressable
                        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
                        onPress={() => { }}
                    >
                        <View style={styles.sheetHandle} />
                        <Text style={styles.sheetTitle}>Select Tower</Text>

                        {towers.length > 6 && (
                            <View style={[styles.searchBar, styles.sheetSearch]}>
                                <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                                <TextInput
                                    style={styles.searchInput}
                                    value={towerSearch}
                                    onChangeText={setTowerSearch}
                                    placeholder="Search towers"
                                    placeholderTextColor={colors.textMuted}
                                    autoCorrect={false}
                                />
                            </View>
                        )}

                        <FlatList
                            data={filteredTowers}
                            keyExtractor={(t) => t.id}
                            keyboardShouldPersistTaps="handled"
                            renderItem={({ item }) => {
                                const selected = item.id === tower?.id;
                                return (
                                    <TouchableOpacity
                                        style={[styles.sheetRow, selected && styles.sheetRowActive]}
                                        activeOpacity={0.75}
                                        onPress={() => pickTower(item)}
                                    >
                                        <Ionicons
                                            name="business-outline"
                                            size={18}
                                            color={selected ? colors.blue : colors.textMuted}
                                        />
                                        <Text
                                            style={[styles.sheetRowText, selected && styles.sheetRowTextActive]}
                                            numberOfLines={1}
                                        >
                                            {item.name}
                                        </Text>
                                        {selected && <Ionicons name="checkmark" size={18} color={colors.blue} />}
                                    </TouchableOpacity>
                                );
                            }}
                            ListEmptyComponent={
                                <Text style={styles.sheetEmpty}>No towers match</Text>
                            }
                        />
                    </Pressable>
                </Pressable>
            </Modal>

            <BottomTabBar active="Home" onNavigate={(r) => navigation?.navigate?.(r)} />
        </SafeAreaView>
    );
}

/* =====================================================
   STYLES
   ===================================================== */

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: HEADER_BG,
    },

    body: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 54,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },

    headerBtn: {
        width: 32,
        alignItems: 'flex-start',
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.white,
    },

    /* Search + filters */
    topPanel: {
        backgroundColor: colors.white,
        paddingTop: 12,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    towerLabel: {
        marginHorizontal: 16,
        marginBottom: 6,
        fontSize: 12,
        fontWeight: '700',
        color: colors.textMuted,
    },

    towerSelect: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 46,
        marginHorizontal: 16,
        marginBottom: 10,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.blue,
        backgroundColor: colors.white,
    },

    towerSelectText: {
        flex: 1,
        marginHorizontal: 8,
        fontSize: 14,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    /* Tower picker sheet */
    sheetOverlay: {
        flex: 1,
        backgroundColor: 'rgba(10, 18, 40, 0.45)',
        justifyContent: 'flex-end',
    },

    sheet: {
        maxHeight: '75%',
        paddingTop: 8,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        backgroundColor: colors.white,
    },

    sheetHandle: {
        alignSelf: 'center',
        width: 36,
        height: 4,
        borderRadius: 2,
        marginBottom: 12,
        backgroundColor: colors.border,
    },

    sheetTitle: {
        marginHorizontal: 16,
        marginBottom: 10,
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    sheetSearch: {
        marginBottom: 8,
    },

    sheetRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    sheetRowActive: {
        backgroundColor: colors.bg,
    },

    sheetRowText: {
        flex: 1,
        fontSize: 14,
        color: colors.textPrimary,
    },

    sheetRowTextActive: {
        fontWeight: '700',
        color: colors.blue,
    },

    sheetEmpty: {
        padding: 20,
        textAlign: 'center',
        fontSize: 13,
        color: colors.textMuted,
    },

    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 44,
        marginHorizontal: 16,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.bg,
    },

    searchInput: {
        flex: 1,
        marginLeft: 8,
        fontSize: 14,
        color: colors.textPrimary,
        paddingVertical: 0,
    },

    statusRow: {
        flexDirection: 'row',
        marginHorizontal: 16,
        marginTop: 10,
        padding: 3,
        borderRadius: 10,
        backgroundColor: colors.bg,
    },

    segment: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 7,
        borderRadius: 8,
    },

    segmentActive: {
        backgroundColor: HEADER_BG,
    },

    segmentText: {
        fontSize: 12,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    segmentTextActive: {
        color: colors.white,
        fontWeight: '800',
    },

    /* List */
    listContent: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 96,
    },

    listContentEmpty: {
        flexGrow: 1,
    },

    summaryText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: colors.textSecondary,
        marginBottom: 8,
    },

    /* Card */
    card: {
        backgroundColor: colors.white,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        marginBottom: 12,
    },

    cardTop: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    thumb: {
        width: 46,
        height: 46,
        borderRadius: 8,
        backgroundColor: colors.border,
    },

    thumbEmpty: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    cardTitleWrap: {
        flex: 1,
        marginLeft: 12,
        marginRight: 8,
    },

    unitName: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    unitTower: {
        fontSize: 12.5,
        color: colors.textSecondary,
        marginTop: 3,
    },

    statusPill: {
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 6,
    },

    statusText: {
        fontSize: 11,
        fontWeight: '800',
    },

    progressRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 14,
    },

    stepBar: {
        flex: 1,
        flexDirection: 'row',
    },

    stepSeg: {
        flex: 1,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.border,
        marginRight: 3,
    },

    stepSegDone: {
        backgroundColor: colors.blue,
    },

    stepSegCross: {
        backgroundColor: RED,
    },

    progressCount: {
        marginLeft: 8,
        fontSize: 12.5,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    cardMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8,
    },

    nextStep: {
        flex: 1,
        fontSize: 12.5,
        fontWeight: '600',
        color: colors.blue,
    },

    crossTag: {
        flexDirection: 'row',
        alignItems: 'center',
        maxWidth: '55%',
        marginLeft: 8,
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: colors.redBg,
    },

    crossTagText: {
        marginLeft: 3,
        fontSize: 11,
        fontWeight: '700',
        color: RED,
    },

    cardFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    footerText: {
        flex: 1,
        marginLeft: 5,
        fontSize: 11.5,
        color: colors.textMuted,
    },

    /* Loading / empty */
    loadingBox: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingBottom: 60,
    },

    loadingText: {
        marginTop: 12,
        fontSize: 14,
        color: colors.textSecondary,
    },

    emptyBox: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        paddingBottom: 60,
    },

    emptyTitle: {
        marginTop: 12,
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    emptyText: {
        marginTop: 6,
        fontSize: 13,
        color: colors.textSecondary,
        textAlign: 'center',
        lineHeight: 19,
    },

    emptyButton: {
        marginTop: 16,
        paddingHorizontal: 22,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: colors.blue,
    },

    emptyButtonText: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.white,
    },

    /* Update button */
    fab: {
        position: 'absolute',
        right: 16,
        bottom: 18,
        flexDirection: 'row',
        alignItems: 'center',
        height: 48,
        paddingLeft: 14,
        paddingRight: 18,
        borderRadius: 24,
        backgroundColor: colors.blue,
        elevation: 5,
        shadowColor: colors.blue,
        shadowOpacity: 0.3,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
    },

    fabText: {
        marginLeft: 6,
        fontSize: 14.5,
        fontWeight: '800',
        color: colors.white,
    },
});