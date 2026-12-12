/**
 * SafetyChecklistListPage.js
 * -------------------------------------------------------------
 * Lists submitted Daily Safety Checklists.
 * Tapping a card opens DailySafetyCheckListDetails.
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
    ScrollView,
    Modal,
    Pressable,
    Alert,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import { getSelectedProject, fetchTowersForProject, filterTowersByProject } from '../utils/projectHelper';
import { getPrimaryRole, ROLES, normalizeRole } from '../auth/roles';

import { BASE_URL as API_BASE } from '../config';
import { userRef, displayUserName, getCurrentUser } from '../utils/currentUser';
import { mapAnswers, isConcern } from './DailySafetyCheckListDetails';

// Change to the endpoint that returns submitted checklists.
const LIST_ENDPOINT = `${API_BASE}/api/safety-checklist-submissions?per_page=100`;

// true  -> show the sample submissions below (no API call)
// false -> load from LIST_ENDPOINT
const USE_SAMPLE_DATA = false;

const HEADER_BG = colors.navy ?? '#16296B';
const RED = colors.red ?? '#DC2626';

/* =====================================================
   CHECKLIST ITEMS
   Same 23 questions as the Daily Safety Checklist form.

   concernWhen: which answer means something is wrong.
   Most questions are "is X done?" so 'no' is the concern.
   Some are "is anything unsafe?" so 'yes' is the concern.
   ===================================================== */

const CHECKLIST_ITEMS = [
    { id: 1, question: 'Was the Tool Box Talk conducted before work started?', concernWhen: 'no' },
    { id: 2, question: 'Did every worker on shift attend and sign the Tool Box Talk register?', concernWhen: 'no' },
    { id: 3, question: "Is a valid work permit available for today's activities?", concernWhen: 'no' },
    { id: 4, question: 'Is hot work (welding / cutting) being done without a hot work permit?', concernWhen: 'yes' },
    { id: 5, question: 'Are all workers wearing helmets with chin straps fastened?', concernWhen: 'no' },
    { id: 6, question: 'Are all workers wearing safety shoes and reflective jackets?', concernWhen: 'no' },
    { id: 7, question: 'Are full-body harnesses worn and anchored for all work at height?', concernWhen: 'no' },
    { id: 8, question: 'Are welders using face shields and leather gloves?', concernWhen: 'no' },
    { id: 9, question: 'Are safety screens / edge protection intact on all working floors?', concernWhen: 'no' },
    { id: 10, question: 'Are lift shafts and floor openings covered or barricaded?', concernWhen: 'no' },
    { id: 11, question: 'Are loose materials or debris lying at the slab edge?', concernWhen: 'yes' },
    { id: 12, question: 'Is anyone working at height without a lifeline?', concernWhen: 'yes' },
    { id: 13, question: 'Are hydraulic units free of visible oil leaks?', concernWhen: 'no' },
    { id: 14, question: 'Were the hoist / crane and lifting tackle inspected today?', concernWhen: 'no' },
    { id: 15, question: 'Are electrical cables damaged, joined with tape or lying in water?', concernWhen: 'yes' },
    { id: 16, question: 'Is the concrete pump in use today with its outriggers fully deployed?', concernWhen: 'no' },
    { id: 17, question: 'Are access routes and staircases clear of obstruction?', concernWhen: 'no' },
    { id: 18, question: 'Is adequate lighting provided in all working areas?', concernWhen: 'no' },
    { id: 19, question: 'Were any unsafe acts or conditions left uncorrected at shift start?', concernWhen: 'yes' },
    { id: 20, question: 'Is the first-aid kit stocked and accessible on site?', concernWhen: 'no' },
    { id: 21, question: 'Are fire extinguishers in place, charged and within their service date?', concernWhen: 'no' },
    { id: 22, question: 'Are emergency contact numbers displayed at the site office?', concernWhen: 'no' },
    { id: 23, question: 'Was a mock drill scheduled for today carried out?', concernWhen: 'no' },
];

const ITEM_BY_ID = Object.fromEntries(CHECKLIST_ITEMS.map((i) => [String(i.id), i]));

/** { 1: 'yes', 2: 'no', ... } -> full answer rows the details page can show. */
const buildAnswers = (answerMap) =>
    CHECKLIST_ITEMS.map((item) => ({
        id: item.id,
        question: item.question,
        concernWhen: item.concernWhen,
        answer: answerMap?.[item.id] ?? answerMap?.[String(item.id)] ?? null,
    }));

/* =====================================================
   SAMPLE DATA
   The first one is the checklist submitted in the video.
   ===================================================== */

