/**
 * DLRList.js
 * -------------------------------------------------------------
 * Lists submitted Daily Labour Reports (DLR).
 * Each card shows the report date, tower, planned vs actual
 * labour and, when expanded, every labour row and the comment
 * exactly as entered on the DLR Entry screen.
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
    LayoutAnimation,
    Modal,
    Pressable,
    ScrollView,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

import { BASE_URL as API_BASE } from '../config';

// Navy app bar, same as the dashboard and the other list pages.
const HEADER_BG = colors.navy ?? '#16296B';
const RED = colors.red ?? '#DC2626';

// true  -> show the sample reports below (no API call)
// false -> load from GET /api/dlrs
const USE_SAMPLE_DATA = false;



/* =====================================================
   SAMPLE DATA
   Same shape the screen uses after mapping the API.
   The first one is the report submitted in the video.
   ===================================================== */

const todayAt = (daysBack, hour = 11, minute = 38) => {
    const d = new Date();
    d.setDate(d.getDate() - daysBack);
    d.setHours(hour, minute, 0, 0);
    return d;
};

const ymd = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const SAMPLE_DLRS = [
    {
        id: 'dlr-3',
        date: ymd(todayAt(0)),
        tower: 'Tower B',
        submittedBy: 'Amit Kumar',
        submittedAt: todayAt(0).toISOString(),
        notes: 'Kvigkgkv',
        lines: [
            { category: 'Riggers / Helpers', contractor: 'HydroTech Services', planned: 3, actual: 2 },
            { category: 'Welders', contractor: 'HydroTech Services', planned: 5, actual: 1 },
            { category: 'Electricians', contractor: 'PowerTech Solutions', planned: 11, actual: 5 },
        ],
    },
    {
        id: 'dlr-2',
        date: ymd(todayAt(1)),
        tower: 'Tower A',
        submittedBy: 'Rohit Singh',
        submittedAt: todayAt(1, 18, 5).toISOString(),
        notes: 'Full crew on site. Podium formwork shifted to L5.',
        lines: [
            { category: 'Installation Technicians', contractor: 'XYZ Installations', planned: 12, actual: 12 },
            { category: 'Hydraulic Unit Technicians', contractor: 'HydroTech Services', planned: 4, actual: 4 },
            { category: 'Safety Personnel', contractor: 'UFS Safety Services', planned: 2, actual: 2 },
        ],
    },
    {
        id: 'dlr-1',
        date: ymd(todayAt(4)),
        tower: 'Podium Block',
        submittedBy: 'Rohit Singh',
        submittedAt: todayAt(4, 17, 20).toISOString(),
        notes: '',
        lines: [
            { category: 'Riggers / Helpers', contractor: 'XYZ Installations', planned: 10, actual: 8 },
            { category: 'Welders', contractor: 'PowerTech Solutions', planned: 3, actual: 3 },
        ],
    },
];

/* =====================================================
   API
   ===================================================== */

const CATEGORY_NAMES = {
    'installation_technicians': 'Installation Technicians',
    'hydraulic_unit_technicians': 'Hydraulic Unit Technicians',
    'riggers_helpers': 'Riggers / Helpers',
    'electricians': 'Electricians',
    'welders': 'Welders',
    'safety_personnel': 'Safety Personnel',
};

// "riggers_helpers" -> "Riggers / Helpers"
const prettyCategory = (value) => {
    if (!value) return '—';
    if (CATEGORY_NAMES[value]) return CATEGORY_NAMES[value];
    if (/[A-Z ]/.test(value)) return value; // already readable
    return value
        .split('_')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
};

