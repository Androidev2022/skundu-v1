/**
 * DPRList.js
 * -------------------------------------------------------------
 * Lists submitted Daily Progress Reports (DPR).
 * Each row shows the same data captured on the DPR form:
 * project, tower, safety module data, note and photos.
 * -------------------------------------------------------------
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    FlatList,
    TouchableOpacity,
    StyleSheet,
    StatusBar,
    RefreshControl,
    ActivityIndicator,
    Modal,
    Pressable,
    ScrollView,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

import { BASE_URL } from '../config';

// Navy app bar, same as the dashboard and the DPR form.
const HEADER_BG = colors.navy ?? '#16296B';

/* =====================================================
   MOCK DATA
   Same fields as the DPR form. Dates are relative to
   today so the Today / This week filters show results.
   ===================================================== */

const daysAgo = (n, hour = 9, minute = 15) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
};

const MOCK_DPRS = [
    {
        id: '1024',
        dprNo: 'DPR-1024',
        project: 'Summit Plaza',
        tower: 'Test Tower 1001',
        date: daysAgo(0, 9, 15),
        submittedBy: 'Rohit Singh',
        safetyScore: 92,
        toolboxTalk: { done: true, time: '06:30 AM' },
        dlr: { present: 48, total: 52 },
        incidents: 0,
        openObservations: 2,
        note: 'Slab shuttering on L4 completed. Rebar tying started on grid C–F.',
        photos: 3,
    },
    {
        id: '1023',
        dprNo: 'DPR-1023',
        project: 'Summit Plaza',
        tower: 'Tower B',
        date: daysAgo(1, 18, 40),
        submittedBy: 'Rohit Singh',
        safetyScore: 78,
        toolboxTalk: { done: true, time: '07:00 AM' },
        dlr: { present: 39, total: 50 },
        incidents: 1,
        openObservations: 4,
        note: 'Minor hand injury at the cutting yard, first aid given. Work resumed after 30 min.',
        photos: 5,
    },
    {
        id: '1022',
        dprNo: 'DPR-1022',
        project: 'Greenfield Business Park',
        tower: 'Tower A',
        date: daysAgo(2, 17, 5),
        submittedBy: 'Anita Sharma',
        safetyScore: 95,
        toolboxTalk: { done: true, time: '06:45 AM' },
        dlr: { present: 60, total: 60 },
        incidents: 0,
        openObservations: 0,
        note: '',
        photos: 2,
    },
    {
        id: '1021',
        dprNo: 'DPR-1021',
        project: 'Riverside Tech Campus',
        tower: 'Podium Block',
        date: daysAgo(4, 16, 20),
        submittedBy: 'Rohit Singh',
        safetyScore: 64,
        toolboxTalk: { done: false, time: null },
        dlr: { present: 22, total: 35 },
        incidents: 2,
        openObservations: 6,
        note: 'Toolbox talk missed due to late crew arrival. Edge protection pending on east side.',
        photos: 0,
    },
    {
        id: '1020',
        dprNo: 'DPR-1020',
        project: 'Northgate Residency',
        tower: 'Tower C',
        date: daysAgo(9, 18, 0),
        submittedBy: 'Anita Sharma',
        safetyScore: 88,
        toolboxTalk: { done: true, time: '06:30 AM' },
        dlr: { present: 41, total: 45 },
        incidents: 0,
        openObservations: 1,
        note: 'Blockwork on floors 6–7 in progress.',
        photos: 4,
    },
];

