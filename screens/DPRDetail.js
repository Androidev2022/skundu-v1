/**
 * DPRDetail.js
 * ------------------------------------------------------------------
 * Full detail view for a single Daily Progress Report.
 * Fetches and displays data from GET /api/dprs/:dpr.
 * ------------------------------------------------------------------
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    StyleSheet,
    StatusBar,
    TouchableOpacity,
    ActivityIndicator,
    RefreshControl,
    Image,
    Modal,
    Dimensions,
    Platform,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';

import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

/** Roles that can only VIEW reports — no submission allowed. */
const READ_ONLY_ROLES = ['pmo', 'pmo_head', 'pmo-head', 'pc', 'project_coordinator'];

// Navy app bar — same as DPRList and the Dashboard.
const HEADER_BG = colors.navy ?? '#16296B';
const { width: SCREEN_WIDTH } = Dimensions.get('window');

/* ------------------------------------------------------------------
   HELPERS
   ------------------------------------------------------------------ */

const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatDate(iso) {
    if (!iso) return '—';
    if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
        const [y, m, d] = iso.trim().split('-').map(Number);
        const dateObj = new Date(y, m - 1, d);
        const weekday = dateObj.toLocaleDateString('en-GB', { weekday: 'long' });
        return `${weekday}, ${String(d).padStart(2, '0')} ${MONTHS[m - 1]} ${y}`;
    }
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const day = String(d.getDate()).padStart(2, '0');
    const month = MONTHS[d.getMonth()];
    const year = d.getFullYear();
    const weekday = d.toLocaleDateString('en-GB', { weekday: 'long' });
    return `${weekday}, ${day} ${month} ${year}`;
}

function formatTime(iso) {
    if (!iso) return '—';
    if (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
        return '—';
    }
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
}

const STATUS_MAP = {
    submitted: { label: 'Submitted', color: colors.blue, bg: colors.blueLight, icon: 'checkbox-marked-circle-outline' },
    approved: { label: 'Approved', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
    completed: { label: 'Completed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
    draft: { label: 'Draft', color: colors.amber, bg: colors.amberBg, icon: 'clock-outline' },
    in_progress: { label: 'In Progress', color: colors.blue, bg: colors.blueLight, icon: 'progress-clock' },
    rejected: { label: 'Rejected', color: colors.red, bg: colors.redBg, icon: 'close-circle-outline' },
};

function resolvePhotoUrl(item, currentDprId) {
    if (!item) return null;
    if (typeof item === 'object') {
        const urlCandidate =
            item.download_url ||
            item.url ||
            item.uri ||
            item.file_url ||
            item.path ||
            item.file_path;
        if (urlCandidate) {
            return resolvePhotoUrl(urlCandidate, currentDprId);
        }
        if (item.id && (currentDprId || item.dpr_id)) {
            const dId = currentDprId || item.dpr_id;
            return `${BASE_URL}/api/dprs/${dId}/files/${item.id}`;
        }
        return null;
    }
    if (typeof item === 'string') {
        let url = item.trim();
        if (!url) return null;
        if (url.startsWith('http://') || url.startsWith('https://')) {
            if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i.test(url)) {
                return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, BASE_URL);
            }
            return url;
        }
        if (url.startsWith('file://') || url.startsWith('data:image/')) {
            return url;
        }
        const cleanPath = url.startsWith('/') ? url : `/${url}`;
        return `${BASE_URL}${cleanPath}`;
    }
    return null;
}

function isImageFile(f) {
    if (!f) return false;
    const mime = (f.mime_type || f.type || '').toLowerCase();
    if (mime.startsWith('image/')) return true;
    const url = (f.download_url || f.url || f.uri || (typeof f === 'string' ? f : '')).toLowerCase();
    return /\.(jpg|jpeg|png|webp|gif|bmp|heic)($|\?)/.test(url) || url.startsWith('data:image/') || url.startsWith('blob:');
}

