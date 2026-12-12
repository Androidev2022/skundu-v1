/**
 * DailySafetyCheckListDetails.js
 * -------------------------------------------------------------
 * Read-only view of one submitted Daily Safety Checklist.
 * Opened from SafetyChecklistListPage with route.params.checklist.
 *
 * On mount the screen fetches fresh data from:
 *   GET /api/safety-checklist-submissions/:id
 *
 * Each answer carries `concernWhen` ('yes' or 'no'), the answer
 * that means something is unsafe for that question.
 * -------------------------------------------------------------
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    Image,
    StyleSheet,
    StatusBar,
    Alert,
    ActivityIndicator,
    RefreshControl,
    Modal,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import { isImage, getFileUrl, openRemoteFile, fetchAuthenticatedDataUrl } from '../utils/fileUtils';
import { userRef, displayUserName, getCurrentUser } from '../utils/currentUser';

/* =====================================================
   API CONFIG
   ===================================================== */

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

/* =====================================================
   CHECKLIST MASTER DATA
   Same 23 questions as the Daily Safety Checklist form.
   concernWhen: which answer means something is wrong.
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

/** Build full answer rows from a raw answer map or array. */
const buildAnswers = (answerMap) =>
    CHECKLIST_ITEMS.map((item) => ({
        id: item.id,
        question: item.question,
        concernWhen: item.concernWhen,
        answer: answerMap?.[item.id] ?? answerMap?.[String(item.id)] ?? null,
    }));

/* =====================================================
   API NORMALISATION HELPERS
   ===================================================== */

const normaliseAnswer = (v) => {
    const s = String(v ?? '').toLowerCase().replace(/[^a-z]/g, '');
    if (s === 'yes' || s === 'y' || s === 'true' || s === '1') return 'yes';
    if (s === 'no' || s === 'n' || s === 'false' || s === '0') return 'no';
    if (s === 'na' || s === 'notapplicable') return 'na';
    return null;
};

/**
 * Accepts answers as { "1": "yes" } or as [{ question_id, answer }].
 * Note: in the array form `id` is the answer row's own id, not the
 * question — so question_id must be checked first.
 */
const toAnswerMap = (raw) => {
    if (!raw) return {};
    if (typeof raw === 'string') {
        try { return toAnswerMap(JSON.parse(raw)); } catch { return {}; }
    }
    if (Array.isArray(raw)) {
        return Object.fromEntries(
            raw.map((r) => [
                String(r.question_id ?? r.item_id ?? r.checklist_item_id ?? r.id),
                normaliseAnswer(r.answer ?? r.value ?? r.response),
            ])
        );
    }
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [String(k), normaliseAnswer(v)]));
};

/**
 * Build answer rows. When the API sends full answer objects
 * ({ question_id, question, answer, correct_answer, is_correct }) use them
 * as-is, so the question text and the concern flag come from the server.
 * Otherwise fall back to the local question list.
 */
export const mapAnswers = (raw) => {
    let list = raw;
    if (typeof list === 'string') {
        try { list = JSON.parse(list); } catch { list = null; }
    }

    if (Array.isArray(list) && list.some((r) => r && typeof r === 'object' && r.question)) {
        return list
            .map((r, index) => {
                const answer = normaliseAnswer(r.answer ?? r.value ?? r.response);
                const correct = normaliseAnswer(r.correct_answer);
                return {
                    id: r.question_id ?? r.item_id ?? index + 1,
                    question: r.question,
                    answer,
                    correctAnswer: correct,
                    correctAnswerLabel: r.correct_answer_label ?? null,
                    // Server decides; otherwise compare against the expected answer.
                    concern:
                        typeof r.is_correct === 'boolean'
                            ? answer != null && !r.is_correct
                            : answer != null && correct != null && answer !== correct,
                };
            })
            .sort((a, b) => Number(a.id) - Number(b.id));
    }

    return buildAnswers(toAnswerMap(list));
};