const daysBack = (n, hour = 15, minute = 58) => {
    const d = new Date();
    d.setDate(d.getDate() - n);
    d.setHours(hour, minute, 0, 0);
    return d;
};

const ymd = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const SAMPLE_CHECKLISTS = [
    {
        id: 'sc-3',
        tower: 'Test Tower 1003',
        tower_id: '1003',
        date: ymd(daysBack(0)),
        submittedBy: 'Suresh',
        submittedAt: daysBack(0).toISOString(),
        remarks: 'Test',
        answers: buildAnswers({
            1: 'yes', 2: 'no', 3: 'yes', 4: 'no', 5: 'yes', 6: 'no', 7: 'no', 8: 'no',
            9: 'no', 10: 'na', 11: 'na', 12: 'na', 13: 'na', 14: 'na', 15: 'na', 16: 'na',
            17: 'no', 18: 'no', 19: 'yes', 20: 'no', 21: 'yes', 22: 'yes', 23: 'yes',
        }),
        attachments: [
            { key: 'tbt', label: 'Toolbox Talk (TBT)', name: 'Screenshot_20260928_155113_Expo Go.jpg', url: null, type: 'image/jpeg' },
            { key: 'permit', label: 'Work Permit', name: 'Screenshot_20260928_155113_Expo Go.jpg', url: null, type: 'image/jpeg' },
        ],
    },
    {
        id: 'sc-2',
        tower: 'Tower A',
        tower_id: '1',
        date: ymd(daysBack(1)),
        submittedBy: 'Rohit Singh',
        submittedAt: daysBack(1, 8, 20).toISOString(),
        remarks: 'All good. Toolbox talk on working at height.',
        answers: buildAnswers(
            Object.fromEntries(CHECKLIST_ITEMS.map((i) => [i.id, i.concernWhen === 'yes' ? 'no' : 'yes']))
        ),
        attachments: [
            { key: 'tbt', label: 'Toolbox Talk (TBT)', name: 'TBT_TowerA.pdf', url: null, type: 'application/pdf' },
            { key: 'permit', label: 'Work Permit', name: 'Permit_TowerA.pdf', url: null, type: 'application/pdf' },
        ],
    },
    {
        id: 'sc-1',
        tower: 'Podium Block',
        tower_id: '2',
        date: ymd(daysBack(3)),
        submittedBy: 'Rohit Singh',
        submittedAt: daysBack(3, 8, 45).toISOString(),
        remarks: 'Edge protection missing on east side, raised with contractor.',
        answers: buildAnswers({
            ...Object.fromEntries(CHECKLIST_ITEMS.map((i) => [i.id, i.concernWhen === 'yes' ? 'no' : 'yes'])),
            9: 'no',
            12: 'yes',
            16: 'na',
        }),
        attachments: [
            { key: 'tbt', label: 'Toolbox Talk (TBT)', name: 'TBT_Podium.jpg', url: null, type: 'image/jpeg' },
            { key: 'permit', label: 'Work Permit', name: 'Permit_Podium.pdf', url: null, type: 'application/pdf' },
        ],
    },
];

/* =====================================================
   API
   ===================================================== */

const fileFrom = (key, label, url, name) =>
    url || name
        ? {
            key,
            label,
            url: url ?? null,
            name: name ?? String(url).split('/').pop(),
            type: /\.pdf($|\?)/i.test(url ?? name ?? '') ? 'application/pdf' : 'image/jpeg',
        }
        : null;

const mapApiChecklist = (d) => {
    const tbtDoc = d.documents?.tbt || {};
    const permitDoc = d.documents?.work_permit || {};

    const towerName = d.tower?.name ?? d.tower_name ?? (d.tower_id ? `Tower #${d.tower_id}` : '—');
    const towerId = d.tower_id ?? d.tower?.id ?? null;
    const projId = d.project_id ?? d.project?.id ?? d.tower?.project_id ?? null;

    return {
        id: String(d.id),
        rawId: d.id,
        tower: towerName,
        tower_id: towerId,
        project_id: projId,
        date: String(d.date ?? d.checkup_date ?? d.created_at ?? '').slice(0, 10),
        // { id, name } — the API may send only an id; the name is resolved when shown
        submittedBy: userRef(d.submitted_by, d.submitter, d.user, d.created_by, d.creator),
        submittedAt: d.created_at ?? null,
        remarks: d.remarks ?? d.notes ?? '',
        score: d.score,
        totalQuestions: d.total_questions || 23,
        correctAnswers: d.correct_answers || 0,
        answers: mapAnswers(d.answers ?? d.items ?? d.responses),
        attachments: [
            fileFrom(
                'tbt',
                tbtDoc.label || 'Toolbox Talk (TBT)',
                tbtDoc.download_url ?? d.tbt_url ?? d.tbt_file_url ?? d.tbt,
                tbtDoc.original_name ?? d.tbt_name
            ),
            fileFrom(
                'permit',
                permitDoc.label || 'Work Permit',
                permitDoc.download_url ?? d.work_permit_url ?? d.permit_url ?? d.work_permit,
                permitDoc.original_name ?? d.work_permit_name
            ),
        ].filter(Boolean),
        raw: d,
    };
};

