import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    KeyboardAvoidingView,
    Modal,
    Platform,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import { getPrimaryRole, ROLES, normalizeRole } from '../auth/roles';

import { BASE_URL } from '../config';
import { fetchAuthenticatedDataUrl } from '../utils/fileUtils';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

const STATUS_OPTIONS = [
    {
        key: 'open',
        label: 'Open',
        color: colors.amber || '#F59E0B',
        bg: colors.amberBg || '#FFF8E1',
        icon: 'alert-circle-outline',
        description: 'Issue is open and requires action',
    },
    {
        key: 'in_progress',
        label: 'In Progress',
        color: colors.blue || '#3B82F6',
        bg: colors.blueBg || '#EFF6FF',
        icon: 'time-outline',
        description: 'Work is currently ongoing',
    },
    {
        key: 'overdue',
        label: 'Overdue',
        color: colors.red || '#DC2626',
        bg: colors.redBg || '#FEE2E2',
        icon: 'alert-circle',
        description: 'Resolution target has lapsed',
    },
    {
        key: 'completed',
        label: 'Completed',
        color: colors.green || '#10B981',
        bg: colors.greenBg || '#DCFCE7',
        icon: 'checkmark-circle-outline',
        description: 'Issue has been addressed and resolved',
    },
];

const fmtDate = (iso) => {
    if (!iso) return '—';
    try {
        return new Date(iso).toLocaleString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch (e) {
        return String(iso);
    }
};

const getAuthBearerToken = async () => {
    try {
        let token = await SecureStore.getItemAsync('auth_token');
        if (!token) token = await SecureStore.getItemAsync('token');
        if (!token) return null;
        token = token.trim().replace(/^bearer\s+/i, '').trim();
        return `Bearer ${token}`;
    } catch (_) {
        return null;
    }
};

const resolvePhotoUrl = (item) => {
    if (!item) return null;

    if (typeof item === 'object') {
        const urlCandidate =
            item.download_url ||
            item.before_photo_url ||
            item.after_photo_url ||
            item.file_url ||
            item.url ||
            item.photo_url ||
            item.uri ||
            item.path ||
            item.file_path;
        if (urlCandidate) {
            return resolvePhotoUrl(urlCandidate);
        }
        return null;
    }

    let pathOrUrl = String(item).trim();
    if (!pathOrUrl) return null;

    // Normalize Windows backslashes
    pathOrUrl = pathOrUrl.replace(/\\/g, '/');

    // Reject non-image documents (e.g. PDFs, docs, spreadsheets)
    const withoutQuery = pathOrUrl.split('?')[0].toLowerCase();
    if (/\.(pdf|doc|docx|xls|xlsx|txt|zip|rar)$/i.test(withoutQuery)) {
        return null;
    }

    // Filter out plain non-URL values like status codes, words or dates (e.g. "open", "in_progress", "2026-09-22")
    if (!pathOrUrl.includes('/') && !pathOrUrl.includes('.') && !pathOrUrl.startsWith('data:')) {
        return null;
    }

    // Fix localhost / 127.0.0.1 / 10.0.2.2 URLs returned by backend environment configs
    if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i.test(pathOrUrl)) {
        pathOrUrl = pathOrUrl.replace(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, BASE_URL);
    }

    // Force https on ufs.smsolutions.in domain (Android blocks cleartext http)
    if (pathOrUrl.startsWith('http://ufs.smsolutions.in')) {
        pathOrUrl = pathOrUrl.replace('http://ufs.smsolutions.in', 'https://ufs.smsolutions.in');
    }

    if (
        pathOrUrl.startsWith('https://') ||
        pathOrUrl.startsWith('http://') ||
        pathOrUrl.startsWith('file://') ||
        pathOrUrl.startsWith('content://') ||
        pathOrUrl.startsWith('ph://') ||
        pathOrUrl.startsWith('data:')
    ) {
        return pathOrUrl;
    }

    // Clean leading slashes and duplicate prefixes
    let clean = pathOrUrl.replace(/^\/+/, '');
    clean = clean.replace(/^public\//, '');

    if (clean.startsWith('api/')) {
        return `${BASE_URL}/${clean}`;
    }

    if (clean.startsWith('storage/')) {
        return `${BASE_URL}/${clean}`;
    }

    return `${BASE_URL}/storage/${clean}`;
};

const extractPhotos = (details, kind) => {
    const photos = [];
    if (!details || typeof details !== 'object') return photos;
    const kindLower = kind.toLowerCase(); // 'before' or 'after'

    // 1. Explicit photo/evidence keys for before / after according to UFS API standards
    const candidateKeys = [
        `${kindLower}_photo_url`,
        `${kindLower}PhotoUrl`,
        `${kindLower}_url`,
        `${kindLower}Url`,
        `${kindLower}_photo`,
        `${kindLower}_photos`,
        `${kindLower}Photo`,
        `${kindLower}Photos`,
        `${kindLower}_photo_path`,
        `${kindLower}PhotoPath`,
        `${kindLower}_image_path`,
        `${kindLower}_image`,
        `${kindLower}_images`,
        `${kindLower}ImagePath`,
        `${kindLower}Image`,
        `${kindLower}Images`,
        `${kindLower}_evidence`,
        `${kindLower}Evidence`,
        `${kindLower}_attachment`,
        `${kindLower}_attachments`,
    ];

    candidateKeys.forEach((key) => {
        const val = details[key];
        if (!val) return;

        if (Array.isArray(val)) {
            val.forEach((item) => {
                const u = resolvePhotoUrl(item);
                if (u && !photos.includes(u)) photos.push(u);
            });
        } else if (typeof val === 'string' && (val.trim().startsWith('[') || val.trim().startsWith('{'))) {
            try {
                const parsed = JSON.parse(val);
                if (Array.isArray(parsed)) {
                    parsed.forEach((item) => {
                        const u = resolvePhotoUrl(item);
                        if (u && !photos.includes(u)) photos.push(u);
                    });
                } else {
                    const u = resolvePhotoUrl(parsed);
                    if (u && !photos.includes(u)) photos.push(u);
                }
            } catch {
                const u = resolvePhotoUrl(val);
                if (u && !photos.includes(u)) photos.push(u);
            }
        } else {
            const u = resolvePhotoUrl(val);
            if (u && !photos.includes(u)) photos.push(u);
        }
    });

    // 2. Check updates timeline array for before/after photo URLs
    if (Array.isArray(details.updates)) {
        details.updates.forEach((u) => {
            if (!u || typeof u !== 'object') return;
            const urlVal = u[`${kindLower}_photo_url`] || u[`${kindLower}_photo`] || u[`${kindLower}_url`];
            if (urlVal) {
                const resolved = resolvePhotoUrl(urlVal);
                if (resolved && !photos.includes(resolved)) photos.push(resolved);
            }
        });
    }

    // 3. Also check any custom keys that contain both kind AND (photo/image/evidence)
    Object.keys(details).forEach((key) => {
        const keyLower = key.toLowerCase();
        if (
            keyLower.includes(kindLower) &&
            (keyLower.includes('photo') || keyLower.includes('image') || keyLower.includes('evidence') || keyLower.includes('pic'))
        ) {
            if (candidateKeys.includes(key)) return; // already processed
            const val = details[key];
            if (!val) return;

            if (Array.isArray(val)) {
                val.forEach((item) => {
                    const u = resolvePhotoUrl(item);
                    if (u && !photos.includes(u)) photos.push(u);
                });
            } else {
                const u = resolvePhotoUrl(val);
                if (u && !photos.includes(u)) photos.push(u);
            }
        }
    });

    // 4. Check general arrays where individual items tag their kind/type
    const generalArrayKeys = ['attachments', 'media', 'evidence', 'photos', 'images', 'files'];
    generalArrayKeys.forEach((arrKey) => {
        const arr = details[arrKey];
        if (Array.isArray(arr)) {
            arr.forEach((item) => {
                if (!item) return;
                const itemStr = JSON.stringify(item).toLowerCase();
                const itemType = (item.type || item.kind || item.category || item.tag || '').toLowerCase();
                const matchesKind =
                    itemType.includes(kindLower) ||
                    itemStr.includes(`"${kindLower}"`) ||
                    itemStr.includes(`_${kindLower}`) ||
                    itemStr.includes(`${kindLower}_`);

                if (matchesKind) {
                    const u = resolvePhotoUrl(item);
                    if (u && !photos.includes(u)) photos.push(u);
                }
            });
        }
    });

    return photos;
};

function StatusPill({ status }) {
    const s = (status ?? '').toLowerCase();
    const isCompleted = s === 'completed' || s === 'closed' || s === 'resolved';
    const isInProgress = s === 'in_progress';
    const isOverdue = s === 'overdue';

    let bg = colors.amberBg || '#FFF8E1';
    let color = colors.amber || '#F59E0B';

    if (isCompleted) {
        bg = colors.greenBg || '#E8F5E9';
        color = colors.green || '#10B981';
    } else if (isInProgress) {
        bg = colors.blueBg || '#EFF6FF';
        color = colors.blue || '#3B82F6';
    } else if (isOverdue) {
        bg = colors.redBg || '#FEE2E2';
        color = colors.red || '#DC2626';
    }

    return (
        <View style={[styles.statusPill, { backgroundColor: bg }]}>
            <Text style={[styles.statusText, { color }]}>
                {status ? status.replace('_', ' ').toUpperCase() : 'PENDING'}
            </Text>
        </View>
    );
}

function Photo({ uri, authHeader, onPress }) {
    const [dataUrl, setDataUrl] = useState(null);
    const [imgError, setImgError] = useState(false);
    const [loading, setLoading] = useState(true);

    // Android's Image loader drops/ignores the Authorization header on protected
    // URLs (401), so download the bytes with fetch and render a data URL instead.
    useEffect(() => {
        let mounted = true;
        setDataUrl(null);
        setImgError(false);
        setLoading(true);
        if (!uri) return undefined;

        (async () => {
            try {
                const bearer = authHeader
                    ? `Bearer ${authHeader.trim().replace(/^bearer\s+/i, '').trim()}`
                    : await getAuthBearerToken();
                const result = await fetchAuthenticatedDataUrl(uri, bearer);
                if (mounted) setDataUrl(result);
            } catch (err) {
                console.warn('[IssueDetails] Image load error on:', uri, err?.message);
                if (mounted) setImgError(true);
            } finally {
                if (mounted) setLoading(false);
            }
        })();

        return () => { mounted = false; };
    }, [uri, authHeader]);

    if (!uri) return null;

    return (
        <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => dataUrl && onPress?.(dataUrl)}
            style={styles.photoWrap}
        >
            {dataUrl && (
                <Image source={{ uri: dataUrl }} style={styles.photo} resizeMode="cover" />
            )}
            {loading && (
                <View style={[styles.photo, styles.photoLoading]}>
                    <ActivityIndicator size="small" color={colors.blue} />
                </View>
            )}
            {imgError && (
                <View style={[styles.photo, styles.photoError]}>
                    <Ionicons name="image-outline" size={20} color={colors.textMuted} />
                    <Text style={styles.photoErrorText}>Image Unavailable</Text>
                </View>
            )}
        </TouchableOpacity>
    );
}