/**
 * Build an attachment from the API document object (or a bare url).
 * Type comes from mime_type / file name — the download_url is an API route
 * with no extension, so it can't be used to tell a PDF from an image.
 */
const fileFrom = (key, label, url, name, doc = {}) => {
    const resolved = getFileUrl(url);
    if (!resolved && !name) return null;

    const fileName = name ?? doc.file_name ?? doc.name ?? String(url ?? '').split('/').pop();
    const mime = (doc.mime_type || doc.type || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || /\.pdf($|\?)/i.test(fileName || '');

    return {
        key,
        label,
        url: resolved,
        name: fileName,
        mime_type: mime || (isPdf ? 'application/pdf' : ''),
        isPdf,
        isImage: !isPdf && isImage({ mime_type: mime, name: fileName }),
    };
};

const mapApiChecklist = (d) => {
    const tbtDoc = d.documents?.tbt || {};
    const permitDoc = d.documents?.work_permit || {};

    return {
        id: String(d.id),
        rawId: d.id,
        tower: d.tower?.name ?? d.tower_name ?? (d.tower_id ? `Tower #${d.tower_id}` : '—'),
        tower_id: d.tower_id,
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
                tbtDoc.download_url ?? tbtDoc.url ?? d.tbt_url ?? d.tbt_file_url ?? (typeof d.tbt === 'string' ? d.tbt : null),
                tbtDoc.original_name ?? d.tbt_name,
                tbtDoc
            ),
            fileFrom(
                'permit',
                permitDoc.label || 'Work Permit',
                permitDoc.download_url ?? permitDoc.url ?? d.work_permit_url ?? d.permit_url ?? (typeof d.work_permit === 'string' ? d.work_permit : null),
                permitDoc.original_name ?? d.work_permit_name,
                permitDoc
            ),
        ].filter(Boolean),
        raw: d,
    };
};

const HEADER_BG = colors.navy ?? '#16296B';
const RED = colors.red ?? '#DC2626';

/* =====================================================
   HELPERS
   ===================================================== */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const parseYmd = (value) => {
    const [y, m, d] = String(value ?? '').split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
};

const formatLongDate = (value) => {
    const d = parseYmd(value);
    return d ? `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '—';
};

const formatDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${String(h).padStart(2, '0')}:${m} ${suffix}`;
};

export const isConcern = (a) =>
    typeof a.concern === 'boolean' ? a.concern : !!a.answer && a.answer === a.concernWhen;

const ANSWER_STYLE = {
    yes: { label: 'Yes', color: colors.green, bg: colors.greenBg },
    no: { label: 'No', color: colors.amber, bg: colors.amberBg },
    na: { label: 'N/A', color: colors.textSecondary, bg: colors.bg },
};

const TABS = [
    { key: 'all', label: 'All' },
    { key: 'concerns', label: 'Concerns' },
    { key: 'yes', label: 'Yes' },
    { key: 'no', label: 'No' },
    { key: 'na', label: 'N/A' },
];

/* =====================================================
   PIECES
   ===================================================== */

function InfoRow({ icon, label, value, last }) {
    return (
        <View style={[styles.infoRow, !last && styles.infoRowDivider]}>
            <Ionicons name={icon} size={16} color={colors.textMuted} />
            <Text style={styles.infoLabel}>{label}</Text>
            <Text style={styles.infoValue} numberOfLines={2}>
                {value}
            </Text>
        </View>
    );
}

function CountTile({ label, value, color, bg }) {
    return (
        <View style={[styles.countTile, { backgroundColor: bg }]}>
            <Text style={[styles.countValue, { color }]}>{value}</Text>
            <Text style={styles.countLabel}>{label}</Text>
        </View>
    );
}