/** Maps one API record to the shape this screen uses. Tolerant of field names. */
const mapApiDlr = (d) => {
    const plannedTotal = Number(d.planned_total ?? d.planned_count ?? 0);
    const actualTotal = Number(d.actual_total ?? d.actual_count ?? 0);
    const rawLines = d.lines ?? d.items ?? [];
    const lines = rawLines.map((l) => ({
        category: prettyCategory(l.labour_category ?? l.category),
        contractor: l.contractor_name ?? l.contractor?.name ?? '—',
        planned: Number(l.planned_count ?? l.planned ?? 0),
        actual: Number(l.actual_count ?? l.actual ?? 0),
    }));

    return {
        id: String(d.id),
        date: (d.date ?? d.report_date ?? '').slice(0, 10),
        tower_id: d.tower_id ?? d.tower?.id ?? null,
        tower: d.tower?.name ?? d.tower_name ?? (d.tower_id ? `Tower #${d.tower_id}` : '—'),
        submittedBy: d.raiser?.name ?? d.user?.name ?? d.created_by?.name ?? d.submitted_by ?? '',
        submittedAt: d.submitted_at ?? d.created_at ?? null,
        notes: d.notes ?? '',
        plannedTotal,
        actualTotal,
        attendancePct: d.attendance_pct != null ? Number(d.attendance_pct) : null,
        linesCount: Number(d.lines_count ?? lines.length),
        linesLoading: false,
        linesFetched: lines.length > 0,
        lines,
    };
};

const apiErrorMessage = (json, status) => {
    const fieldErrors = json?.errors ? Object.values(json.errors).flat().filter(Boolean) : [];
    if (fieldErrors.length) return fieldErrors.join('\n');
    return json?.message || `Server error (${status})`;
};

const fetchDlrs = async () => {
    if (USE_SAMPLE_DATA) {
        await new Promise((r) => setTimeout(r, 400));
        return SAMPLE_DLRS;
    }

    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

    const res = await fetch(`${API_BASE}/api/dlrs?per_page=100`, {
        headers: {
            Accept: 'application/json',
            ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
        },
    });
    const json = await res.json().catch(() => ({}));

    if (!res.ok || json?.success === false) {
        throw new Error(apiErrorMessage(json, res.status));
    }

    const raw = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data?.data)
            ? json.data.data
            : Array.isArray(json?.data)
                ? json.data
                : [];

    return raw.map(mapApiDlr);
};

const fetchDlrDetails = async (id) => {
    try {
        const token = await SecureStore.getItemAsync('auth_token');
        const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

        const res = await fetch(`${API_BASE}/api/dlrs/${id}`, {
            headers: {
                Accept: 'application/json',
                ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
            },
        });
        const json = await res.json().catch(() => ({}));

        if (res.ok && json?.data) {
            const d = json.data;
            const rawLines = d.lines ?? d.items ?? d.line_items ?? [];
            return rawLines.map((l) => ({
                category: prettyCategory(l.labour_category ?? l.category),
                contractor: l.contractor_name ?? l.contractor?.name ?? '—',
                planned: Number(l.planned_count ?? l.planned ?? 0),
                actual: Number(l.actual_count ?? l.actual ?? 0),
            }));
        }
    } catch (_) {}
    return null;
};

const fetchTowersApi = async (projectId) => {
    try {
        const token = await SecureStore.getItemAsync('auth_token');
        const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

        const url = projectId
            ? `${API_BASE}/api/towers?project_id=${projectId}&per_page=100`
            : `${API_BASE}/api/towers?per_page=100`;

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

// "2026-09-28" -> local Date (avoids the UTC shift of new Date('2026-09-28'))
const parseYmd = (value) => {
    const [y, m, d] = String(value).split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
};

const startOfToday = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
};

const daysFromToday = (ymdValue) => {
    const d = parseYmd(ymdValue);
    if (!d) return Infinity;
    return Math.round((startOfToday() - d) / 86400000);
};

const formatTime = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
};

const summarise = (dlr) => {
    let planned = dlr.lines.reduce((sum, l) => sum + (l.planned || 0), 0);
    let actual = dlr.lines.reduce((sum, l) => sum + (l.actual || 0), 0);

    if (!planned && dlr.plannedTotal) planned = dlr.plannedTotal;
    if (!actual && dlr.actualTotal) actual = dlr.actualTotal;

    const percent = dlr.attendancePct != null && dlr.attendancePct > 0
        ? Math.round(dlr.attendancePct)
        : (planned > 0 ? Math.round((actual / planned) * 100) : 0);

    const contractors = new Set(dlr.lines.map((l) => l.contractor).filter((c) => c && c !== '—')).size;

    let tone;
    if (percent >= 90) tone = { color: colors.green, bg: colors.greenBg };
    else if (percent >= 70) tone = { color: colors.amber, bg: colors.amberBg };
    else tone = { color: RED, bg: colors.redBg };

    return { planned, actual, percent, contractors, short: actual < planned, tone };
};

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'This week' },
    { key: 'short', label: 'Short staffed' },
];