const mapApiDpr = (item) => {
    const dprNo = item.dpr_no || item.dprNo || (item.id ? `DPR-${item.id}` : 'DPR');
    const project = item.project?.name || item.tower?.project?.name || item.project_name || item.project || (item.tower?.name ? `${item.tower.name} DPR` : 'DPR Report');
    const tower = item.tower?.name || item.tower_name || (item.tower_id ? `Tower #${item.tower_id}` : item.tower || '—');
    const submittedBy = item.user?.name || item.submitted_by || item.submittedBy || 'Site Engineer';
    const completionPct = parseFloat(item.completion_pct) || 0;

    // Note or issues
    let note = item.issues || item.note || item.remarks || '';
    if (!note && item.units_snapshot) {
        const lines = String(item.units_snapshot).split('\n').filter(Boolean);
        const stageLine = lines.find((l) => l.includes('Completion:')) || lines[0] || '';
        if (stageLine) note = stageLine.trim();
    }

    const workforceCount = Number(item.workforce_count ?? item.dlr?.present ?? item.manpower_present ?? 0);

    const photosCount = Number(
        item.photos_count ??
        (Array.isArray(item.photos) ? item.photos.length :
        (Array.isArray(item.attachments) ? item.attachments.length :
        (Array.isArray(item.files) ? item.files.length :
        (typeof item.photos === 'number' ? item.photos : 0))))
    );

    return {
        ...item,
        id: String(item.id),
        dprNo,
        project,
        tower,
        tower_id: item.tower_id || item.tower?.id,
        date: item.date || item.created_at || new Date().toISOString(),
        submittedAt: item.submitted_at || item.created_at || item.updated_at || null,
        submittedBy,
        completionPct,
        workforceCount,
        status: (item.status || 'draft').toLowerCase(),
        weather: item.weather || null,
        note,
        photosCount,
        photos: item.photos || item.attachments || item.files || [],
    };
};

const fetchDprListApi = async () => {
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

    const res = await fetch(`${BASE_URL}/api/dprs?per_page=100`, {
        headers: {
            Accept: 'application/json',
            ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
        },
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok || json?.success === false) {
        throw new Error(json?.message || `Failed to load DPRs (Status ${res.status})`);
    }

    const raw = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data?.data)
        ? json.data.data
        : Array.isArray(json?.data)
        ? json.data
        : Array.isArray(json)
        ? json
        : [];

    return raw.map(mapApiDpr);
};

import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

const fetchTowersApi = async (projectId) => {
    try {
        const token = await SecureStore.getItemAsync('auth_token');
        const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

        const url = projectId
            ? `${BASE_URL}/api/towers?project_id=${projectId}&per_page=100`
            : `${BASE_URL}/api/towers?per_page=100`;

        const res = await fetch(url, {
            headers: {
                Accept: 'application/json',
                ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
            },
        });
        const json = await res.json().catch(() => ({}));

        const rawList = Array.isArray(json?.data?.items)
            ? json.data.items
            : Array.isArray(json?.data)
                ? json.data
                : Array.isArray(json?.data?.data)
                    ? json.data.data
                    : Array.isArray(json)
                        ? json
                        : [];

        const filtered = filterTowersByProject(rawList, projectId);

        if (filtered.length > 0) {
            return filtered.map((t) => ({
                id: String(t.id),
                name: t.name || t.code || `Tower #${t.id}`,
            }));
        }
    } catch (_) {
        // Fallback gracefully
    }
    return [];
};

/* =====================================================
   HELPERS
   ===================================================== */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseIsoDate = (iso) => {
    if (!iso) return new Date();
    if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
        const [y, m, d] = iso.trim().split('-').map(Number);
        return new Date(y, m - 1, d);
    }
    const d = new Date(iso);
    return isNaN(d.getTime()) ? new Date() : d;
};

const formatTime = (iso) => {
    if (!iso) return '';
    if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
        return '';
    }
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
};

const isToday = (iso) => {
    if (!iso) return false;
    const itemD = parseIsoDate(iso);
    const now = new Date();
    return (
        itemD.getFullYear() === now.getFullYear() &&
        itemD.getMonth() === now.getMonth() &&
        itemD.getDate() === now.getDate()
    );
};

const isWithinDays = (iso, days) => {
    if (!iso) return false;
    const itemD = parseIsoDate(iso);
    const now = new Date();
    const diff = now.getTime() - itemD.getTime();
    return diff >= 0 && diff < days * 86400000;
};

const dayLabel = (iso) => {
    if (!iso) return '—';
    if (isToday(iso)) return 'Today';
    if (isWithinDays(iso, 2)) return 'Yesterday';
    const d = parseIsoDate(iso);
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/** Colour band for completion / safety score. */
const scoreTone = (score) => {
    if (score >= 90) return { color: colors.green, bg: colors.greenBg };
    if (score >= 40) return { color: colors.blue, bg: colors.blueLight };
    if (score > 0) return { color: colors.amber, bg: colors.amberBg };
    return { color: colors.textSecondary, bg: colors.bg };
};

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'This week' },
    { key: 'incidents', label: 'With incidents' },
];

/* =====================================================
   PIECES
   ===================================================== */