function AnswerPill({ answer }) {
    if (!answer) {
        return (
            <View style={[styles.answerPill, { backgroundColor: colors.bg }]}>
                <Text style={[styles.answerPillText, { color: colors.textMuted }]}>—</Text>
            </View>
        );
    }

    const s = ANSWER_STYLE[answer];
    return (
        <View style={[styles.answerPill, { backgroundColor: s.bg }]}>
            <Text style={[styles.answerPillText, { color: s.color }]}>{s.label}</Text>
        </View>
    );
}

function QuestionRow({ item, last }) {
    const concern = isConcern(item);

    return (
        <View style={[styles.qRow, !last && styles.qRowDivider, concern && styles.qRowConcern]}>
            <Text style={[styles.qNum, concern && { color: RED }]}>{item.id}</Text>

            <View style={styles.qTextWrap}>
                <Text style={styles.qText}>{item.question}</Text>
                {concern && (
                    <View style={styles.concernTag}>
                        <Ionicons name="warning" size={11} color={RED} />
                        <Text style={styles.concernTagText}>
                            Safety concern
                            {item.correctAnswerLabel ? ` · Expected: ${item.correctAnswerLabel}` : ''}
                        </Text>
                    </View>
                )}
            </View>

            <AnswerPill answer={item.answer} />
        </View>
    );
}

/**
 * File URLs are protected API routes, so <Image uri> can't load them on its
 * own (no auth header). Fetch the bytes with the token and show a data URL.
 */
function AuthImage({ url, style, onLoaded }) {
    const [dataUrl, setDataUrl] = useState(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        setDataUrl(null);
        setFailed(false);

        (async () => {
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
                const result = await fetchAuthenticatedDataUrl(url, token, tokenType);
                if (active) {
                    setDataUrl(result);
                    onLoaded?.(result);
                }
            } catch (err) {
                console.warn('[DailySafetyCheckListDetails] image load error:', err);
                if (active) setFailed(true);
            }
        })();

        return () => { active = false; };
    }, [url]);

    if (dataUrl) return <Image source={{ uri: dataUrl }} style={style} resizeMode="cover" />;

    return (
        <View style={[style, styles.fileIcon, { backgroundColor: colors.purpleBg }]}>
            {failed ? (
                <MaterialCommunityIcons name="image-broken-variant" size={22} color={colors.purple} />
            ) : (
                <ActivityIndicator size="small" color={colors.purple} />
            )}
        </View>
    );
}