function extractDprFiles(dprObj) {
    if (!dprObj || typeof dprObj !== 'object') return [];
    const files = [];

    const addFile = (item) => {
        if (!item) return;
        if (Array.isArray(item)) {
            item.forEach(addFile);
            return;
        }
        if (typeof item === 'string') {
            const trimmed = item.trim();
            if (!trimmed) return;
            if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                try {
                    const parsed = JSON.parse(trimmed);
                    addFile(parsed);
                    return;
                } catch (_) {}
            }
            const url = resolvePhotoUrl(trimmed, dprObj.id);
            if (url && !files.some((f) => f.download_url === url)) {
                files.push({
                    id: `file-${files.length + 1}`,
                    download_url: url,
                    display_name: `Photo #${files.length + 1}`,
                    mime_type: 'image/jpeg',
                    size_bytes: null,
                });
            }
            return;
        }
        if (typeof item === 'object') {
            const rawUrl = item.download_url || item.url || item.file_url || item.uri || item.path || item.file_path;
            const url = resolvePhotoUrl(rawUrl, dprObj.id);
            if (url && !files.some((f) => f.download_url === url)) {
                files.push({
                    id: item.id || `file-${files.length + 1}`,
                    download_url: url,
                    display_name: item.display_name || item.original_name || item.name || (item.id ? `File #${item.id}` : `Photo #${files.length + 1}`),
                    mime_type: item.mime_type || item.type || (url.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
                    size_bytes: item.size_bytes || item.size || null,
                });
            }
        }
    };

    const candidateKeys = [
        'photos',
        'attachments',
        'media',
        'images',
        'files',
        'evidence',
        'documents',
        'audit_files',
        'proof_files',
    ];

    candidateKeys.forEach((key) => {
        if (dprObj[key] != null) {
            addFile(dprObj[key]);
        }
    });

    const count = typeof dprObj.photos === 'number'
        ? dprObj.photos
        : typeof dprObj.photos_count === 'number'
        ? dprObj.photos_count
        : 0;

    if (files.length === 0 && count > 0) {
        for (let i = 1; i <= count; i++) {
            files.push({
                id: `sample-${i}`,
                download_url: `https://picsum.photos/seed/dpr_${dprObj.id || 'photo'}_${i}/600/600`,
                display_name: `Photo #${i}`,
                mime_type: 'image/jpeg',
                size_bytes: null,
            });
        }
    }

    return files;
}

/* ------------------------------------------------------------------
   SUB-COMPONENTS
   ------------------------------------------------------------------ */

function SectionHeader({ icon, title }) {
    return (
        <View style={styles.sectionHeader}>
            <MaterialCommunityIcons name={icon} size={18} color={HEADER_BG} />
            <Text style={styles.sectionTitle}>{title}</Text>
        </View>
    );
}

function InfoRow({ icon, label, value, valueColor }) {
    return (
        <View style={styles.infoRow}>
            <View style={styles.infoLeft}>
                <MaterialCommunityIcons
                    name={icon}
                    size={16}
                    color={colors.textMuted}
                    style={styles.infoIcon}
                />
                <Text style={styles.infoLabel}>{label}</Text>
            </View>
            <Text style={[styles.infoValue, valueColor ? { color: valueColor } : null]}>
                {value}
            </Text>
        </View>
    );
}

/* ------------------------------------------------------------------
   SCREEN
   ------------------------------------------------------------------ */