function DateStub({ iso }) {
    const d = parseIsoDate(iso);
    const today = isToday(iso);

    return (
        <View style={[styles.dateStub, today && styles.dateStubToday]}>
            <Text style={[styles.dateDay, today && styles.dateTextToday]}>{d.getDate()}</Text>
            <Text style={[styles.dateMonth, today && styles.dateTextToday]}>
                {MONTHS[d.getMonth()]}
            </Text>
        </View>
    );
}

function Metric({ icon, label, value, color = colors.textPrimary }) {
    return (
        <View style={styles.metric}>
            <MaterialCommunityIcons name={icon} size={15} color={colors.textMuted} />
            <View style={styles.metricText}>
                <Text style={[styles.metricValue, { color }]} numberOfLines={1}>
                    {value}
                </Text>
                <Text style={styles.metricLabel} numberOfLines={1}>
                    {label}
                </Text>
            </View>
        </View>
    );
}

function DprCard({ item, onPress }) {
    const compNumber = item.completionPct ?? (parseFloat(item.completion_pct) || 0);
    const tone = scoreTone(compNumber);
    const statusKey = (item.status || 'draft').toLowerCase();
    const statusLabel = statusKey === 'submitted' ? 'Submitted' : statusKey === 'approved' ? 'Approved' : 'Draft';
    
    // Format time only if we have a real timestamp (submittedAt or created_at)
    const timeStr = formatTime(item.submittedAt || item.created_at || item.updated_at);
    const dateStr = dayLabel(item.date || item.created_at);

    return (
        <TouchableOpacity style={styles.card} activeOpacity={0.75} onPress={onPress}>
            {/* Top: date, project, completion score */}
            <View style={styles.cardTop}>
                <DateStub iso={item.date} />

                <View style={styles.cardTitleWrap}>
                    <Text style={styles.projectName} numberOfLines={1}>
                        {item.project}
                    </Text>

                    <View style={styles.towerRow}>
                        <MaterialCommunityIcons
                            name="office-building-outline"
                            size={14}
                            color={colors.textSecondary}
                        />
                        <Text style={styles.towerText} numberOfLines={1}>
                            {item.tower}
                        </Text>
                    </View>

                    <Text style={styles.dprNo}>{item.dprNo}</Text>
                </View>

                <View style={[styles.scoreBadge, { backgroundColor: tone.bg }]}>
                    <Text style={[styles.scoreValue, { color: tone.color }]}>
                        {compNumber.toFixed(0)}%
                    </Text>
                    <Text style={[styles.scoreOutOf, { color: tone.color }]}>done</Text>
                </View>
            </View>

            {/* Real API metrics */}
            <View style={styles.metricsRow}>
                <Metric
                    icon="progress-check"
                    label="Completion"
                    value={`${compNumber.toFixed(1)}%`}
                    color={colors.blue}
                />
                <Metric
                    icon="account-group-outline"
                    label="Workforce"
                    value={`${item.workforceCount ?? 0} Workers`}
                    color={colors.textPrimary}
                />
                <Metric
                    icon="shield-check-outline"
                    label="Status"
                    value={statusLabel}
                    color={statusKey === 'submitted' || statusKey === 'approved' ? colors.green : colors.amber}
                />
                <Metric
                    icon="weather-partly-cloudy"
                    label="Weather"
                    value={item.weather || 'Normal'}
                    color={colors.textPrimary}
                />
            </View>

            {/* Note */}
            {!!item.note && (
                <Text style={styles.note} numberOfLines={2}>
                    {item.note}
                </Text>
            )}

            {/* Footer */}
            <View style={styles.cardFooter}>
                <View style={styles.footerLeft}>
                    <Ionicons
                        name="images-outline"
                        size={14}
                        color={item.photosCount > 0 ? colors.blue : colors.textMuted}
                    />
                    <Text style={[styles.footerText, item.photosCount > 0 && styles.footerTextActive]}>
                        {item.photosCount > 0
                            ? `${item.photosCount} ${item.photosCount === 1 ? 'photo' : 'photos'}`
                            : 'No photos'}
                    </Text>
                </View>

                <Text style={styles.footerMeta} numberOfLines={1}>
                    {item.submittedBy}, {dateStr}{timeStr ? ` ${timeStr}` : ''}
                </Text>

                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
        </TouchableOpacity>
    );
}

/* =====================================================
   TOWER SELECTOR & MODAL COMPONENTS
   ===================================================== */