function AttachmentRow({ file, last }) {
    const isPdf = file.isPdf;
    const canOpen = !!file.url;
    const insets = useSafeAreaInsets();

    const [opening, setOpening] = useState(false);
    // Image bytes already loaded for the thumbnail — reused for the full-screen view
    const [imageData, setImageData] = useState(null);
    const [showPreview, setShowPreview] = useState(false);

    const open = async () => {
        if (!canOpen) {
            Alert.alert('File not available', 'This file has not been uploaded to the server yet.');
            return;
        }
        if (opening) return; // ignore repeat taps while it's downloading

        // Photos: show the copy already loaded for the thumbnail, no second download
        if (file.isImage && imageData) {
            setShowPreview(true);
            return;
        }

        // PDFs (or a photo that hasn't loaded yet): download once with the auth
        // token, then open in the phone's viewer. Later taps use the cached copy.
        setOpening(true);
        try {
            await openRemoteFile(file);
        } finally {
            setOpening(false);
        }
    };

    return (
        <TouchableOpacity
            style={[styles.fileRow, !last && styles.fileRowDivider]}
            activeOpacity={0.7}
            onPress={open}
            disabled={opening}
        >
            {file.isImage && file.url ? (
                <AuthImage url={file.url} style={styles.fileThumb} onLoaded={setImageData} />
            ) : (
                <View style={[styles.fileIcon, { backgroundColor: isPdf ? colors.redBg : colors.purpleBg }]}>
                    <MaterialCommunityIcons
                        name={isPdf ? 'file-pdf-box' : 'image-outline'}
                        size={22}
                        color={isPdf ? RED : colors.purple}
                    />
                </View>
            )}

            <View style={styles.fileText}>
                <Text style={styles.fileLabel}>{file.label}</Text>
                <Text style={styles.fileName} numberOfLines={1}>
                    {file.name}
                </Text>
            </View>

            {opening ? (
                <ActivityIndicator size="small" color={colors.blue} />
            ) : (
                <Ionicons
                    name={canOpen ? 'open-outline' : 'cloud-offline-outline'}
                    size={18}
                    color={canOpen ? colors.blue : colors.textMuted}
                />
            )}

            {/* Full-screen photo preview */}
            {file.isImage && (
                <Modal
                    visible={showPreview}
                    transparent
                    animationType="fade"
                    onRequestClose={() => setShowPreview(false)}
                >
                    <View style={styles.previewOverlay}>
                        <Image source={{ uri: imageData }} style={styles.previewImage} resizeMode="contain" />
                        <TouchableOpacity
                            style={[styles.previewClose, { top: insets.top + 12 }]}
                            onPress={() => setShowPreview(false)}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                            <Ionicons name="close" size={26} color={colors.white} />
                        </TouchableOpacity>
                        <Text style={[styles.previewCaption, { bottom: insets.bottom + 20 }]} numberOfLines={1}>
                            {file.label}
                        </Text>
                    </View>
                </Modal>
            )}
        </TouchableOpacity>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function DailySafetyCheckListDetails({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => fetchDetail(true));

    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    // Seed from navigation param so the UI is instant; refresh from API below.
    const seedChecklist = route?.params?.checklist ?? null;
    const checklistId = seedChecklist?.id ?? route?.params?.id ?? null;

    const [checklist, setChecklist] = useState(seedChecklist);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [fetchError, setFetchError] = useState(null);
    const [tab, setTab] = useState('all');

    // --------------------------------------------------
    // API CALL: GET /api/safety-checklist-submissions/:id
    // --------------------------------------------------
    const fetchDetail = useCallback(async (isRefresh = false) => {
        if (!checklistId) {
            setLoading(false);
            return;
        }

        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setFetchError(null);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const res = await fetch(`${BASE_URL}/api/safety-checklist-submissions/${checklistId}`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
            });

            const json = await res.json().catch(() => ({}));

            if (!res.ok || json?.success === false) {
                const msg =
                    json?.errors
                        ? Object.values(json.errors).flat().filter(Boolean).join('\n')
                        : json?.message || `Server error (${res.status})`;
                throw new Error(msg);
            }

            // Flexible extraction: data.submission | data.item | data | root object
            const raw =
                json?.data?.submission ??
                json?.data?.item ??
                json?.data ??
                json?.submission ??
                json?.item ??
                json;

            // Show a name, not 'User #10': a bare id resolves to your own name if it's you
            const mapped = mapApiChecklist(raw);
            const me = await getCurrentUser();
            setChecklist({ ...mapped, submittedBy: displayUserName(mapped.submittedBy, me) });
        } catch (err) {
            console.warn('[DailySafetyCheckListDetails] fetch error:', err);
            setFetchError(err.message || 'Failed to load checklist details.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [checklistId]);

    useEffect(() => {
        fetchDetail();
    }, [fetchDetail]);

    // --------------------------------------------------
    // DERIVED STATE
    // --------------------------------------------------
    const answers = checklist?.answers ?? [];

    const counts = useMemo(
        () => ({
            yes: answers.filter((a) => a.answer === 'yes').length,
            no: answers.filter((a) => a.answer === 'no').length,
            na: answers.filter((a) => a.answer === 'na').length,
            concerns: answers.filter(isConcern).length,
        }),
        [answers]
    );

    const shown = useMemo(() => {
        if (tab === 'concerns') return answers.filter(isConcern);
        if (tab === 'all') return answers;
        return answers.filter((a) => a.answer === tab);
    }, [answers, tab]);

    // --------------------------------------------------
    // LOADING STATE (no seed data yet)
    // --------------------------------------------------
    if (loading && !checklist) {
        return (
            <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
                <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />
                <View style={styles.header}>
                    <TouchableOpacity
                        style={styles.headerBtn}
                        activeOpacity={0.7}
                        onPress={() => navigation?.goBack?.()}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <Ionicons name="chevron-back" size={24} color={colors.white} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Checklist Details</Text>
                    <View style={styles.headerBtn} />
                </View>
                <View style={[styles.body, styles.centerBox]}>
                    <ActivityIndicator size="large" color={HEADER_BG} />
                    <Text style={styles.centerText}>Loading checklist…</Text>
                </View>
            </SafeAreaView>
        );
    }

    // --------------------------------------------------
    // ERROR STATE (no seed data either)
    // --------------------------------------------------
    if (fetchError && !checklist) {
        return (
            <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
                <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />
                <View style={styles.header}>
                    <TouchableOpacity
                        style={styles.headerBtn}
                        activeOpacity={0.7}
                        onPress={() => navigation?.goBack?.()}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <Ionicons name="chevron-back" size={24} color={colors.white} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Checklist Details</Text>
                    <View style={styles.headerBtn} />
                </View>
                <View style={[styles.body, styles.centerBox]}>
                    <Ionicons name="cloud-offline-outline" size={36} color={RED} />
                    <Text style={[styles.centerText, { color: RED, fontWeight: '700', marginTop: 10 }]}>
                        Failed to load
                    </Text>
                    <Text style={[styles.centerText, { marginTop: 4 }]}>{fetchError}</Text>
                    <TouchableOpacity style={styles.missingButton} onPress={() => fetchDetail()}>
                        <Text style={styles.missingButtonText}>Try again</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.missingButton, { backgroundColor: colors.textSecondary, marginTop: 8 }]}
                        onPress={() => navigation?.goBack?.()}
                    >
                        <Text style={styles.missingButtonText}>Back to list</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    // --------------------------------------------------
    // MISSING (no id passed at all)
    // --------------------------------------------------
    if (!checklist) {
        return (
            <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
                <View style={[styles.body, styles.missing]}>
                    <Ionicons name="alert-circle-outline" size={34} color={colors.textMuted} />
                    <Text style={styles.missingText}>This checklist could not be opened.</Text>
                    <TouchableOpacity style={styles.missingButton} onPress={() => navigation?.goBack?.()}>
                        <Text style={styles.missingButtonText}>Back to list</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    const allClear = counts.concerns === 0;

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

                <Text style={styles.headerTitle}>Checklist Details</Text>

                <View style={styles.headerBtn} />
            </View>

            <ScrollView
                style={styles.body}
                contentContainerStyle={[styles.content, { paddingBottom: 32 + insets.bottom }]}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => fetchDetail(true)}
                        colors={[colors.blue]}
                        tintColor={colors.blue}
                    />
                }
            >
                {/* Inline error banner (data still showing but refresh failed) */}
                {!!fetchError && (
                    <View style={styles.errorBanner}>
                        <Ionicons name="warning-outline" size={15} color={RED} />
                        <Text style={styles.errorBannerText} numberOfLines={2}>
                            {fetchError} — pull down to retry.
                        </Text>
                    </View>
                )}

                {/* Result banner */}
                <View style={[styles.banner, { backgroundColor: allClear ? colors.greenBg : colors.redBg }]}>
                    <Ionicons
                        name={allClear ? 'shield-checkmark' : 'warning'}
                        size={22}
                        color={allClear ? colors.green : RED}
                    />
                    <View style={styles.bannerText}>
                        <Text style={[styles.bannerTitle, { color: allClear ? colors.green : RED }]}>
                            {allClear
                                ? 'No safety concerns'
                                : `${counts.concerns} safety ${counts.concerns === 1 ? 'concern' : 'concerns'} found`}
                        </Text>
                        <Text style={styles.bannerSub}>
                            {allClear
                                ? 'Every answered item was safe.'
                                : 'Items where the answer points to an unsafe condition.'}
                        </Text>
                    </View>
                </View>

                {/* Info */}
                <View style={styles.card}>
                    <InfoRow icon="business-outline" label="Tower" value={checklist.tower ?? '—'} />
                    <InfoRow icon="calendar-outline" label="Checkup date" value={formatLongDate(checklist.date)} />
                    <InfoRow icon="person-outline" label="Submitted by" value={checklist.submittedBy || '—'} />
                    <InfoRow icon="time-outline" label="Submitted at" value={formatDateTime(checklist.submittedAt)} last />
                </View>

                {/* Counts */}
                <View style={styles.countRow}>
                    <CountTile label="Yes" value={counts.yes} color={colors.green} bg={colors.greenBg} />
                    <CountTile label="No" value={counts.no} color={colors.amber} bg={colors.amberBg} />
                    <CountTile label="N/A" value={counts.na} color={colors.textSecondary} bg={colors.white} />
                    <CountTile label="Concerns" value={counts.concerns} color={RED} bg={colors.redBg} />
                </View>

                {/* Checklist items */}
                <Text style={styles.sectionTitle}>Checklist items</Text>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.tabRow}
                >
                    {TABS.map((t) => {
                        const active = tab === t.key;
                        const n =
                            t.key === 'all' ? answers.length : t.key === 'concerns' ? counts.concerns : counts[t.key];
                        return (
                            <TouchableOpacity
                                key={t.key}
                                style={[styles.tab, active && styles.tabActive]}
                                activeOpacity={0.75}
                                onPress={() => setTab(t.key)}
                            >
                                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                                    {t.label} ({n})
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                <View style={[styles.card, styles.listCard]}>
                    {shown.length === 0 ? (
                        <Text style={styles.emptyTab}>
                            {tab === 'concerns' ? 'No safety concerns in this checklist.' : 'No items with this answer.'}
                        </Text>
                    ) : (
                        shown.map((item, i) => (
                            <QuestionRow key={item.id} item={item} last={i === shown.length - 1} />
                        ))
                    )}
                </View>

                {/* Remarks */}
                <Text style={styles.sectionTitle}>Remarks</Text>
                <View style={styles.card}>
                    <Text style={[styles.remarksText, !checklist.remarks && styles.remarksEmpty]}>
                        {checklist.remarks || 'No remarks added.'}
                    </Text>
                </View>

                {/* Attachments */}
                <Text style={styles.sectionTitle}>Attachments</Text>
                <View style={[styles.card, styles.listCard]}>
                    {(checklist.attachments ?? []).length === 0 ? (
                        <Text style={styles.emptyTab}>No files attached.</Text>
                    ) : (
                        checklist.attachments.map((file, i) => (
                            <AttachmentRow
                                key={file.key ?? i}
                                file={file}
                                last={i === checklist.attachments.length - 1}
                            />
                        ))
                    )}
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

/* =====================================================
   STYLES
   ===================================================== */

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: HEADER_BG },
    body: { flex: 1, backgroundColor: colors.bg },
    content: { padding: 16, paddingBottom: 32 },

    /* Loading / error center states */
    centerBox: { alignItems: 'center', justifyContent: 'center', padding: 32 },
    centerText: { marginTop: 10, fontSize: 14, color: colors.textSecondary, textAlign: 'center' },

    /* Inline refresh-error banner */
    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.redBg,
        borderRadius: 10,
        padding: 10,
        marginBottom: 10,
    },
    errorBannerText: { flex: 1, marginLeft: 8, fontSize: 12.5, color: RED },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 54,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },
    headerBtn: { width: 32, alignItems: 'flex-start' },
    headerTitle: { fontSize: 17, fontWeight: '800', color: colors.white },

    /* Banner */
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        borderRadius: 14,
    },
    bannerText: { flex: 1, marginLeft: 12 },
    bannerTitle: { fontSize: 15, fontWeight: '800' },
    bannerSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

    /* Cards */
    card: {
        marginTop: 12,
        paddingHorizontal: 14,
        paddingVertical: 4,
        borderRadius: 14,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
    },
    listCard: { paddingHorizontal: 0, overflow: 'hidden' },

    /* Info */
    infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    infoRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
    infoLabel: { marginLeft: 8, width: 100, fontSize: 13, color: colors.textSecondary },
    infoValue: { flex: 1, fontSize: 13, fontWeight: '700', color: colors.textPrimary, textAlign: 'right' },

    /* Counts */
    countRow: { flexDirection: 'row', marginTop: 12, marginHorizontal: -4 },
    countTile: {
        flex: 1,
        marginHorizontal: 4,
        paddingVertical: 12,
        borderRadius: 12,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.border,
    },
    countValue: { fontSize: 20, fontWeight: '800' },
    countLabel: { fontSize: 11, fontWeight: '600', color: colors.textSecondary, marginTop: 2 },

    /* Sections */
    sectionTitle: { marginTop: 22, fontSize: 15, fontWeight: '800', color: colors.textPrimary },

    tabRow: { paddingTop: 10 },
    tab: {
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
        marginRight: 8,
    },
    tabActive: { borderColor: HEADER_BG, backgroundColor: HEADER_BG },
    tabText: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
    tabTextActive: { color: colors.white },

    /* Question rows */
    qRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingVertical: 12,
        paddingLeft: 11,
        paddingRight: 14,
        borderLeftWidth: 3,
        borderLeftColor: 'transparent',
    },
    qRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
    qRowConcern: { borderLeftColor: RED, backgroundColor: '#FFF7F7' },
    qNum: { width: 24, fontSize: 12.5, fontWeight: '800', color: colors.textSecondary, marginTop: 1 },
    qTextWrap: { flex: 1, marginRight: 10 },
    qText: { fontSize: 13, lineHeight: 18, color: colors.textPrimary },
    concernTag: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
    concernTagText: { marginLeft: 3, fontSize: 11, fontWeight: '700', color: RED },

    answerPill: {
        minWidth: 44,
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 6,
    },
    answerPillText: { fontSize: 11.5, fontWeight: '800' },

    emptyTab: { paddingVertical: 20, textAlign: 'center', fontSize: 13, color: colors.textSecondary },

    /* Remarks */
    remarksText: { paddingVertical: 10, fontSize: 13.5, lineHeight: 20, color: colors.textPrimary },
    remarksEmpty: { color: colors.textMuted },

    /* Attachments */
    fileRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14 },
    fileRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
    fileThumb: { width: 40, height: 40, borderRadius: 8, backgroundColor: colors.border },

    /* Full-screen photo preview */
    previewOverlay: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.95)',
    },
    previewImage: { width: '100%', height: '80%' },
    previewClose: {
        position: 'absolute',
        right: 16,
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255, 255, 255, 0.15)',
    },
    previewCaption: {
        position: 'absolute',
        left: 16,
        right: 16,
        textAlign: 'center',
        fontSize: 14,
        fontWeight: '600',
        color: colors.white,
    },
    fileIcon: { width: 40, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
    fileText: { flex: 1, marginLeft: 12, marginRight: 8 },
    fileLabel: { fontSize: 13, fontWeight: '800', color: colors.textPrimary },
    fileName: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

    /* Missing record */
    missing: { alignItems: 'center', justifyContent: 'center', padding: 32 },
    missingText: { marginTop: 10, fontSize: 14, color: colors.textSecondary },
    missingButton: {
        marginTop: 16,
        paddingHorizontal: 22,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: colors.blue,
    },
    missingButtonText: { fontSize: 14, fontWeight: '700', color: colors.white },
});