/* =====================================================
   PIECES
   ===================================================== */

function DateStub({ ymdValue }) {
    const d = parseYmd(ymdValue);
    const today = daysFromToday(ymdValue) === 0;

    return (
        <View style={[styles.dateStub, today && styles.dateStubToday]}>
            <Text style={[styles.dateDay, today && styles.dateTextToday]}>{d ? d.getDate() : '–'}</Text>
            <Text style={[styles.dateMonth, today && styles.dateTextToday]}>
                {d ? MONTHS[d.getMonth()] : ''}
            </Text>
        </View>
    );
}

function DlrCard({ dlr, expanded, onToggle }) {
    const s = summarise(dlr);
    const days = daysFromToday(dlr.date);
    const dayText = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : null;
    const d = parseYmd(dlr.date);
    const dateText = dayText ?? (d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '');

    return (
        <TouchableOpacity style={styles.card} activeOpacity={0.8} onPress={onToggle}>
            {/* Top */}
            <View style={styles.cardTop}>
                <DateStub ymdValue={dlr.date} />

                <View style={styles.titleWrap}>
                    <Text style={styles.towerName} numberOfLines={1}>
                        {dlr.tower}
                    </Text>
                    <Text style={styles.subText} numberOfLines={1}>
                        {dlr.lines.length || dlr.linesCount || 0}{' '}
                        {(dlr.lines.length || dlr.linesCount) === 1 ? 'category' : 'categories'}
                        {s.contractors > 0
                            ? `, ${s.contractors} ${s.contractors === 1 ? 'contractor' : 'contractors'}`
                            : ''}
                    </Text>
                </View>

                <View style={styles.countWrap}>
                    <Text style={styles.countBig}>
                        {s.actual}
                        <Text style={styles.countOf}>/{s.planned}</Text>
                    </Text>
                    <Text style={styles.countLabel}>present</Text>
                </View>
            </View>

            {/* Attendance bar */}
            <View style={styles.attRow}>
                <View style={styles.attTrack}>
                    <View
                        style={[
                            styles.attFill,
                            { width: `${Math.min(s.percent, 100)}%`, backgroundColor: s.tone.color },
                        ]}
                    />
                </View>
                <View style={[styles.percentPill, { backgroundColor: s.tone.bg }]}>
                    <Text style={[styles.percentText, { color: s.tone.color }]}>{s.percent}%</Text>
                </View>
            </View>

            {/* Expanded: labour rows + comment */}
            {expanded && (
                <View style={styles.detail}>
                    {dlr.linesLoading ? (
                        <View style={{ padding: 18, alignItems: 'center' }}>
                            <ActivityIndicator size="small" color={colors.blue} />
                            <Text style={{ marginTop: 6, fontSize: 12, color: colors.textSecondary }}>
                                Loading detailed labour rows…
                            </Text>
                        </View>
                    ) : (
                        <>
                            <View style={styles.tableHead}>
                                <Text style={[styles.th, styles.cCategory]}>Labour category</Text>
                                <Text style={[styles.th, styles.cContractor]}>Contractor</Text>
                                <Text style={[styles.th, styles.cNum]}>Plan</Text>
                                <Text style={[styles.th, styles.cNum]}>Actual</Text>
                            </View>

                            {dlr.lines.length === 0 ? (
                                <View style={{ padding: 14, alignItems: 'center' }}>
                                    <Text style={{ fontSize: 12.5, color: colors.textSecondary }}>
                                        No detailed labour rows recorded.
                                    </Text>
                                </View>
                            ) : (
                                dlr.lines.map((line, i) => {
                                    const lineShort = line.actual < line.planned;
                                    return (
                                        <View key={`${dlr.id}-${i}`} style={styles.tr}>
                                            <Text style={[styles.td, styles.cCategory]} numberOfLines={2}>
                                                {line.category}
                                            </Text>
                                            <Text style={[styles.tdMuted, styles.cContractor]} numberOfLines={2}>
                                                {line.contractor}
                                            </Text>
                                            <Text style={[styles.tdNum, styles.cNum]}>{line.planned}</Text>
                                            <Text
                                                style={[
                                                    styles.tdNum,
                                                    styles.cNum,
                                                    lineShort && styles.tdShort,
                                                ]}
                                            >
                                                {line.actual}
                                            </Text>
                                        </View>
                                    );
                                })
                            )}

                            <View style={styles.totalRow}>
                                <Text style={[styles.totalLabel, styles.cCategory]}>Total</Text>
                                <View style={styles.cContractor} />
                                <Text style={[styles.totalNum, styles.cNum]}>{s.planned}</Text>
                                <Text style={[styles.totalNum, styles.cNum]}>{s.actual}</Text>
                            </View>
                        </>
                    )}

                    {!!dlr.notes && (
                        <View style={styles.noteBox}>
                            <Text style={styles.noteLabel}>Comment</Text>
                            <Text style={styles.noteText}>{dlr.notes}</Text>
                        </View>
                    )}
                </View>
            )}

            {/* Footer */}
            <View style={styles.cardFooter}>
                <Ionicons name="time-outline" size={13} color={colors.textMuted} />
                <Text style={styles.footerText} numberOfLines={1}>
                    {dateText}
                    {formatTime(dlr.submittedAt) ? `, ${formatTime(dlr.submittedAt)}` : ''}
                    {dlr.submittedBy ? ` by ${dlr.submittedBy}` : ''}
                </Text>
                <Text style={styles.toggleText}>{expanded ? 'Hide rows' : 'View rows'}</Text>
                <Ionicons
                    name={expanded ? 'chevron-up' : 'chevron-down'}
                    size={16}
                    color={colors.blue}
                />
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

export default function DLRList({ navigation, route }) {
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
    const [expandedId, setExpandedId] = useState(null);

    const load = useCallback(async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        try {
            setItems(await fetchDlrs());
        } catch (e) {
            setError(e?.message || 'Reports could not be loaded. Check your connection and try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // Fetch the selected project's towers. Towers named in loaded DLRs are not
    // added: /api/dlrs covers every project, so they'd leak other projects' towers.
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

    // Reload when coming back from DLR Entry, so a new report shows up.
    useEffect(() => {
        const unsubscribe = navigation?.addListener?.('focus', () => load(true));
        return unsubscribe;
    }, [navigation, load]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();

        return items
            .filter((d) => {
                // /api/dlrs isn't filtered by project: no tower means show nothing
                if (!selectedTower) return false;
                if (selectedTower.id === 'ALL') return true;
                const selId = String(selectedTower.id).toLowerCase();
                const selName = String(selectedTower.name).toLowerCase();
                const itemTowerId = d.tower_id ? String(d.tower_id).toLowerCase() : '';
                const itemTowerName = d.tower ? String(d.tower).toLowerCase() : '';
                return itemTowerId === selId || itemTowerName === selName;
            })
            .filter((d) => {
                if (filter === 'today') return daysFromToday(d.date) === 0;
                if (filter === 'week') return daysFromToday(d.date) >= 0 && daysFromToday(d.date) < 7;
                if (filter === 'short') return summarise(d).short;
                return true;
            })
            .filter((d) => {
                if (!q) return true;
                const haystack = [
                    d.tower,
                    d.notes,
                    d.submittedBy,
                    ...d.lines.map((l) => `${l.category} ${l.contractor}`),
                ]
                    .join(' ')
                    .toLowerCase();
                return haystack.includes(q);
            })
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    }, [items, selectedTower, query, filter]);

    const toggle = async (id) => {
        const item = items.find((i) => i.id === id);
        const isExpanding = expandedId !== id;

        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setExpandedId(isExpanding ? id : null);

        if (isExpanding && item && !item.linesFetched && !item.linesLoading && item.lines.length === 0) {
            setItems((prev) =>
                prev.map((i) => (i.id === id ? { ...i, linesLoading: true } : i))
            );

            const fetchedLines = await fetchDlrDetails(id);
            setItems((prev) =>
                prev.map((i) =>
                    i.id === id
                        ? {
                              ...i,
                              lines: fetchedLines ?? [],
                              linesFetched: true,
                              linesLoading: false,
                          }
                        : i
                )
            );
        }
    };

    const createDlr = () => navigation?.navigate?.('DLR');

    const renderEmpty = () => {
        if (loading) return null;

        if (error) {
            return (
                <View style={styles.emptyBox}>
                    <Ionicons name="cloud-offline-outline" size={34} color={RED} />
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
                <MaterialCommunityIcons name="account-hard-hat-outline" size={38} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>{filtered ? 'No reports match' : 'No labour reports yet'}</Text>
                <Text style={styles.emptyText}>
                    {filtered
                        ? 'Try another search or switch the filter to All.'
                        : "Submit today's DLR to start the list."}
                </Text>
                {!filtered && (
                    <TouchableOpacity style={styles.emptyButton} onPress={createDlr} activeOpacity={0.8}>
                        <Text style={styles.emptyButtonText}>New DLR</Text>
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

                <Text style={styles.headerTitle}>Daily Labour Reports</Text>

                <View style={styles.headerBtn} />
            </View>

            <View style={styles.body}>
                {/* Search + filters */}
                <View style={styles.topPanel}>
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
                            placeholder="Search tower, category or contractor"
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
                        renderItem={({ item }) => (
                            <DlrCard
                                dlr={item}
                                expanded={expandedId === item.id}
                                onToggle={() => toggle(item.id)}
                            />
                        )}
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

                {/* New DLR */}
                {/* <TouchableOpacity style={styles.fab} activeOpacity={0.85} onPress={createDlr}>
                    <Ionicons name="add" size={22} color={colors.white} />
                    <Text style={styles.fabText}>New DLR</Text>
                </TouchableOpacity> */}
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

            <BottomTabBar active="Home" onNavigate={(route) => navigation?.navigate?.(route)} />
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
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    /* Tower selector card */
    towerCard: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingVertical: 10,
        backgroundColor: colors.bg,
        borderRadius: 10,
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
        paddingBottom: 96,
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
        alignItems: 'center',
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

    titleWrap: {
        flex: 1,
        marginLeft: 12,
        marginRight: 8,
    },

    towerName: {
        fontSize: 15.5,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    subText: {
        fontSize: 12.5,
        color: colors.textSecondary,
        marginTop: 3,
    },

    countWrap: {
        alignItems: 'flex-end',
    },

    countBig: {
        fontSize: 20,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    countOf: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textMuted,
    },

    countLabel: {
        fontSize: 10.5,
        color: colors.textSecondary,
        marginTop: -1,
    },

    /* Attendance */
    attRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
    },

    attTrack: {
        flex: 1,
        height: 7,
        borderRadius: 4,
        backgroundColor: colors.border,
        overflow: 'hidden',
    },

    attFill: {
        height: '100%',
        borderRadius: 4,
    },

    percentPill: {
        marginLeft: 10,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        minWidth: 46,
        alignItems: 'center',
    },

    percentText: {
        fontSize: 11.5,
        fontWeight: '800',
    },

    /* Expanded detail */
    detail: {
        marginTop: 14,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        overflow: 'hidden',
    },

    tableHead: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 9,
        paddingHorizontal: 10,
        backgroundColor: colors.bg,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    th: {
        fontSize: 10.5,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    tr: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 9,
        paddingHorizontal: 10,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    td: {
        fontSize: 12,
        fontWeight: '600',
        color: colors.textPrimary,
        lineHeight: 16,
    },

    tdMuted: {
        fontSize: 11.5,
        color: colors.textSecondary,
        lineHeight: 15,
    },

    tdNum: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'center',
    },

    tdShort: {
        color: RED,
    },

    cCategory: {
        flex: 3,
        paddingRight: 6,
    },

    cContractor: {
        flex: 2.6,
        paddingRight: 6,
    },

    cNum: {
        flex: 1,
        textAlign: 'center',
    },

    totalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 10,
        backgroundColor: colors.bg,
    },

    totalLabel: {
        fontSize: 13,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    totalNum: {
        fontSize: 13.5,
        fontWeight: '800',
        color: colors.blue,
        textAlign: 'center',
    },

    noteBox: {
        paddingHorizontal: 10,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    noteLabel: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    noteText: {
        marginTop: 3,
        fontSize: 13,
        lineHeight: 19,
        color: colors.textPrimary,
    },

    /* Footer */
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

    toggleText: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.blue,
        marginRight: 2,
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

    /* New DLR button */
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