const apiErrorMessage = (json, status) => {
    const fieldErrors = json?.errors ? Object.values(json.errors).flat().filter(Boolean) : [];
    if (fieldErrors.length) return fieldErrors.join('\n');
    return json?.message || `Server error (${status})`;
};

const hasAnswers = (c) => c.answers.some((a) => a.answer);

// Submitted answers don't change, so each submission is only fetched once per app run.
const answersCache = new Map();
const DETAIL_BATCH_SIZE = 6;

/**
 * The list endpoint can leave the answers out, so read them from
 * GET /api/safety-checklist-submissions/:id. A failed fetch leaves that
 * checklist without answers, and its card says so.
 */
const fillMissingAnswers = async (checklists, headers) => {
    const loadAnswers = async (c) => {
        if (hasAnswers(c)) return c;
        if (answersCache.has(c.id)) return { ...c, answers: answersCache.get(c.id) };

        try {
            const res = await fetch(`${API_BASE}/api/safety-checklist-submissions/${c.id}`, { headers });
            const json = await res.json().catch(() => ({}));
            if (!res.ok || json?.success === false) throw new Error(apiErrorMessage(json, res.status));

            const d = json?.data?.submission ?? json?.data?.item ?? json?.data ?? {};
            const answers = mapAnswers(d.answers ?? d.items ?? d.responses);
            if (!answers.some((a) => a.answer)) return c;

            answersCache.set(c.id, answers);
            return { ...c, answers };
        } catch (err) {
            console.warn(`[SafetyChecklistListPage] Could not load answers for #${c.id}:`, err);
            return c;
        }
    };

    const filled = [];
    for (let i = 0; i < checklists.length; i += DETAIL_BATCH_SIZE) {
        filled.push(...(await Promise.all(checklists.slice(i, i + DETAIL_BATCH_SIZE).map(loadAnswers))));
    }
    return filled;
};

const fetchChecklists = async (projectId) => {
    if (USE_SAMPLE_DATA) {
        await new Promise((r) => setTimeout(r, 400));
        return SAMPLE_CHECKLISTS;
    }

    try {
        let token = await SecureStore.getItemAsync('auth_token');
        if (!token) token = await SecureStore.getItemAsync('token');
        const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';
        const cleanToken = token ? token.trim().replace(/^bearer\s+/i, '').trim() : null;

        let url = LIST_ENDPOINT;
        if (projectId) {
            url += `&project_id=${encodeURIComponent(String(projectId))}`;
        }

        const headers = {
            Accept: 'application/json',
            ...(cleanToken ? { Authorization: `${tokenType} ${cleanToken}` } : {}),
        };

        const res = await fetch(url, { headers });
        const json = await res.json().catch(() => ({}));

        if (!res.ok || json?.success === false) throw new Error(apiErrorMessage(json, res.status));

        const raw = Array.isArray(json?.data?.items)
            ? json.data.items
            : Array.isArray(json?.data?.data)
                ? json.data.data
                : Array.isArray(json?.data)
                    ? json.data
                    : [];

        // Show names, not 'User #10': resolve each submitter (bare id -> own name if it's you)
        const me = await getCurrentUser();
        const checklists = raw.map(mapApiChecklist).map((c) => {
            const name = displayUserName(c.submittedBy, me);
            return { ...c, submittedBy: name === '—' ? '' : name };
        });
        return await fillMissingAnswers(checklists, headers);
    } catch (err) {
        // Surface the real error instead of showing sample data, so a failed
        // load (403, wrong project, offline) is visible on screen.
        console.warn('[SafetyChecklistListPage] Error fetching submissions:', err);
        throw err;
    }
};

/* =====================================================
   HELPERS
   ===================================================== */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parseYmd = (value) => {
    const [y, m, d] = String(value).split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
};