function TowerSelectorCard({ tower, empty, onPress }) {
    return (
        <TouchableOpacity
            style={styles.towerCard}
            activeOpacity={0.8}
            onPress={onPress}
        >
            <View style={styles.towerIconWrap}>
                <MaterialCommunityIcons name="office-building" size={20} color={colors.blue} />
            </View>
            <View style={styles.towerTextWrap}>
                <Text style={styles.towerLabel}>Tower</Text>
                <Text style={styles.towerValue} numberOfLines={1}>
                    {tower ? tower.name : empty ? 'No towers' : 'Select Tower'}
                </Text>
            </View>
            <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
        </TouchableOpacity>
    );
}

function TowerPickerModal({ visible, towers, selected, onSelect, onClose }) {
    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <Pressable style={styles.dialogOverlay} onPress={onClose}>
                <Pressable style={styles.dialog} onPress={() => {}}>
                    <View style={styles.dialogHeader}>
                        <Text style={styles.dialogTitle}>Select Tower</Text>
                        <TouchableOpacity
                            onPress={onClose}
                            activeOpacity={0.7}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                            <Ionicons name="close" size={22} color={colors.textSecondary} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        style={styles.dialogList}
                        contentContainerStyle={styles.dialogListContent}
                        showsVerticalScrollIndicator={false}
                        bounces={false}
                    >
                        {towers.map((tower) => {
                            const isSelected = String(tower.id) === String(selected?.id);
                            return (
                                <TouchableOpacity
                                    key={tower.id}
                                    style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                    activeOpacity={0.7}
                                    onPress={() => onSelect(tower)}
                                >
                                    <View style={styles.dialogRowText}>
                                        <Text
                                            style={[
                                                styles.dialogRowTitle,
                                                isSelected && { color: colors.blue },
                                            ]}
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

                                    <Ionicons
                                        name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                                        size={20}
                                        color={isSelected ? colors.blue : colors.border}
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

/* =====================================================
   SCREEN
   ===================================================== */

/** Roles that can only VIEW reports — no submission allowed. */
const READ_ONLY_ROLES = ['pmo', 'pmo_head', 'pmo-head', 'pc', 'project_coordinator'];

export default function DPRList({ navigation, route }) {
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    const [towers, setTowers] = useState([]);
    const [towersLoaded, setTowersLoaded] = useState(false);
    const [selectedTower, setSelectedTower] = useState(
        route?.params?.tower ?? route?.params?.site?.tower ?? null
    );
    const [showTowerModal, setShowTowerModal] = useState(false);

    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');

    // Hide create-DPR actions for PMO / PC roles
    const [canCreate, setCanCreate] = useState(false);
    useEffect(() => {
        SecureStore.getItemAsync('auth_user').then((raw) => {
            try {
                const user = raw ? JSON.parse(raw) : null;
                const role = (user?.roles?.[0] ?? '').toLowerCase().trim();
                setCanCreate(!READ_ONLY_ROLES.includes(role));
            } catch (_) {
                setCanCreate(true); // default to allowing if parse fails
            }
        });
    }, []);

    const load = useCallback(async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        try {
            const apiItems = await fetchDprListApi();
            setItems(apiItems);
        } catch (e) {
            console.warn('[DPRList] Fetch error:', e);
            setError(e?.message || 'Could not load reports. Check your connection and try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // Fetch the selected project's towers. Towers named in loaded DPRs are not
    // added: /api/dprs covers every project, so they'd leak other projects' towers.
    useEffect(() => {
        let isMounted = true;
        (async () => {
            const selProj = await getSelectedProject(route?.params);
            const apiTowers = await fetchTowersApi(selProj?.id);
            if (!isMounted) return;

            const list = apiTowers.filter(
                (t) => t.id !== 'ALL' && t.id !== 'all' && t.name !== 'All Towers'
            );
            setTowers(list);
            setTowersLoaded(true);
            if (list.length > 0) {
                setSelectedTower((prev) => (!prev || prev.id === 'ALL' ? list[0] : prev));
            }
        })();
        return () => {
            isMounted = false;
        };
    }, [items, route?.params]);

    // Reload when coming back from the DPR form, so a new report shows up.
    useEffect(() => {
        const unsubscribe = navigation?.addListener?.('focus', () => load(true));
        return unsubscribe;
    }, [navigation, load]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();

        return items
            .filter((d) => {
                // /api/dprs isn't filtered by project: no tower means show nothing
                if (!selectedTower) return false;
                if (selectedTower.id === 'ALL') return true;
                const selId = String(selectedTower.id).toLowerCase();
                const selName = String(selectedTower.name).toLowerCase();
                const itemTowerId = d.tower_id ? String(d.tower_id).toLowerCase() : '';
                const itemTowerName = d.tower ? String(d.tower).toLowerCase() : '';
                return itemTowerId === selId || itemTowerName === selName;
            })
            .filter((d) => {
                if (filter === 'today') return isToday(d.date);
                if (filter === 'week') return isWithinDays(d.date, 7);
                if (filter === 'incidents') return d.incidents > 0;
                return true;
            })
            .filter((d) => {
                if (!q) return true;
                return [d.project, d.tower, d.dprNo, d.note, d.submittedBy]
                    .filter(Boolean)
                    .some((field) => field.toLowerCase().includes(q));
            })
            .sort((a, b) => parseIsoDate(b.date || b.created_at) - parseIsoDate(a.date || a.created_at));
    }, [items, selectedTower, query, filter]);

    const openDpr = (dpr) => navigation?.navigate?.('DPRDetail', { dpr });
    const createDpr = () => navigation?.navigate?.('DailyProgresReportMain');

    const renderEmpty = () => {
        if (loading) return null;

        if (error) {
            return (
                <View style={styles.emptyBox}>
                    <Ionicons name="cloud-offline-outline" size={34} color={colors.red} />
                    <Text style={styles.emptyTitle}>Reports didn't load</Text>
                    <Text style={styles.emptyText}>{error}</Text>
                    <TouchableOpacity style={styles.emptyButton} onPress={() => load()} activeOpacity={0.8}>
                        <Text style={styles.emptyButtonText}>Try again</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        const filtered = query.trim() || filter !== 'all' || (selectedTower && selectedTower.id !== 'ALL');

        return (
            <View style={styles.emptyBox}>
                <MaterialCommunityIcons name="clipboard-text-outline" size={36} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>
                    {filtered ? 'No reports match' : 'No reports yet'}
                </Text>
                <Text style={styles.emptyText}>
                    {filtered
                        ? 'Try another search or switch the filter to All.'
                        : "Submit today's DPR to start the list."}
                </Text>
                {!filtered && canCreate && (
                    <TouchableOpacity style={styles.emptyButton} onPress={createDpr} activeOpacity={0.8}>
                        <Text style={styles.emptyButtonText}>New DPR</Text>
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

                <Text style={styles.headerTitle}>Daily Progress Reports</Text>

                <View style={styles.headerBtn} />
            </View>

            <View style={styles.body}>
                {/* Search & Top Tower Selector */}
                <View style={styles.searchWrap}>
                    <TowerSelectorCard
                        tower={selectedTower}
                        empty={towersLoaded && towers.length === 0}
                        onPress={() => {
                            if (towersLoaded && towers.length === 0) return;
                            setShowTowerModal(true);
                        }}
                    />

                    <View style={styles.searchBar}>
                        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                        <TextInput
                            style={styles.searchInput}
                            value={query}
                            onChangeText={setQuery}
                            placeholder="Search project, tower or note"
                            placeholderTextColor={colors.textMuted}
                            autoCorrect={false}
                            returnKeyType="search"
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

                    {/* Filters */}
                    <View style={styles.filterRow}>
                        {FILTERS.map((f) => {
                            const active = filter === f.key;
                            return (
                                <TouchableOpacity
                                    key={f.key}
                                    style={[styles.filterChip, active && styles.filterChipActive]}
                                    activeOpacity={0.75}
                                    onPress={() => setFilter(f.key)}
                                >
                                    <Text style={[styles.filterText, active && styles.filterTextActive]}>
                                        {f.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                {loading ? (
                    <View style={styles.loadingBox}>
                        <ActivityIndicator size="large" color={colors.blue} />
                        <Text style={styles.loadingText}>Loading reports…</Text>
                    </View>
                ) : (
                    <FlatList
                        data={visible}
                        keyExtractor={(item) => item.id}
                        renderItem={({ item }) => <DprCard item={item} onPress={() => openDpr(item)} />}
                        contentContainerStyle={[
                            styles.listContent,
                            visible.length === 0 && styles.listContentEmpty,
                        ]}
                        ListHeaderComponent={
                            visible.length > 0 ? (
                                <Text style={styles.countText}>
                                    {visible.length} {visible.length === 1 ? 'report' : 'reports'}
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
            </View>

            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                onSelect={(t) => {
                    setSelectedTower(t);
                    setShowTowerModal(false);
                }}
                onClose={() => setShowTowerModal(false)}
            />

            <BottomTabBar active="Sites" onNavigate={(route) => navigation?.navigate?.(route)} />
        </SafeAreaView>
    );
}

/* =====================================================
   STYLES
   ===================================================== */

const styles = StyleSheet.create({
    // Navy, so the status bar strip above the header matches it.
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
        height: 56,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },

    headerBtn: {
        width: 32,
        alignItems: 'flex-start',
    },

    headerTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: colors.white,
    },

    /* Search + filters */
    searchWrap: {
        backgroundColor: colors.white,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    /* Tower Selector Card */
    towerCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: 10,
    },

    towerIconWrap: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: colors.blueLight ?? '#E8F0FE',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },

    towerTextWrap: {
        flex: 1,
    },

    towerLabel: {
        fontSize: 10.5,
        fontWeight: '700',
        color: colors.textSecondary,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },

    towerValue: {
        fontSize: 14,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 1,
    },

    /* Tower popup modal */
    dialogOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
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

    dialogTitle: {
        fontSize: 15.5,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    dialogList: {
        paddingHorizontal: 16,
    },

    dialogListContent: {
        paddingBottom: 16,
    },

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
        backgroundColor: colors.blueLight ?? '#E8F0FE',
    },

    dialogRowText: {
        flex: 1,
        marginRight: 10,
    },

    dialogRowTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    dialogRowMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 2,
    },

    searchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 44,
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

    filterRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 10,
    },

    filterChip: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
        marginRight: 8,
        marginBottom: 4,
    },

    filterChipActive: {
        borderColor: HEADER_BG,
        backgroundColor: HEADER_BG,
    },

    filterText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    filterTextActive: {
        color: colors.white,
    },

    /* List */
    listContent: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 96, // room for the New DPR button
    },

    listContentEmpty: {
        flexGrow: 1,
    },

    countText: {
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
        alignItems: 'flex-start',
    },

    dateStub: {
        width: 48,
        paddingVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
        backgroundColor: colors.bg,
    },

    dateStubToday: {
        backgroundColor: HEADER_BG,
        borderColor: HEADER_BG,
    },

    dateDay: {
        fontSize: 19,
        fontWeight: '800',
        color: colors.textPrimary,
        lineHeight: 22,
    },

    dateMonth: {
        fontSize: 11,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    dateTextToday: {
        color: colors.white,
    },

    cardTitleWrap: {
        flex: 1,
        marginLeft: 12,
        marginRight: 10,
    },

    projectName: {
        fontSize: 15.5,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    towerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 3,
    },

    towerText: {
        flex: 1,
        marginLeft: 4,
        fontSize: 13,
        color: colors.textSecondary,
    },

    dprNo: {
        fontSize: 11.5,
        color: colors.textMuted,
        marginTop: 3,
    },

    scoreBadge: {
        flexDirection: 'row',
        alignItems: 'baseline',
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: 8,
    },

    scoreValue: {
        fontSize: 17,
        fontWeight: '800',
    },

    scoreOutOf: {
        fontSize: 10.5,
        fontWeight: '700',
        marginLeft: 1,
    },

    /* Metrics */
    metricsRow: {
        flexDirection: 'row',
        marginTop: 14,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    metric: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'flex-start',
    },

    metricText: {
        flex: 1,
        marginLeft: 4,
    },

    metricValue: {
        fontSize: 12.5,
        fontWeight: '800',
    },

    metricLabel: {
        fontSize: 10.5,
        color: colors.textSecondary,
        marginTop: 1,
    },

    note: {
        marginTop: 12,
        fontSize: 13,
        lineHeight: 19,
        color: colors.textSecondary,
    },

    /* Footer */
    cardFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
    },

    footerLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        marginRight: 10,
    },

    footerText: {
        marginLeft: 5,
        fontSize: 12,
        color: colors.textMuted,
    },

    footerTextActive: {
        color: colors.blue,
        fontWeight: '600',
    },

    footerMeta: {
        flex: 1,
        fontSize: 12,
        color: colors.textMuted,
        textAlign: 'right',
        marginRight: 4,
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

    /* New DPR button */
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