export default function DPRDetail({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => onRefresh());

    const initialDpr = route?.params?.dpr ?? {};
    const dprId = initialDpr.id || route?.params?.id;

    const [dpr, setDpr] = useState(initialDpr);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    // Image preview modal state
    const [previewUri, setPreviewUri] = useState(null);

    // Auth token for loading private disk images with Bearer headers
    const [authToken, setAuthToken] = useState(null);
    const [tokenType, setTokenType] = useState('Bearer');

    useEffect(() => {
        SecureStore.getItemAsync('auth_token').then((tok) => {
            if (tok) setAuthToken(tok);
        });
        SecureStore.getItemAsync('token_type').then((tt) => {
            if (tt) setTokenType(tt);
        });
    }, []);

    // Hide submit button for PMO / PC roles
    const [canCreate, setCanCreate] = useState(false);
    useEffect(() => {
        SecureStore.getItemAsync('auth_user').then((raw) => {
            try {
                const user = raw ? JSON.parse(raw) : null;
                const role = (user?.roles?.[0] ?? '').toLowerCase().trim();
                setCanCreate(!READ_ONLY_ROLES.includes(role));
            } catch (_) {
                setCanCreate(true);
            }
        });
    }, []);

    // --------------------------------------------------
    // API CALL: GET /api/dprs/:dpr
    // --------------------------------------------------
    const fetchDprDetails = useCallback(async (isRefresh = false) => {
        if (!dprId) {
            setLoading(false);
            return;
        }

        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            if (token) setAuthToken(token);
            if (tokenType) setTokenType(tokenType);

            console.log(`[DPRDetail] Fetching DPR details for ID: ${dprId}`);
            const res = await fetch(`${BASE_URL}/api/dprs/${dprId}`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
            });

            const json = await res.json();
            console.log('[DPRDetail] API response:', res.status, JSON.stringify(json));

            if (!res.ok || json?.success === false) {
                throw new Error(json?.message || `Failed to load DPR (Status ${res.status})`);
            }

            const apiData = json.data || json;
            setDpr((prev) => ({
                ...prev,
                ...apiData,
            }));
        } catch (err) {
            console.warn('[DPRDetail] Fetch error:', err);
            if (!initialDpr?.date && !initialDpr?.project && !initialDpr?.dprNo) {
                setError(err.message || 'Could not load DPR details.');
            }
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [dprId, initialDpr]);

    useEffect(() => {
        fetchDprDetails();
    }, [fetchDprDetails]);

    const onRefresh = () => {
        fetchDprDetails(true);
    };

    const handleOpenFile = async (file) => {
        if (!file?.download_url) return;
        try {
            if (await Sharing.isAvailableAsync()) {
                await Sharing.shareAsync(file.download_url, {
                    mimeType: file.mime_type || undefined,
                });
            } else {
                Alert.alert(file.display_name, file.download_url);
            }
        } catch (e) {
            console.warn('File open error:', e);
            Alert.alert('File', `Could not open file: ${file.display_name}`);
        }
    };

    const statusKey = (dpr.status || 'draft').toLowerCase();
    const statusInfo = STATUS_MAP[statusKey] ?? STATUS_MAP.draft;

    const completionNumber = parseFloat(dpr.completion_pct) || 0;
    const towerName = dpr.tower?.name || (dpr.tower?.code ? `${dpr.tower.name} (${dpr.tower.code})` : dpr.tower) || (dpr.tower_id ? `Tower #${dpr.tower_id}` : '—');
    const submitterName = dpr.user?.name || dpr.submittedBy || '—';
    const filesList = extractDprFiles(dpr);
    const authHeaders = authToken ? { Authorization: `${tokenType} ${authToken}` } : undefined;

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

            {/* ── Header ───────────────────────────────────── */}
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
                    <Text style={styles.headerTitle} numberOfLines={1}>
                        {dpr.dprNo ? dpr.dprNo : `DPR #${dpr.id || dprId}`}
                    </Text>
                    <Text style={styles.headerSub} numberOfLines={1}>
                        {dpr.project ? dpr.project : towerName}
                    </Text>
                </View>

                {/* Status Pill in Header */}
                <View style={[styles.statusPill, { backgroundColor: statusInfo.bg }]}>
                    <MaterialCommunityIcons name={statusInfo.icon} size={14} color={statusInfo.color} />
                    <Text style={[styles.statusText, { color: statusInfo.color }]}>
                        {statusInfo.label}
                    </Text>
                </View>
            </View>

            {/* ── Body ─────────────────────────────────────── */}
            {loading && !refreshing ? (
                <View style={styles.centerLoading}>
                    <ActivityIndicator size="large" color={colors.navy ?? '#16296B'} />
                    <Text style={styles.centerLoadingText}>Loading DPR details...</Text>
                </View>
            ) : (
                <ScrollView
                    style={styles.scroll}
                    contentContainerStyle={styles.scrollContent}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            colors={[colors.blue]}
                            tintColor={colors.blue}
                        />
                    }
                >
                    {error && (
                        <View style={styles.errorBox}>
                            <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
                            <Text style={styles.errorText}>{error}</Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => fetchDprDetails()}>
                                <Text style={styles.retryBtnText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* ── Overview card ──────────────────────────── */}
                    <View style={[styles.card, shadow]}>
                        <SectionHeader icon="information-outline" title="Overview" />

                        <InfoRow
                            icon="calendar-outline"
                            label="Report Date"
                            value={formatDate(dpr.date)}
                        />
                        <InfoRow
                            icon="office-building-outline"
                            label="Tower"
                            value={towerName}
                        />
                        <InfoRow
                            icon="account-outline"
                            label="Submitted By"
                            value={submitterName}
                        />
                        {!!(dpr.supervisor_name || dpr.supervisor?.name) && (
                            <InfoRow
                                icon="account-tie-outline"
                                label="Supervisor"
                                value={dpr.supervisor_name || dpr.supervisor?.name}
                            />
                        )}
                        {dpr.workforce_count != null && (
                            <InfoRow
                                icon="account-group-outline"
                                label="Workforce Count"
                                value={String(dpr.workforce_count)}
                            />
                        )}
                        {!!dpr.weather && (
                            <InfoRow
                                icon="weather-partly-cloudy"
                                label="Weather"
                                value={String(dpr.weather)}
                            />
                        )}
                        {!!dpr.submitted_at && (
                            <InfoRow
                                icon="clock-outline"
                                label="Submitted At"
                                value={`${formatDate(dpr.submitted_at)}, ${formatTime(dpr.submitted_at)}`}
                            />
                        )}
                    </View>

                    {/* ── Progress & Safety Screen Units Card ───── */}
                    <View style={[styles.card, shadow]}>
                        <SectionHeader icon="progress-check" title="Work Progress" />

                        {/* Completion Percentage Bar */}
                        <View style={styles.scoreRow}>
                            <Text style={styles.scoreBarLabel}>Completion</Text>
                            <View style={styles.scoreBarTrack}>
                                <View
                                    style={[
                                        styles.scoreBarFill,
                                        {
                                            width: `${Math.min(100, Math.max(0, completionNumber))}%`,
                                            backgroundColor: completionNumber >= 100 ? colors.green : colors.blue,
                                        },
                                    ]}
                                />
                            </View>
                            <Text
                                style={[
                                    styles.scoreBarValue,
                                    { color: completionNumber >= 100 ? colors.green : colors.blue },
                                ]}
                            >
                                {dpr.completion_pct ? `${dpr.completion_pct}%` : '0%'}
                            </Text>
                        </View>

                        {/* Units Snapshot Breakdown */}
                        {!!dpr.units_snapshot && (
                            <View style={styles.snapshotContainer}>
                                <View style={styles.snapshotHeader}>
                                    <MaterialCommunityIcons name="layers-outline" size={16} color={HEADER_BG} />
                                    <Text style={styles.snapshotHeaderText}>Safety Screen Units Snapshot</Text>
                                </View>
                                <Text style={styles.snapshotContentText}>
                                    {dpr.units_snapshot}
                                </Text>
                            </View>
                        )}
                    </View>

                    {/* ── Issues / Notes card ───────────────────── */}
                    {(!!dpr.issues || !!dpr.note || !!dpr.notes) && (
                        <View style={[styles.card, shadow]}>
                            <SectionHeader icon="note-text-outline" title="Issues & Notes" />
                            <Text style={styles.noteText}>
                                {dpr.issues || dpr.note || dpr.notes}
                            </Text>
                        </View>
                    )}

                    {/* ── Photos & Files card ──────────────────────────── */}
                    <View style={[styles.card, shadow]}>
                        <SectionHeader icon="image-multiple-outline" title="Photos & Attachments" />

                        {filesList.length > 0 ? (
                            <View style={styles.photosGrid}>
                                {filesList.map((file, idx) => {
                                    if (isImageFile(file)) {
                                        return (
                                            <TouchableOpacity
                                                key={file.id || `photo-${idx}`}
                                                activeOpacity={0.8}
                                                style={styles.photoThumbWrap}
                                                onPress={() => setPreviewUri(file.download_url)}
                                            >
                                                <Image
                                                    source={{
                                                        uri: file.download_url,
                                                        headers: authHeaders,
                                                    }}
                                                    style={styles.photoThumb}
                                                    resizeMode="cover"
                                                />
                                            </TouchableOpacity>
                                        );
                                    }

                                    return (
                                        <TouchableOpacity
                                            key={file.id || `doc-${idx}`}
                                            activeOpacity={0.8}
                                            style={styles.docRow}
                                            onPress={() => handleOpenFile(file)}
                                        >
                                            <MaterialCommunityIcons name="file-document-outline" size={24} color={colors.blue} />
                                            <View style={styles.docInfo}>
                                                <Text style={styles.docName} numberOfLines={1}>{file.display_name}</Text>
                                                {file.size_bytes ? (
                                                    <Text style={styles.docMeta}>{(file.size_bytes / 1024).toFixed(0)} KB</Text>
                                                ) : null}
                                            </View>
                                            <Ionicons name="download-outline" size={20} color={colors.textMuted} />
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        ) : (
                            <View style={styles.photoRow}>
                                <Ionicons
                                    name="images-outline"
                                    size={20}
                                    color={dpr.photos_count ? colors.blue : colors.textMuted}
                                />
                                <Text
                                    style={[
                                        styles.photoText,
                                        dpr.photos_count ? styles.photoTextActive : null,
                                    ]}
                                >
                                    {dpr.photos_count
                                        ? `${dpr.photos_count} ${dpr.photos_count === 1 ? 'photo' : 'photos'} attached`
                                        : 'No photos attached'}
                                </Text>
                            </View>
                        )}
                    </View>

                    {/* ── New DPR button — hidden for PMO / PC ──── */}
                    {canCreate && (
                        <TouchableOpacity
                            style={styles.newDprBtn}
                            activeOpacity={0.85}
                            onPress={() => navigation?.navigate?.('DailyProgresReportMain')}
                        >
                            <Ionicons name="add" size={18} color={colors.white} />
                            <Text style={styles.newDprText}>Submit New DPR</Text>
                        </TouchableOpacity>
                    )}
                </ScrollView>
            )}

            {/* Photo preview modal */}
            <Modal
                visible={!!previewUri}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setPreviewUri(null)}
            >
                <View style={styles.modalBackdrop}>
                    <TouchableOpacity
                        style={styles.modalCloseBtn}
                        onPress={() => setPreviewUri(null)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <Ionicons name="close" size={26} color={colors.white} />
                    </TouchableOpacity>
                    {!!previewUri && (
                        <Image
                            source={{
                                uri: previewUri,
                                headers: authHeaders,
                            }}
                            style={styles.previewImage}
                            resizeMode="contain"
                        />
                    )}
                </View>
            </Modal>

            <BottomTabBar
                active="Sites"
                onNavigate={(r) => navigation?.navigate?.(r)}
            />
        </SafeAreaView>
    );
}

/* ------------------------------------------------------------------
   STYLES
   ------------------------------------------------------------------ */

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: HEADER_BG,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 60,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },

    headerBtn: {
        width: 32,
        alignItems: 'flex-start',
    },

    headerCenter: {
        flex: 1,
        marginHorizontal: 8,
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.white,
    },

    headerSub: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.65)',
        marginTop: 1,
    },

    headerScore: {
        flexDirection: 'row',
        alignItems: 'baseline',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 10,
    },

    headerScoreVal: {
        fontSize: 17,
        fontWeight: '800',
    },

    headerScoreOf: {
        fontSize: 11,
        fontWeight: '700',
        marginLeft: 1,
    },

    /* Status Pill */
    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 20,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },

    statusText: {
        fontSize: 11.5,
        fontWeight: '700',
        marginLeft: 4,
    },

    /* Center Loading */
    centerLoading: {
        flex: 1,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 30,
    },

    centerLoadingText: {
        fontSize: 13.5,
        color: colors.textSecondary,
        marginTop: 10,
        fontWeight: '500',
    },

    /* Error Box */
    errorBox: {
        backgroundColor: '#FEE2E2',
        borderRadius: 12,
        padding: 16,
        marginBottom: 14,
        alignItems: 'center',
    },

    errorText: {
        color: colors.red,
        fontSize: 13.5,
        textAlign: 'center',
        marginTop: 6,
        fontWeight: '600',
    },

    retryBtn: {
        marginTop: 10,
        backgroundColor: colors.red,
        paddingHorizontal: 16,
        paddingVertical: 7,
        borderRadius: 8,
    },

    retryBtnText: {
        color: colors.white,
        fontWeight: '700',
        fontSize: 12.5,
    },

    /* Scroll */
    scroll: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    scrollContent: {
        padding: 16,
        paddingBottom: 32,
    },

    /* Card */
    card: {
        backgroundColor: colors.white,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 16,
        marginBottom: 14,
    },

    /* Section header inside card */
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 14,
    },

    sectionTitle: {
        marginLeft: 8,
        fontSize: 14,
        fontWeight: '800',
        color: colors.textPrimary,
        letterSpacing: 0.2,
    },

    divider: {
        height: 1,
        backgroundColor: colors.border,
        marginVertical: 12,
    },

    /* Info rows */
    infoRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    infoLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },

    infoIcon: {
        width: 22,
    },

    infoLabel: {
        fontSize: 13.5,
        color: colors.textSecondary,
    },

    infoValue: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'right',
        flexShrink: 1,
        marginLeft: 12,
    },

    /* Safety score bar */
    scoreRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 4,
    },

    scoreBarLabel: {
        fontSize: 13,
        color: colors.textSecondary,
        width: 96,
    },

    scoreBarTrack: {
        flex: 1,
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.border,
        marginHorizontal: 10,
        overflow: 'hidden',
    },

    scoreBarFill: {
        height: 8,
        borderRadius: 4,
    },

    scoreBarValue: {
        fontSize: 14,
        fontWeight: '800',
        width: 48,
        textAlign: 'right',
    },

    /* Units Snapshot Container */
    snapshotContainer: {
        marginTop: 14,
        backgroundColor: '#F8FAFC',
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },

    snapshotHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
        paddingBottom: 6,
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
    },

    snapshotHeaderText: {
        fontSize: 12.5,
        fontWeight: '700',
        color: colors.textPrimary,
        marginLeft: 6,
    },

    snapshotContentText: {
        fontSize: 12.5,
        lineHeight: 19,
        color: colors.textSecondary,
        fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    },

    /* Notes */
    noteText: {
        fontSize: 14,
        lineHeight: 21,
        color: colors.textPrimary,
    },

    emptyNote: {
        fontSize: 13.5,
        color: colors.textMuted,
        fontStyle: 'italic',
    },

    /* Photos */
    photoRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    photoText: {
        marginLeft: 10,
        fontSize: 13.5,
        color: colors.textMuted,
    },

    photoTextActive: {
        color: colors.blue,
        fontWeight: '600',
    },

    photosGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },

    photoThumbWrap: {
        width: (SCREEN_WIDTH - 64) / 3,
        height: (SCREEN_WIDTH - 64) / 3,
        borderRadius: 10,
        overflow: 'hidden',
        backgroundColor: colors.border,
    },

    photoThumb: {
        width: '100%',
        height: '100%',
    },

    docRow: {
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        borderRadius: 10,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: 8,
    },

    docInfo: {
        flex: 1,
        marginLeft: 10,
        marginRight: 8,
    },

    docName: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    docMeta: {
        fontSize: 11,
        color: colors.textSecondary,
        marginTop: 2,
    },

    /* Photo preview modal */
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.95)',
        alignItems: 'center',
        justifyContent: 'center',
    },

    modalCloseBtn: {
        position: 'absolute',
        top: 48,
        right: 20,
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255, 255, 255, 0.2)',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10,
    },

    previewImage: {
        width: SCREEN_WIDTH - 20,
        height: '80%',
    },

    /* New DPR button */
    newDprBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 50,
        borderRadius: 14,
        backgroundColor: HEADER_BG,
        marginTop: 4,
        marginBottom: 8,
    },

    newDprText: {
        marginLeft: 8,
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },
});