function Section({ label, children }) {
    return (
        <View style={styles.section}>
            <Text style={styles.label}>{label}</Text>
            {children}
        </View>
    );
}

export default function IssueDetails({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => fetchIssueDetails(true));

    const passedIssue = route?.params?.issue;
    const issueId = route?.params?.issueId || route?.params?.id || passedIssue?.id;

    const [details, setDetails] = useState(passedIssue ?? null);
    const [loading, setLoading] = useState(!passedIssue && !!issueId);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);
    const [authToken, setAuthToken] = useState(null);
    const [tokenType, setTokenType] = useState('Bearer');
    const [previewImage, setPreviewImage] = useState(null);

    // PC & PMO role control & status update state
    const [isPcOrPmo, setIsPcOrPmo] = useState(false);
    const [showStatusModal, setShowStatusModal] = useState(false);
    const [selectedStatus, setSelectedStatus] = useState('open');
    const [statusRemarks, setStatusRemarks] = useState('');
    const [updatingStatus, setUpdatingStatus] = useState(false);

    const fetchIssueDetails = useCallback(async (isRefresh = false) => {
        if (!issueId) {
            setLoading(false);
            return;
        }

        try {
            if (isRefresh) setRefreshing(true);
            else if (!details) setLoading(true);
            setError(null);

            const token = await SecureStore.getItemAsync('auth_token');
            const type = (await SecureStore.getItemAsync('token_type')) || 'Bearer';
            if (token) setAuthToken(token);
            if (type) setTokenType(type);

            console.log(`Fetching issue details from GET ${BASE_URL}/api/site-issues/${issueId}`);
            const response = await fetch(`${BASE_URL}/api/site-issues/${issueId}`, {
                headers: {
                    Authorization: `${type} ${token}`,
                    Accept: 'application/json',
                },
            });

            const json = await response.json();
            console.log('Site issue detail API response:', json);

            if (response.ok && (json.success || json.data || json.id)) {
                const data = json.data?.issue ?? json.data ?? json;
                setDetails(data);
            } else {
                setError(json?.message || 'Failed to load site issue details.');
            }
        } catch (err) {
            console.error('Error fetching site issue details:', err);
            setError(err.message || 'Network request failed.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [issueId, details]);

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const type = (await SecureStore.getItemAsync('token_type')) || 'Bearer';
                if (mounted && token) {
                    setAuthToken(token);
                    setTokenType(type);
                }

                // Check logged-in user role strictly for PC and PMO permission
                const rawUser = await SecureStore.getItemAsync('auth_user');
                const user = rawUser ? JSON.parse(rawUser) : null;
                const routeUser = route?.params?.user;
                const effectiveUser = user || routeUser;

                const primaryRole =
                    getPrimaryRole(effectiveUser) ||
                    normalizeRole(effectiveUser?.roles?.[0]) ||
                    normalizeRole(effectiveUser?.role);

                const extractRoleName = (r) => {
                    if (!r) return '';
                    if (typeof r === 'string') return r.toLowerCase().trim();
                    if (typeof r === 'object') return String(r.name || r.slug || r.role || '').toLowerCase().trim();
                    return String(r).toLowerCase().trim();
                };

                const rawRoles = Array.isArray(effectiveUser?.roles)
                    ? effectiveUser.roles
                    : (effectiveUser?.role ? [effectiveUser.role] : []);

                const userRoles = rawRoles.map(extractRoleName).filter(Boolean);
                if (effectiveUser?.designation) {
                    userRoles.push(extractRoleName(effectiveUser.designation));
                }
                if (effectiveUser?.user_type) {
                    userRoles.push(extractRoleName(effectiveUser.user_type));
                }

                const reviewerRoles = [
                    'pc',
                    'project_coordinator',
                    'project-coordinator',
                    'project coordinator',
                    'pmo',
                    'pmo_head',
                    'pmo-head',
                    'pmo head',
                ];

                const allowed =
                    primaryRole === ROLES.PC ||
                    primaryRole === ROLES.PMO ||
                    userRoles.some((r) => reviewerRoles.some((target) => r === target || r.includes(target)));

                if (mounted) {
                    setIsPcOrPmo(Boolean(allowed));
                }
            } catch (e) {
                console.warn('Error loading token and role in IssueDetails:', e);
            }
        })();
        return () => { mounted = false; };
    }, [route?.params?.user]);

    useEffect(() => {
        fetchIssueDetails();
    }, [issueId]);

    const authHeader = authToken ? `${tokenType} ${authToken}` : undefined;

    // Data extraction with fallbacks
    const displayId = details?.reference || (details?.id ? `ISS-${String(details.id).padStart(5, '0')}` : '—');
    const displayTitle = details?.title || details?.subject || 'Untitled Issue';
    const displayStatus = details?.status || 'Pending';
    const displayPriority = details?.priority || 'High';
    const displayRaisedOn = fmtDate(details?.created_at || details?.reported_date || details?.reportedOn);
    const displaySite = details?.tower_name || details?.tower?.name || details?.siteName || details?.site?.name || '—';
    const displayLocation = details?.location_area || details?.location || '—';
    const displayDescription = details?.reason || details?.description || details?.notes || 'No description provided.';

    // Before / After photo processing
    const beforePhotos = extractPhotos(details, 'before');
    const afterPhotos = extractPhotos(details, 'after');

    // Updates processing
    const updates = Array.isArray(details?.updates) && details.updates.length > 0
        ? details.updates.map((u, idx) => {
            const author = u.author?.name;
            // General updates are remarks added by PC / PMO (no status change)
            const isGeneral = u.update_type === 'general';
            // What was written: description (+ remarks if different), shown under the heading
            const written = [u.description, u.remarks, u.note, u.notes]
                .map((s) => (typeof s === 'string' ? s.trim() : ''))
                .filter((s, i, all) => s && all.indexOf(s) === i)
                .join('\n');

            return {
                id: u.id || `upd-${idx}`,
                date: fmtDate(u.created_at || u.date),
                text: u.text || (isGeneral
                    ? (author ? `Remark by ${author}` : 'Remark added')
                    : (author ? `Updated by ${author}` : `Status: ${u.status || 'Updated'}`)),
                note: written || null,
                status: u.status,
                color: isGeneral
                    ? (colors.purple ?? colors.blue)
                    : (u.status === 'completed' || u.status === 'closed')
                        ? colors.green
                        : (u.status === 'in_progress'
                            ? colors.blue
                            : (u.status === 'overdue' ? colors.red : colors.amber)),
            };
        })
        : [
            {
                id: 'created',
                date: displayRaisedOn,
                text: details?.owner?.name ? `Raised by ${details.owner.name}` : 'Issue Reported',
                status: displayStatus,
                color: (displayStatus.toLowerCase() === 'completed' || displayStatus.toLowerCase() === 'closed')
                    ? colors.green
                    : (displayStatus.toLowerCase() === 'in_progress'
                        ? colors.blue
                        : (displayStatus.toLowerCase() === 'overdue' ? colors.red : colors.amber)),
            },
        ];

    const priorityStyle = (p) => {
        const key = (p ?? '').toLowerCase();
        if (key === 'low') return { bg: colors.greenBg, color: colors.green };
        if (key === 'medium') return { bg: colors.amberBg, color: colors.amber };
        return { bg: colors.redBg, color: colors.red };
    };
    const pStyle = priorityStyle(displayPriority);

    const openStatusModal = () => {
        if (!isPcOrPmo) return;
        const current = String(details?.status ?? displayStatus ?? 'open')
            .toLowerCase()
            .trim()
            .replace(' ', '_');
        const matched = STATUS_OPTIONS.find((s) => s.key === current);
        setSelectedStatus(matched ? matched.key : 'open');
        setStatusRemarks('');
        setShowStatusModal(true);
    };

    const handleUpdateStatus = async () => {
        if (!isPcOrPmo) {
            Alert.alert('Access Denied', 'Status updates are restricted to Project Coordinator (PC) and PMO.');
            return;
        }

        const targetId = details?.id || issueId;
        if (!targetId) {
            Alert.alert('Error', 'Unable to find issue ID.');
            return;
        }

        if (!selectedStatus) {
            Alert.alert('Required', 'Please select a status to update.');
            return;
        }

        try {
            setUpdatingStatus(true);
            const token = authToken || (await SecureStore.getItemAsync('auth_token'));
            const type = tokenType || (await SecureStore.getItemAsync('token_type')) || 'Bearer';

            const formData = new FormData();
            formData.append('update_type', 'status_update');
            formData.append('status', selectedStatus);

            if (statusRemarks && statusRemarks.trim()) {
                formData.append('remarks', statusRemarks.trim());
                formData.append('description', statusRemarks.trim());
            }

            const url = `${BASE_URL}/api/site-issues/${targetId}/updates`;
            console.log(`Submitting status update to POST ${url} with status: ${selectedStatus}`);

            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    Authorization: `${type} ${token}`,
                    Accept: 'application/json',
                },
                body: formData,
            });

            const json = await response.json();
            console.log('Site issue status update API response:', json);

            if (response.ok && (json.success || json.data || json.id || json.status)) {
                setShowStatusModal(false);
                setStatusRemarks('');
                setDetails((prev) => (prev ? { ...prev, status: selectedStatus } : prev));
                Alert.alert(
                    'Status Updated',
                    json?.message || `Issue status successfully updated to "${selectedStatus.replace('_', ' ').toUpperCase()}".`
                );
                await fetchIssueDetails(true);
            } else {
                const msg =
                    json?.message ||
                    (json?.errors ? Object.values(json.errors).flat().join('\n') : 'Failed to update issue status.');
                Alert.alert('Update Failed', msg);
            }
        } catch (err) {
            console.error('Error updating issue status:', err);
            Alert.alert('Error', err.message || 'Network request failed. Please check your connection.');
        } finally {
            setUpdatingStatus(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerButton}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={10}
                >
                    <Ionicons
                        name="chevron-back"
                        size={24}
                        color={colors.textPrimary}
                    />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Issue Details</Text>

                <View style={styles.headerActions}>
                    <TouchableOpacity
                        onPress={() =>
                            navigation?.navigate?.('IssueDetailsUpdate', { issue: details || passedIssue, isPcOrPmo })
                        }
                        hitSlop={10}
                        style={styles.headerActionBtn}
                    >
                        <Ionicons
                            name="create-outline"
                            size={19}
                            color={colors.textPrimary}
                        />
                    </TouchableOpacity>

                    <TouchableOpacity
                        onPress={() => fetchIssueDetails(true)}
                        hitSlop={10}
                        style={styles.headerActionBtn}
                    >
                        <Ionicons
                            name="refresh-outline"
                            size={19}
                            color={colors.blue}
                        />
                    </TouchableOpacity>
                </View>
            </View>

            {loading ? (
                <View style={styles.centerContainer}>
                    <ActivityIndicator size="large" color={colors.blue} />
                    <Text style={styles.loadingText}>Loading issue details...</Text>
                </View>
            ) : error && !details ? (
                <View style={styles.centerContainer}>
                    <Ionicons name="alert-circle-outline" size={40} color={colors.red} />
                    <Text style={styles.errorText}>{error}</Text>
                    <TouchableOpacity style={styles.retryButton} onPress={() => fetchIssueDetails()}>
                        <Text style={styles.retryText}>Retry</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={styles.content}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={() => fetchIssueDetails(true)} colors={[colors.blue]} />
                    }
                >
                    <View style={styles.topRow}>
                        <View style={styles.statusPillGroup}>
                            <StatusPill status={displayStatus} />
                            {isPcOrPmo && (
                                <TouchableOpacity
                                    style={styles.quickStatusUpdateBtn}
                                    onPress={openStatusModal}
                                    activeOpacity={0.75}
                                    hitSlop={8}
                                >
                                    <Ionicons name="pencil" size={11} color={colors.blue} />
                                    <Text style={styles.quickStatusUpdateText}>Update</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                        <Text style={styles.id}>ID: {displayId}</Text>
                    </View>

                    <Text style={styles.title}>{displayTitle}</Text>

                    <View style={styles.datePriorityRow}>
                        <View style={styles.dateRow}>
                            <Ionicons
                                name="calendar-outline"
                                size={15}
                                color={colors.textSecondary}
                            />
                            <Text style={styles.date}>{displayRaisedOn}</Text>
                        </View>

                        <View style={[styles.priorityPill, { backgroundColor: pStyle.bg }]}>
                            <Text style={[styles.priorityText, { color: pStyle.color }]}>
                                {displayPriority}
                            </Text>
                        </View>
                    </View>

                    <Section label="Site">
                        <Text style={styles.value}>{displaySite}</Text>
                    </Section>

                    <Section label="Location">
                        <Text style={styles.value}>{displayLocation}</Text>
                    </Section>

                    <Section label="Description">
                        <Text style={styles.description}>{displayDescription}</Text>
                    </Section>

                    <Section label="Evidence">
                        <Text style={styles.photoLabel}>Before</Text>
                        <View style={styles.photoRow}>
                            {beforePhotos.length > 0 ? (
                                beforePhotos.map((uri, index) => (
                                    <Photo uri={uri} authHeader={authHeader} onPress={setPreviewImage} key={`before-${index}`} />
                                ))
                            ) : (
                                <Text style={styles.noPhotoText}>No before photo attached</Text>
                            )}
                        </View>

                        <Text style={styles.photoLabel}>After</Text>
                        <View style={styles.photoRow}>
                            {afterPhotos.length > 0 ? (
                                afterPhotos.map((uri, index) => (
                                    <Photo uri={uri} authHeader={authHeader} onPress={setPreviewImage} key={`after-${index}`} />
                                ))
                            ) : (
                                <Text style={styles.noPhotoText}>No after photo attached</Text>
                            )}
                        </View>
                    </Section>

                    <Section label="Status & Updates">
                        <View style={styles.timeline}>
                            {updates.map((update, index) => (
                                <View style={styles.update} key={update.id}>
                                    {index < updates.length - 1 && (
                                        <View style={styles.timelineLine} />
                                    )}

                                    <View
                                        style={[
                                            styles.timelineDot,
                                            { backgroundColor: update.color },
                                        ]}
                                    />

                                    <View style={styles.updateContent}>
                                        <Text style={styles.updateDate}>{update.date}</Text>
                                        <Text style={styles.updateText}>{update.text}</Text>

                                        {!!update.note && (
                                            <Text style={styles.updateNote}>{update.note}</Text>
                                        )}
                                    </View>

                                    {!!update.status && <StatusPill status={update.status} />}
                                </View>
                            ))}
                        </View>
                    </Section>
                </ScrollView>
            )}

            <Modal
                visible={!!previewImage}
                transparent
                animationType="fade"
                onRequestClose={() => setPreviewImage(null)}
            >
                <TouchableOpacity
                    style={styles.modalOverlay}
                    activeOpacity={1}
                    onPress={() => setPreviewImage(null)}
                >
                    <TouchableOpacity
                        style={styles.modalCloseBtn}
                        onPress={() => setPreviewImage(null)}
                        hitSlop={10}
                    >
                        <Ionicons name="close" size={26} color={colors.white} />
                    </TouchableOpacity>
                    {previewImage && (
                        <Image
                            source={
                                previewImage.startsWith('http') && (authHeader || authToken)
                                    ? {
                                        uri: previewImage,
                                        headers: {
                                            Authorization: authHeader || `Bearer ${String(authToken).replace(/^bearer\s+/i, '').trim()}`,
                                            Accept: 'application/json, image/*',
                                        },
                                    }
                                    : { uri: previewImage }
                            }
                            style={styles.modalImage}
                            resizeMode="contain"
                        />
                    )}
                </TouchableOpacity>
            </Modal>

            {/* Status Update Modal for PC & PMO */}
            <Modal
                visible={showStatusModal}
                transparent
                animationType="fade"
                onRequestClose={() => !updatingStatus && setShowStatusModal(false)}
            >
                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                    style={styles.statusModalBackdrop}
                >
                    <TouchableOpacity
                        style={styles.statusModalBackdropTouch}
                        activeOpacity={1}
                        onPress={() => !updatingStatus && setShowStatusModal(false)}
                    />
                    <View style={styles.statusModalSheet}>
                        <View style={styles.sheetHandle} />

                        <View style={styles.sheetHeader}>
                            <View style={styles.sheetHeaderLeft}>
                                <View style={styles.sheetIconBox}>
                                    <Ionicons name="swap-horizontal" size={20} color={colors.blue} />
                                </View>
                                <View>
                                    <Text style={styles.sheetTitle}>Update Issue Status</Text>
                                    <View style={styles.roleTag}>
                                        <Text style={styles.roleTagText}>PC & PMO Authorized</Text>
                                    </View>
                                </View>
                            </View>
                            <TouchableOpacity
                                style={styles.sheetCloseBtn}
                                onPress={() => !updatingStatus && setShowStatusModal(false)}
                                hitSlop={10}
                            >
                                <Ionicons name="close" size={20} color={colors.textSecondary} />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.currentStatusRow}>
                            <Text style={styles.currentStatusLabel}>Current Status:</Text>
                            <StatusPill status={displayStatus} />
                        </View>

                        <Text style={styles.optionsSectionTitle}>Select New Status</Text>
                        <View style={styles.statusOptionsContainer}>
                            {STATUS_OPTIONS.map((item) => {
                                const isSelected = selectedStatus === item.key;
                                return (
                                    <TouchableOpacity
                                        key={item.key}
                                        style={[
                                            styles.statusCard,
                                            isSelected && {
                                                borderColor: item.color,
                                                backgroundColor: item.bg,
                                            },
                                        ]}
                                        activeOpacity={0.8}
                                        onPress={() => setSelectedStatus(item.key)}
                                    >
                                        <View style={styles.statusCardLeft}>
                                            <View
                                                style={[
                                                    styles.statusCardIcon,
                                                    { backgroundColor: isSelected ? colors.white : item.bg },
                                                ]}
                                            >
                                                <Ionicons name={item.icon} size={18} color={item.color} />
                                            </View>
                                            <View>
                                                <Text
                                                    style={[
                                                        styles.statusCardLabel,
                                                        isSelected && { color: item.color, fontWeight: '800' },
                                                    ]}
                                                >
                                                    {item.label}
                                                </Text>
                                                <Text style={styles.statusCardDesc}>{item.description}</Text>
                                            </View>
                                        </View>
                                        <Ionicons
                                            name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                                            size={20}
                                            color={isSelected ? item.color : colors.textMuted}
                                        />
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <Text style={styles.optionsSectionTitle}>Remarks / Notes (Optional)</Text>
                        <View style={styles.remarksInputContainer}>
                            <TextInput
                                style={styles.remarksInputField}
                                placeholder="Add notes for this status update..."
                                placeholderTextColor={colors.textMuted}
                                value={statusRemarks}
                                onChangeText={setStatusRemarks}
                                multiline
                                maxLength={300}
                                textAlignVertical="top"
                            />
                            <Text style={styles.remarksCharCount}>{statusRemarks.length}/300</Text>
                        </View>

                        <View style={styles.sheetButtonsRow}>
                            <TouchableOpacity
                                style={styles.sheetCancelBtn}
                                onPress={() => setShowStatusModal(false)}
                                disabled={updatingStatus}
                            >
                                <Text style={styles.sheetCancelBtnText}>Cancel</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[styles.sheetSubmitBtn, updatingStatus && { opacity: 0.7 }]}
                                onPress={handleUpdateStatus}
                                disabled={updatingStatus}
                            >
                                {updatingStatus ? (
                                    <ActivityIndicator size="small" color={colors.white} />
                                ) : (
                                    <>
                                        <Ionicons name="checkmark-sharp" size={17} color={colors.white} />
                                        <Text style={styles.sheetSubmitBtnText}>Save Status</Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            <BottomTabBar
                active="Sites"
                onNavigate={(routeName) => navigation?.navigate?.(routeName)}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: colors.white,
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    loadingText: {
        marginTop: 12,
        fontSize: 14,
        fontWeight: '600',
        color: colors.textSecondary,
    },
    errorText: {
        marginTop: 12,
        fontSize: 14,
        color: colors.red,
        textAlign: 'center',
    },
    retryButton: {
        marginTop: 16,
        paddingHorizontal: 20,
        paddingVertical: 10,
        backgroundColor: colors.blue,
        borderRadius: 8,
    },
    retryText: {
        color: colors.white,
        fontWeight: '700',
        fontSize: 13,
    },
    noPhotoText: {
        fontSize: 12,
        color: colors.textMuted,
        fontStyle: 'italic',
    },

    header: {
        height: 54,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    headerButton: {
        width: 34,
        height: 34,
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    headerActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },

    headerActionBtn: {
        padding: 4,
    },

    content: {
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 102,
    },

    topRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },

    statusPill: {
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 5,
    },

    statusText: {
        fontSize: 10,
        fontWeight: '800',
    },

    id: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    title: {
        marginTop: 12,
        fontSize: 16,
        lineHeight: 21,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    datePriorityRow: {
        marginTop: 9,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },

    dateRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },

    date: {
        fontSize: 11.5,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    priorityPill: {
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: 5,
        backgroundColor: colors.redBg,
    },

    priorityText: {
        fontSize: 10,
        fontWeight: '800',
        color: colors.red,
    },

    section: {
        marginTop: 17,
    },

    label: {
        marginBottom: 5,
        fontSize: 12,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    value: {
        fontSize: 12.5,
        lineHeight: 18,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    description: {
        fontSize: 12.5,
        lineHeight: 18,
        color: colors.textSecondary,
    },

    photoLabel: {
        marginTop: 4,
        marginBottom: 7,
        fontSize: 11,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    photoRow: {
        flexDirection: 'row',
        gap: 8,
    },

    photoWrap: {
        position: 'relative',
        borderRadius: 8,
        overflow: 'hidden',
    },

    photo: {
        width: 100,
        height: 80,
        borderRadius: 8,
        backgroundColor: colors.border,
    },

    photoLoading: {
        position: 'absolute',
        top: 0,
        left: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F3F4F6',
    },

    photoError: {
        position: 'absolute',
        top: 0,
        left: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F9FAFB',
        borderWidth: 1,
        borderColor: colors.border,
        padding: 4,
    },

    photoErrorText: {
        fontSize: 9.5,
        fontWeight: '600',
        color: colors.textMuted,
        marginTop: 3,
        textAlign: 'center',
    },

    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.9)',
        justifyContent: 'center',
        alignItems: 'center',
    },

    modalCloseBtn: {
        position: 'absolute',
        top: 48,
        right: 20,
        zIndex: 10,
        padding: 8,
    },

    modalImage: {
        width: '90%',
        height: '80%',
    },

    timeline: {
        paddingTop: 1,
    },

    update: {
        minHeight: 61,
        flexDirection: 'row',
        position: 'relative',
    },

    timelineDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        marginTop: 5,
    },

    timelineLine: {
        position: 'absolute',
        left: 3.5,
        top: 13,
        height: '100%',
        width: 1.5,
        backgroundColor: colors.border,
    },

    updateContent: {
        flex: 1,
        paddingLeft: 13,
        paddingRight: 8,
    },

    updateDate: {
        fontSize: 10.5,
        color: colors.textSecondary,
    },

    updateText: {
        marginTop: 3,
        fontSize: 11.5,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    updateNote: {
        marginTop: 4,
        fontSize: 11.5,
        color: colors.textSecondary,
    },

    statusPillGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },

    quickStatusUpdateBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3.5,
        borderRadius: 5,
        backgroundColor: colors.blueBg || '#EFF6FF',
        borderWidth: 1,
        borderColor: '#BFDBFE',
    },

    quickStatusUpdateText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: colors.blue,
    },

    statusModalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        justifyContent: 'flex-end',
    },

    statusModalBackdropTouch: {
        flex: 1,
    },

    statusModalSheet: {
        backgroundColor: colors.white,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingHorizontal: 20,
        paddingTop: 12,
        paddingBottom: Platform.OS === 'ios' ? 34 : 22,
        maxHeight: '92%',
    },

    sheetHandle: {
        width: 38,
        height: 4,
        borderRadius: 2,
        backgroundColor: colors.border,
        alignSelf: 'center',
        marginBottom: 12,
    },

    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    sheetHeaderLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },

    sheetIconBox: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: colors.blueBg || '#EFF6FF',
        alignItems: 'center',
        justifyContent: 'center',
    },

    sheetTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    roleTag: {
        marginTop: 2,
        alignSelf: 'flex-start',
        backgroundColor: colors.blueBg || '#EFF6FF',
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
    },

    roleTagText: {
        fontSize: 9.5,
        fontWeight: '700',
        color: colors.blue,
    },

    sheetCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: '#F3F4F6',
        alignItems: 'center',
        justifyContent: 'center',
    },

    currentStatusRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 12,
        marginBottom: 6,
    },

    currentStatusLabel: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    optionsSectionTitle: {
        fontSize: 12,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 11,
        marginBottom: 8,
    },

    statusOptionsContainer: {
        gap: 8,
    },

    statusCard: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 9,
        borderWidth: 1.5,
        borderColor: colors.border,
        backgroundColor: '#FAFAFA',
    },

    statusCardLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        flex: 1,
    },

    statusCardIcon: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },

    statusCardLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    statusCardDesc: {
        fontSize: 10.5,
        color: colors.textMuted,
        marginTop: 1,
    },

    remarksInputContainer: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 11,
        paddingTop: 8,
        paddingBottom: 22,
        minHeight: 68,
        position: 'relative',
        backgroundColor: '#FAFAFA',
    },

    remarksInputField: {
        fontSize: 12,
        color: colors.textPrimary,
        lineHeight: 16,
    },

    remarksCharCount: {
        position: 'absolute',
        right: 8,
        bottom: 5,
        fontSize: 9.5,
        color: colors.textMuted,
    },

    sheetButtonsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginTop: 16,
    },

    sheetCancelBtn: {
        flex: 1,
        height: 42,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F3F4F6',
    },

    sheetCancelBtnText: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    sheetSubmitBtn: {
        flex: 1.6,
        height: 42,
        borderRadius: 8,
        backgroundColor: colors.blue,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },

    sheetSubmitBtnText: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.white,
    },
});