const daysFromToday = (value) => {
    const d = parseYmd(value);
    if (!d) return Infinity;
    const t = new Date();
    t.setHours(0, 0, 0, 0);
    return Math.round((t - d) / 86400000);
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

const summarise = (c) => {
    const yes = c.answers.filter((a) => a.answer === 'yes').length;
    const no = c.answers.filter((a) => a.answer === 'no').length;
    const na = c.answers.filter((a) => a.answer === 'na').length;
    const concerns = c.answers.filter(isConcern).length;
    return { yes, no, na, concerns, answered: yes + no + na, total: c.answers.length };
};

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'This week' },
    { key: 'concerns', label: 'With concerns' },
];

/* =====================================================
   PIECES
   ===================================================== */

function DateStub({ value }) {
    const d = parseYmd(value);
    const today = daysFromToday(value) === 0;

    return (
        <View style={[styles.dateStub, today && styles.dateStubToday]}>
            <Text style={[styles.dateDay, today && styles.dateTextToday]}>{d ? d.getDate() : '–'}</Text>
            <Text style={[styles.dateMonth, today && styles.dateTextToday]}>{d ? MONTHS[d.getMonth()] : ''}</Text>
        </View>
    );
}

/** Yes / No / N/A split as one stacked bar. */
function AnswerBar({ s }) {
    const part = (n) => (s.total ? n / s.total : 0);

    return (
        <View style={styles.answerBar}>
            {s.yes > 0 && <View style={[styles.answerSeg, { flex: part(s.yes), backgroundColor: colors.green }]} />}
            {s.no > 0 && <View style={[styles.answerSeg, { flex: part(s.no), backgroundColor: colors.amber }]} />}
            {s.na > 0 && <View style={[styles.answerSeg, { flex: part(s.na), backgroundColor: colors.border }]} />}
        </View>
    );
}

function ChecklistCard({ item, onPress }) {
    const s = summarise(item);
    const days = daysFromToday(item.date);
    const d = parseYmd(item.date);
    const dateText =
        days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '';

    return (
        <TouchableOpacity style={styles.card} activeOpacity={0.75} onPress={onPress}>
            <View style={styles.cardTop}>
                <DateStub value={item.date} />

                <View style={styles.titleWrap}>
                    <Text style={styles.towerName} numberOfLines={1}>
                        {item.tower}
                    </Text>
                    <Text style={styles.subText}>
                        {s.answered > 0 ? `${s.answered}/${s.total} answered` : 'Answers not available'}
                    </Text>
                </View>

                {/* No answers means unknown, so don't claim "All clear" */}
                {s.answered === 0 ? null : s.concerns > 0 ? (
                    <View style={[styles.pill, { backgroundColor: colors.redBg }]}>
                        <Ionicons name="warning" size={12} color={RED} />
                        <Text style={[styles.pillText, { color: RED }]}>
                            {s.concerns} {s.concerns === 1 ? 'concern' : 'concerns'}
                        </Text>
                    </View>
                ) : (
                    <View style={[styles.pill, { backgroundColor: colors.greenBg }]}>
                        <Ionicons name="checkmark-circle" size={12} color={colors.green} />
                        <Text style={[styles.pillText, { color: colors.green }]}>All clear</Text>
                    </View>
                )}
            </View>

            {/* Answers */}
            <AnswerBar s={s} />

            <View style={styles.legendRow}>
                <Text style={styles.legendItem}>
                    <Text style={[styles.legendNum, { color: colors.green }]}>{s.answered > 0 ? s.yes : '–'}</Text> Yes
                </Text>
                <Text style={styles.legendItem}>
                    <Text style={[styles.legendNum, { color: colors.amber }]}>{s.answered > 0 ? s.no : '–'}</Text> No
                </Text>
                <Text style={styles.legendItem}>
                    <Text style={[styles.legendNum, { color: colors.textSecondary }]}>{s.answered > 0 ? s.na : '–'}</Text> N/A
                </Text>

                <View style={styles.attachWrap}>
                    <Ionicons name="attach" size={14} color={colors.textMuted} />
                    <Text style={styles.attachText}>{item.attachments.length}</Text>
                </View>
            </View>

            {!!item.remarks && (
                <Text style={styles.remarks} numberOfLines={2}>
                    {item.remarks}
                </Text>
            )}

            <View style={styles.cardFooter}>
                <Ionicons name="time-outline" size={13} color={colors.textMuted} />
                <Text style={styles.footerText} numberOfLines={1}>
                    {dateText}
                    {formatTime(item.submittedAt) ? `, ${formatTime(item.submittedAt)}` : ''}
                    {item.submittedBy ? ` by ${item.submittedBy}` : ''}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
            </View>
        </TouchableOpacity>
    );
}

/* =====================================================
   TOWER DROPDOWN & MODAL
   ===================================================== */

/** Tower selector dropdown card */
function TowerDropdown({ tower, onPress, loading }) {
    return (
        <TouchableOpacity style={styles.towerBox} activeOpacity={0.75} onPress={onPress}>
            <View style={styles.towerIconWrap}>
                <MaterialCommunityIcons name="office-building-outline" size={18} color={colors.blue} />
            </View>

            <View style={styles.towerTextWrap}>
                <Text style={styles.towerLabel}>TOWER</Text>
                <Text style={styles.towerValue} numberOfLines={1}>
                    {tower ? tower.name : 'Select Tower'}
                </Text>
            </View>

            {loading ? (
                <ActivityIndicator size="small" color={colors.blue} />
            ) : (
                <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
            )}
        </TouchableOpacity>
    );
}

/** Tower selection modal bottom-sheet */
function TowerPickerModal({ visible, towers, selected, towerCounts, onSelect, onClose }) {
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
                        <View style={styles.dialogHeaderTitleRow}>
                            <MaterialCommunityIcons name="office-building" size={20} color={colors.blue} />
                            <Text style={styles.dialogTitle}>Select Tower</Text>
                        </View>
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
                    >
                        {towers.length === 0 ? (
                            <View style={styles.dialogEmpty}>
                                <Text style={styles.dialogEmptyText}>No towers available for this project</Text>
                            </View>
                        ) : (
                            towers.map((t) => {
                                const isSelected = String(t.id) === String(selected?.id);
                                const count = towerCounts?.[String(t.id)] ?? towerCounts?.[t.name?.toLowerCase()] ?? 0;

                                return (
                                    <TouchableOpacity
                                        key={String(t.id)}
                                        style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                        activeOpacity={0.7}
                                        onPress={() => onSelect(t)}
                                    >
                                        <View style={[styles.dialogRowIcon, isSelected && styles.dialogRowIconSelected]}>
                                            <MaterialCommunityIcons
                                                name="office-building-outline"
                                                size={18}
                                                color={isSelected ? colors.white : colors.blue}
                                            />
                                        </View>
                                        <View style={styles.dialogRowText}>
                                            <Text
                                                style={[
                                                    styles.dialogRowTitle,
                                                    isSelected && { color: colors.blue, fontWeight: '700' },
                                                ]}
                                            >
                                                {t.name}
                                            </Text>
                                            {!!t.code && (
                                                <Text style={styles.dialogRowSubtitle}>Code: {t.code}</Text>
                                            )}
                                        </View>
                                        <View style={[styles.dialogRowBadge, isSelected && styles.dialogRowBadgeSelected]}>
                                            <Text style={[styles.dialogRowBadgeText, isSelected && styles.dialogRowBadgeTextSelected]}>
                                                {count} {count === 1 ? 'checklist' : 'checklists'}
                                            </Text>
                                        </View>
                                        {isSelected && (
                                            <Ionicons name="checkmark-circle" size={20} color={colors.blue} style={{ marginLeft: 8 }} />
                                        )}
                                    </TouchableOpacity>
                                );
                            })
                        )}
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function SafetyChecklistListPage({ navigation, route }) {
    const [project, setProject] = useState(null);
    const [towers, setTowers] = useState([]);
    const [selectedTower, setSelectedTower] = useState(null);
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [showTowerModal, setShowTowerModal] = useState(false);
    const [canCreate, setCanCreate] = useState(false);

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');

    const load = useCallback(async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);
        setLoadingTowers(true);

        try {
            // 1. Check user role permissions (PC and PMO cannot submit/create safety checklist)
            const rawUser = await SecureStore.getItemAsync('auth_user');
            const user = rawUser ? JSON.parse(rawUser) : null;
            const routeUser = route?.params?.user;
            const effectiveUser = user || routeUser;
            const role = getPrimaryRole(effectiveUser) || normalizeRole(effectiveUser?.roles?.[0]) || normalizeRole(effectiveUser?.role);
            const rawFirstRole = String(effectiveUser?.roles?.[0] ?? effectiveUser?.role ?? '').toLowerCase().trim();

            const isPcOrPmo =
                role === ROLES.PC ||
                role === ROLES.PMO ||
                ['pc', 'project_coordinator', 'project-coordinator', 'project coordinator', 'pmo', 'pmo_head', 'pmo-head', 'pmo head'].includes(rawFirstRole);

            setCanCreate(!isPcOrPmo);

            // 2. Fetch project & towers
            const currentProj = await getSelectedProject(route?.params);
            setProject(currentProj);

            // Fetch checklists & towers in parallel
            const [checklistData, towerData] = await Promise.all([
                fetchChecklists(currentProj?.id),
                fetchTowersForProject(currentProj?.id).catch(() => []),
            ]);

            setItems(checklistData);

            // Process tower options
            const mappedTowers = (towerData || []).map((t) => ({
                id: String(t.id),
                name: t.name || t.tower_name || t.code || `Tower #${t.id}`,
                code: t.code || '',
                project_id: t.project_id ?? t.projectId,
            }));

            const towerMap = new Map();
            mappedTowers.forEach((t) => {
                if (t.id !== 'ALL' && t.id !== 'all' && t.name !== 'All Towers') {
                    towerMap.set(String(t.id), t);
                }
            });

            // Also merge any towers present in checklist data
            checklistData.forEach((c) => {
                const tName = c.tower;
                const tId = c.tower_id ? String(c.tower_id) : tName;
                if (tName && tName !== '—' && tName !== 'All Towers') {
                    const exists = Array.from(towerMap.values()).some(
                        (t) => String(t.id) === tId || t.name.toLowerCase() === tName.toLowerCase()
                    );
                    if (!exists) {
                        towerMap.set(tId, { id: tId, name: tName });
                    }
                }
            });

            const options = Array.from(towerMap.values());

            setTowers(options);

            // Update or initialize selected tower (defaults to the project's first tower)
            setSelectedTower((prev) => {
                const paramTower = route?.params?.tower ?? route?.params?.selectedTower;
                if (paramTower) {
                    const foundParam = options.find(
                        (o) =>
                            String(o.id) === String(paramTower.id || paramTower) ||
                            o.name.toLowerCase() === String(paramTower.name || paramTower).toLowerCase()
                    );
                    if (foundParam) return foundParam;
                }
                if (prev && options.some((o) => String(o.id) === String(prev.id))) {
                    return prev;
                }
                return options[0] ?? null;
            });
        } catch (e) {
            setError(e?.message || 'Checklists could not be loaded. Check your connection and try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
            setLoadingTowers(false);
        }
    }, [route?.params]);

    useEffect(() => {
        load();
    }, [load]);

    // Reload when coming back from the checklist form.
    useEffect(() => {
        const unsubscribe = navigation?.addListener?.('focus', () => load(true));
        return unsubscribe;
    }, [navigation, load]);

    // Count of checklists per tower
    const towerCounts = useMemo(() => {
        const counts = {};
        items.forEach((item) => {
            const tId = item.tower_id ? String(item.tower_id) : null;
            const tName = item.tower ? item.tower.toLowerCase() : null;
            if (tId) counts[tId] = (counts[tId] || 0) + 1;
            if (tName) counts[tName] = (counts[tName] || 0) + 1;
        });
        return counts;
    }, [items]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();

        return items
            .filter((c) => {
                // Tower filter: only safety checklists on selected tower
                if (!selectedTower) return true;
                const selId = String(selectedTower.id).trim().toLowerCase();
                const selName = String(selectedTower.name).trim().toLowerCase();
                const itemTowerId = c.tower_id != null ? String(c.tower_id).trim().toLowerCase() : '';
                const itemTowerName = c.tower != null ? String(c.tower).trim().toLowerCase() : '';

                const matchesId = !!itemTowerId && itemTowerId === selId;
                const matchesName =
                    !!itemTowerName &&
                    (itemTowerName === selName ||
                        itemTowerName.includes(selName) ||
                        selName.includes(itemTowerName));

                return matchesId || matchesName;
            })
            .filter((c) => {
                if (filter === 'today') return daysFromToday(c.date) === 0;
                if (filter === 'week') return daysFromToday(c.date) >= 0 && daysFromToday(c.date) < 7;
                if (filter === 'concerns') return summarise(c).concerns > 0;
                return true;
            })
            .filter((c) => !q || `${c.tower} ${c.remarks} ${c.submittedBy}`.toLowerCase().includes(q))
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    }, [items, selectedTower, query, filter]);

    const openDetails = (checklist) => navigation?.navigate?.('DailySafetyCheckListDetails', { checklist });
    const createChecklist = () => {
        if (!canCreate) {
            Alert.alert('Restricted', 'PC and PMO roles are not authorized to create safety checklists.');
            return;
        }
        navigation?.navigate?.('DailySaftyChecklist', {
            tower: selectedTower ?? undefined,
            project,
        });
    };

    const renderEmpty = () => {
        if (loading) return null;

        if (error) {
            return (
                <View style={styles.emptyBox}>
                    <Ionicons name="cloud-offline-outline" size={34} color={RED} />
                    <Text style={styles.emptyTitle}>Checklists didn't load</Text>
                    <Text style={styles.emptyText}>{error}</Text>
                    <TouchableOpacity style={styles.emptyButton} onPress={() => load()} activeOpacity={0.8}>
                        <Text style={styles.emptyButtonText}>Try again</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        const isFiltered = query.trim() || filter !== 'all' || !!selectedTower;

        return (
            <View style={styles.emptyBox}>
                <Ionicons name="shield-checkmark-outline" size={36} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>{isFiltered ? 'No checklists match' : 'No checklists yet'}</Text>
                <Text style={styles.emptyText}>
                    {isFiltered
                        ? selectedTower
                            ? `No safety checklists found for ${selectedTower.name}.`
                            : 'Try another search or switch the filter to All.'
                        : canCreate
                        ? "Submit today's safety checklist to start the list."
                        : 'No safety checklists submitted for this project yet.'}
                </Text>
                {canCreate && (
                    <TouchableOpacity style={styles.emptyButton} onPress={createChecklist} activeOpacity={0.8}>
                        <Text style={styles.emptyButtonText}>New Checklist</Text>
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

                <View style={styles.headerCenter}>
                    <Text style={styles.headerTitle}>Safety Checklists</Text>
                    {!!project?.name && (
                        <View style={styles.projectBadge}>
                            <Ionicons name="business" size={10} color="rgba(255,255,255,0.85)" />
                            <Text style={styles.projectBadgeText} numberOfLines={1}>
                                {project.name}
                            </Text>
                        </View>
                    )}
                </View>

                {canCreate ? (
                    <TouchableOpacity
                        style={styles.headerRightBtn}
                        activeOpacity={0.7}
                        onPress={createChecklist}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <Ionicons name="add" size={24} color={colors.white} />
                    </TouchableOpacity>
                ) : (
                    <View style={styles.headerRightBtn} />
                )}
            </View>

            <View style={styles.body}>
                {/* Search + Tower Dropdown + filters */}
                <View style={styles.topPanel}>
                    {/* Tower Dropdown Selector */}
                    <TowerDropdown
                        tower={selectedTower}
                        loading={loadingTowers}
                        onPress={() => setShowTowerModal(true)}
                    />

                    {/* Search bar */}
                    <View style={styles.searchBar}>
                        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                        <TextInput
                            style={styles.searchInput}
                            value={query}
                            onChangeText={setQuery}
                            placeholder="Search tower or remarks"
                            placeholderTextColor={colors.textMuted}
                            autoCorrect={false}
                        />
                        {!!query && (
                            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                            </TouchableOpacity>
                        )}
                    </View>

                    {/* Filter row */}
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
                                    <Text style={[styles.filterText, active && styles.filterTextActive]}>{f.label}</Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                {loading ? (
                    <View style={styles.loadingBox}>
                        <ActivityIndicator size="large" color={colors.blue} />
                        <Text style={styles.loadingText}>Loading checklists…</Text>
                    </View>
                ) : (
                    <FlatList
                        data={visible}
                        keyExtractor={(item) => item.id}
                        renderItem={({ item }) => <ChecklistCard item={item} onPress={() => openDetails(item)} />}
                        contentContainerStyle={[styles.listContent, visible.length === 0 && styles.listContentEmpty]}
                        ListHeaderComponent={
                            visible.length > 0 ? (
                                <Text style={styles.countText}>
                                    {visible.length} {visible.length === 1 ? 'checklist' : 'checklists'}
                                    {selectedTower ? ` in ${selectedTower.name}` : ''}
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

            <BottomTabBar active="Home" onNavigate={(route) => navigation?.navigate?.(route)} />

            {/* Tower Selection Modal */}
            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                towerCounts={towerCounts}
                onSelect={(t) => {
                    setSelectedTower(t);
                    setShowTowerModal(false);
                }}
                onClose={() => setShowTowerModal(false)}
            />
        </SafeAreaView>
    );
}

/* =====================================================
   STYLES
   ===================================================== */

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: HEADER_BG },
    body: { flex: 1, backgroundColor: colors.bg },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 58,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },
    headerBtn: { width: 36, alignItems: 'flex-start' },
    headerRightBtn: { width: 36, alignItems: 'flex-end' },
    headerCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', marginHorizontal: 8 },
    headerTitle: { fontSize: 17, fontWeight: '800', color: colors.white, textAlign: 'center' },
    projectBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.16)',
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 10,
        marginTop: 2,
    },
    projectBadgeText: {
        fontSize: 11,
        color: colors.white,
        fontWeight: '600',
        marginLeft: 4,
        maxWidth: 200,
    },

    /* Tower Dropdown Selector */
    towerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.bg,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        paddingHorizontal: 12,
        paddingVertical: 9,
        marginBottom: 10,
    },
    towerIconWrap: {
        width: 30,
        height: 30,
        borderRadius: 8,
        backgroundColor: colors.blueLight ?? '#E8EEFF',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    towerTextWrap: {
        flex: 1,
    },
    towerLabel: {
        fontSize: 10,
        fontWeight: '700',
        color: colors.textMuted,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    towerValue: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 1,
    },

    /* Modal / Bottom Sheet */
    dialogOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        justifyContent: 'flex-end',
    },
    dialog: {
        backgroundColor: colors.white,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingTop: 16,
        paddingHorizontal: 20,
        maxHeight: '75%',
    },
    dialogHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    dialogHeaderTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    dialogTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
        marginLeft: 8,
    },
    dialogList: {
        maxHeight: 380,
    },
    dialogListContent: {
        paddingVertical: 10,
        paddingBottom: 30,
    },
    dialogEmpty: {
        alignItems: 'center',
        paddingVertical: 32,
    },
    dialogEmptyText: {
        fontSize: 13,
        color: colors.textSecondary,
    },
    dialogRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 12,
        borderRadius: 12,
        marginBottom: 6,
        backgroundColor: colors.bg,
    },
    dialogRowSelected: {
        backgroundColor: colors.blueLight ?? '#E8EEFF',
    },
    dialogRowIcon: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    dialogRowIconSelected: {
        backgroundColor: HEADER_BG,
    },
    dialogRowText: {
        flex: 1,
    },
    dialogRowTitle: {
        fontSize: 14,
        fontWeight: '600',
        color: colors.textPrimary,
    },
    dialogRowSubtitle: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 1,
    },
    dialogRowBadge: {
        backgroundColor: colors.border,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 10,
    },
    dialogRowBadgeSelected: {
        backgroundColor: 'rgba(22, 41, 107, 0.12)',
    },
    dialogRowBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.textSecondary,
    },
    dialogRowBadgeTextSelected: {
        color: HEADER_BG,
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
    searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: colors.textPrimary, paddingVertical: 0 },
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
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
    filterChipActive: { borderColor: HEADER_BG, backgroundColor: HEADER_BG },
    filterText: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
    filterTextActive: { color: colors.white },

    /* List */
    listContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
    listContentEmpty: { flexGrow: 1 },
    countText: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary, marginBottom: 8 },

    /* Card */
    card: {
        backgroundColor: colors.white,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        marginBottom: 12,
    },
    cardTop: { flexDirection: 'row', alignItems: 'center' },

    dateStub: {
        width: 48,
        paddingVertical: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
        backgroundColor: colors.bg,
    },
    dateStubToday: { backgroundColor: HEADER_BG, borderColor: HEADER_BG },
    dateDay: { fontSize: 19, fontWeight: '800', color: colors.textPrimary, lineHeight: 22 },
    dateMonth: { fontSize: 11, fontWeight: '600', color: colors.textSecondary },
    dateTextToday: { color: colors.white },

    titleWrap: { flex: 1, marginLeft: 12, marginRight: 8 },
    towerName: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
    subText: { fontSize: 12.5, color: colors.textSecondary, marginTop: 3 },

    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    pillText: { marginLeft: 4, fontSize: 11, fontWeight: '800' },

    answerBar: {
        flexDirection: 'row',
        height: 7,
        borderRadius: 4,
        overflow: 'hidden',
        backgroundColor: colors.border,
        marginTop: 14,
    },
    answerSeg: { height: '100%' },

    legendRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    legendItem: { fontSize: 12, color: colors.textSecondary, marginRight: 14 },
    legendNum: { fontWeight: '800' },
    attachWrap: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
    attachText: { marginLeft: 2, fontSize: 12, fontWeight: '700', color: colors.textSecondary },

    remarks: { marginTop: 10, fontSize: 13, lineHeight: 19, color: colors.textSecondary },

    cardFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },
    footerText: { flex: 1, marginLeft: 5, fontSize: 11.5, color: colors.textMuted },

    /* Loading / empty */
    loadingBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 60 },
    loadingText: { marginTop: 12, fontSize: 14, color: colors.textSecondary },
    emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingBottom: 60 },
    emptyTitle: { marginTop: 12, fontSize: 16, fontWeight: '800', color: colors.textPrimary },
    emptyText: { marginTop: 6, fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 19 },
    emptyButton: {
        marginTop: 16,
        paddingHorizontal: 22,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: colors.blue,
    },
    emptyButtonText: { fontSize: 14, fontWeight: '700', color: colors.white },

    /* New checklist button */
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
    fabText: { marginLeft: 6, fontSize: 14.5, fontWeight: '800', color: colors.white },
});