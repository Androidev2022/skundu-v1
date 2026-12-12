import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Feather as Icon } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import BottomTabBar from '../components/BottomTabBar';

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */
import { BASE_URL } from '../config';
import { getFileUrl, isImage, fetchAuthenticatedDataUrl } from '../utils/fileUtils';
import AttachmentViewer from '../components/AttachmentViewer';
const STORAGE_URL = `${BASE_URL}/storage`; // file_path is relative to /storage/

/**
 * URL of an attachment: the API's own url/download_url when it sends one,
 * else the public /storage path built from file_path.
 */
const attachmentUrl = (file) => {
    const direct = file?.download_url || file?.url || file?.file_url;
    if (direct) return getFileUrl(direct);
    return file?.file_path ? `${STORAGE_URL}/${String(file.file_path).replace(/^\/+/, '')}` : null;
};

const isPhotoAttachment = (file) => file?.kind === 'photo' || isImage(file);

/** All attachments: the shortage's own plus those added with each update (no duplicates). */
const collectAttachments = (d) => {
    const seen = new Set();
    const all = [];
    const add = (f) => {
        if (!f) return;
        const key = f.id ?? f.file_path ?? f.url ?? f.download_url;
        if (key != null && seen.has(key)) return;
        if (key != null) seen.add(key);
        all.push(f);
    };
    (d?.attachments ?? []).forEach(add);
    (d?.updates ?? []).forEach((u) => (u?.attachments ?? []).forEach(add));
    return all;
};

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */
const COLORS = {
    primary: '#1D4ED8',
    screen: '#F4F5F7',
    card: '#FFFFFF',
    border: '#E6E8EC',
    divider: '#EDEFF2',
    thumb: '#F1F2F4',
    text: '#111827',
    body: '#374151',
    muted: '#8A94A6',
    danger: '#E23B3B',
    open: '#E23B3B',
    openBg: '#FDECEC',
    progress: '#E9930B',
    progressBg: '#FDF3E0',
    closed: '#1F9D51',
    closedBg: '#E8F6ED',
};

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;

const STATUS = {
    open:        { label: 'OPEN',        color: COLORS.open,     bg: COLORS.openBg },
    in_progress: { label: 'IN PROGRESS', color: COLORS.progress, bg: COLORS.progressBg },
    completed:   { label: 'COMPLETED',   color: COLORS.closed,   bg: COLORS.closedBg },
    closed:      { label: 'CLOSED',      color: COLORS.closed,   bg: COLORS.closedBg },
};

const MENU_ACTIONS = [
    { key: 'status', label: 'Update status', icon: 'refresh-cw', hideWhenClosed: true },
    { key: 'close',  label: 'Close shortage', icon: 'check-circle', hideWhenClosed: true },
];

/** Final statuses: the shortage can no longer be updated or closed */
const CLOSED_STATUSES = ['closed', 'completed'];
const isClosedStatus = (status) =>
    CLOSED_STATUSES.includes(String(status ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_'));

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const fmtBytes = bytes => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const fmtDate = iso => {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });
};

/**
 * Map a raw API update object → timeline item shape the UI expects.
 */
const mapUpdate = u => ({
    id: u.id,
    time: fmtDate(u.created_at),
    title: u.author?.name
        ? `${capitalise(u.status?.replace('_', ' '))} — ${u.author.name}`
        : capitalise(u.status?.replace('_', ' ')),
    note: u.remarks || null,
    tone: u.status === 'open' ? 'danger'
        : u.status === 'in_progress' ? 'progress'
        : 'primary',
    badge: u.status,
    attachments: u.attachments ?? [],
});

const capitalise = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

/* ------------------------------------------------------------------ */
/* Reusable components                                                 */
/* ------------------------------------------------------------------ */
const StatusPill = ({ status, small }) => {
    const s = STATUS[status] ?? STATUS.open;
    return (
        <View style={[styles.pill, { backgroundColor: s.bg }, small && styles.pillSmall]}>
            <Text style={[styles.pillText, { color: s.color }, small && styles.pillTextSmall]}>
                {s.label}
            </Text>
        </View>
    );
};

const Section = ({ title, children, style }) => (
    <View style={[styles.section, style]}>
        {!!title && <Text style={styles.sectionTitle}>{title}</Text>}
        {children}
    </View>
);

const DetailRow = ({ label, value, valueStyle, last }) => (
    <View style={[styles.detailRow, last && styles.detailRowLast]}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={[styles.detailValue, valueStyle]}>{value ?? '—'}</Text>
    </View>
);

const TimelineItem = ({ item, isLast }) => {
    const tint =
        item.tone === 'primary' ? COLORS.primary
        : item.tone === 'danger' ? COLORS.danger
        : COLORS.progress;
    return (
        <View style={styles.timelineRow}>
            <View style={styles.timelineGutter}>
                <View style={[styles.dot, { borderColor: tint }]} />
                {!isLast && <View style={styles.connector} />}
            </View>
            <View style={[styles.timelineBody, isLast && styles.timelineBodyLast]}>
                <View style={styles.timelineHeader}>
                    <Text style={styles.timelineTime}>{item.time}</Text>
                    {!!item.badge && <StatusPill status={item.badge} small />}
                </View>
                <Text style={styles.timelineTitle}>{item.title}</Text>
                {!!item.note && <Text style={styles.timelineNote}>{item.note}</Text>}
            </View>
        </View>
    );
};

/**
 * Photo thumbnail fetched with the auth token (a plain <Image uri> sends no
 * token, so protected files come up blank).
 */
const AuthThumb = ({ url, style }) => {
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
                if (active) setDataUrl(result);
            } catch (err) {
                console.warn('[MaterialShortageDetails] thumbnail load error:', err);
                if (active) setFailed(true);
            }
        })();
        return () => { active = false; };
    }, [url]);

    if (dataUrl) return <Image source={{ uri: dataUrl }} style={style} />;
    return (
        <View style={[style, styles.attachThumbEmpty]}>
            {failed
                ? <Icon name="image" size={16} color={COLORS.muted} />
                : <ActivityIndicator size="small" color={COLORS.muted} />}
        </View>
    );
};

const AttachmentCard = ({ file, onOpen }) => {
    const url = attachmentUrl(file);
    const isPhoto = isPhotoAttachment(file);
    const name = file.display_name || file.original_name || file.name || file.file_name || 'Attachment';

    // Opens in the in-app viewer (photos and PDFs shown right on the screen)
    const open = () => {
        if (!url) {
            Alert.alert('File not available', 'This file could not be found on the server.');
            return;
        }
        onOpen?.({
            url,
            name,
            mime_type: file.mime_type || file.type || '',
            kind: file.kind,
            isImage: isPhoto,
        });
    };

    return (
        <TouchableOpacity style={styles.attachCard} activeOpacity={0.8} onPress={open}>
            {isPhoto && url ? (
                <AuthThumb url={url} style={styles.attachThumb} />
            ) : (
                <View style={[styles.attachThumb, styles.attachThumbEmpty]}>
                    <Icon name="file" size={16} color={COLORS.muted} />
                </View>
            )}
            <View style={styles.flex1}>
                <Text style={styles.attachName} numberOfLines={1}>
                    {name}
                </Text>
                {!!file.size_bytes && <Text style={styles.attachSize}>{fmtBytes(file.size_bytes)}</Text>}
            </View>
            <Icon name="maximize-2" size={15} color={COLORS.muted} />
        </TouchableOpacity>
    );
};

/* ------------------------------------------------------------------ */
/* Loading skeleton                                                    */
/* ------------------------------------------------------------------ */
const Skeleton = ({ w, h, style }) => (
    <View style={[{ width: w, height: h, borderRadius: 6, backgroundColor: '#E5E7EB' }, style]} />
);

const LoadingSkeleton = () => (
    <View style={{ padding: 16 }}>
        <Skeleton w={80} h={24} style={{ marginBottom: 16 }} />
        <Skeleton w="70%" h={18} style={{ marginBottom: 8 }} />
        <Skeleton w="50%" h={14} style={{ marginBottom: 24 }} />
        <Skeleton w="100%" h={80} style={{ borderRadius: 10, marginBottom: 16 }} />
        <Skeleton w="100%" h={140} style={{ borderRadius: 10, marginBottom: 16 }} />
        <Skeleton w="100%" h={120} style={{ borderRadius: 10 }} />
    </View>
);

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */
const MaterialShortageDetailsScreen = ({ navigation, route }) => {
    const shortageId = route?.params?.id ?? route?.params?.shortage?.id;

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    // Attachment open in the full-screen in-app viewer (null = closed)
    const [viewerFile, setViewerFile] = useState(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [closeModalOpen, setCloseModalOpen] = useState(false);
    const [closeRemarks, setCloseRemarks] = useState('');
    const [closing, setClosing] = useState(false);

    const fetchDetails = useCallback(async () => {
        if (!shortageId) {
            setError('No shortage ID provided.');
            setLoading(false);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const token     = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const res  = await fetch(`${BASE_URL}/api/material-shortages/${shortageId}`, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();

            if (!res.ok || !json?.success) {
                setError(json?.message ?? 'Failed to load shortage details.');
                return;
            }
            setData(json.data);
        } catch (err) {
            setError(err.message ?? 'Network error.');
        } finally {
            setLoading(false);
        }
    }, [shortageId]);

    useEffect(() => { fetchDetails(); }, [fetchDetails]);

    useFocusEffect(
        useCallback(() => {
            fetchDetails();
        }, [fetchDetails])
    );

    const go = (screen, params) => navigation && navigation.navigate(screen, params);

    const handleCloseShortage = async () => {
        setClosing(true);
        try {
            const token     = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const payload = {
                remarks: closeRemarks.trim() || 'Material shortage closed',
            };

            const res = await fetch(`${BASE_URL}/api/material-shortages/${shortageId}/close`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
                body: JSON.stringify(payload),
            });

            const json = await res.json();

            if (!res.ok || !json?.success) {
                Alert.alert('Error', json?.message ?? 'Failed to close shortage.');
                return;
            }

            setCloseModalOpen(false);
            setCloseRemarks('');
            Alert.alert('Success', json?.message ?? 'Material shortage closed successfully.');
            fetchDetails();
        } catch (err) {
            console.error('[handleCloseShortage] Error:', err);
            Alert.alert('Error', err.message ?? 'Network error while closing shortage.');
        } finally {
            setClosing(false);
        }
    };

    const handleMenu = key => {
        setMenuOpen(false);
        // A closed shortage can't be updated or closed again
        if ((key === 'status' || key === 'close') && isClosedStatus(data?.status)) return;
        if (key === 'status' && data) {
            go('UpdateMaterialShortageDetails', { shortage: data });
        } else if (key === 'close') {
            setCloseRemarks('');
            setCloseModalOpen(true);
        }
    };

    /* ---- derived display values ---- */
    const d = data;
    // Menu items for this shortage: none until it has loaded, none once it's closed
    const menuActions = d ? MENU_ACTIONS.filter(a => !(a.hideWhenClosed && isClosedStatus(d.status))) : [];
    const unit       = d?.unit?.toUpperCase() ?? '';
    const reqQty     = d ? `${d.required_quantity} ${unit}` : '—';
    const availQty   = d ? `${d.available_quantity} ${unit}` : '—';
    const shortQty   = d?.shortage_label ?? (d ? `${d.shortage_quantity} ${unit}` : '—');
    const updates    = (d?.updates ?? []).map(mapUpdate);
    const attachments = collectAttachments(d);

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.card} translucent={false} />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity style={styles.headerBtn} onPress={() => navigation && navigation.goBack()}>
                    <Icon name="arrow-left" size={22} color={COLORS.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Shortage Details</Text>
                {menuActions.length > 0 ? (
                    <TouchableOpacity style={styles.headerBtn} onPress={() => setMenuOpen(true)}>
                        <Icon name="more-vertical" size={20} color={COLORS.text} />
                    </TouchableOpacity>
                ) : (
                    // Keeps the title centred when there's no menu (closed shortage)
                    <View style={styles.headerBtn} />
                )}
            </View>

            {/* Body */}
            {loading ? (
                <ScrollView><LoadingSkeleton /></ScrollView>
            ) : error ? (
                <View style={styles.errorBox}>
                    <Icon name="wifi-off" size={36} color={COLORS.muted} />
                    <Text style={styles.errorText}>{error}</Text>
                    <TouchableOpacity style={styles.retryBtn} onPress={fetchDetails}>
                        <Text style={styles.retryText}>Retry</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                    {/* Status + IDs */}
                    <View style={styles.topBlock}>
                        <StatusPill status={d.status} />
                        <View style={styles.idRow}>
                            <View style={styles.flex1}>
                                <Text style={styles.metaLabel}>Reference</Text>
                                <Text style={styles.metaValue}>{d.reference}</Text>
                            </View>
                            <View style={styles.metaRight}>
                                <Text style={styles.metaLabel}>Raised on</Text>
                                <Text style={styles.metaValueMuted}>{fmtDate(d.created_at)}</Text>
                            </View>
                        </View>
                    </View>

                    {/* Material card */}
                    <View style={styles.materialCard}>
                        <View style={[styles.materialThumb, styles.materialThumbEmpty]}>
                            <Icon name="box" size={22} color={COLORS.muted} />
                        </View>
                        <View style={styles.flex1}>
                            <Text style={styles.materialName}>{d.material_name}</Text>
                            <Text style={styles.materialMeta}>Category: {d.category_label}</Text>
                            <Text style={styles.materialMeta}>
                                Req: {reqQty}{'  |  '}Short:{' '}
                                <Text style={styles.shortByValue}>{shortQty}</Text>
                            </Text>
                        </View>
                    </View>

                    {/* Tower / Site */}
                    {!!d.tower && (
                        <Section title="Tower / Site">
                            <Text style={styles.siteText}>
                                {d.tower.name}{d.tower.code ? ` (${d.tower.code})` : ''}
                            </Text>
                        </Section>
                    )}

                    {/* Details */}
                    <Section title="Details">
                        <DetailRow label="Required Quantity"          value={reqQty} />
                        <DetailRow label="Available Quantity (On-site)" value={availQty} />
                        <DetailRow
                            label="Shortage Quantity"
                            value={shortQty}
                            valueStyle={styles.dangerValue}
                        />
                        <DetailRow label="Unit"             value={unit} />
                        <DetailRow label="Shortage Reason"  value={d.reason_label}       valueStyle={styles.strongValue} />
                        <DetailRow label="Raised by"        value={d.raiser?.name} />
                        {d.acknowledger && (
                            <DetailRow label="Acknowledged by" value={d.acknowledger.name} />
                        )}
                        <DetailRow label="Remarks" value={d.remarks || '—'} last />
                    </Section>

                    {/* Status & Updates timeline */}
                    {updates.length > 0 && (
                        <Section title={`Status & Updates (${updates.length})`}>
                            <View style={styles.timeline}>
                                {updates.map((u, i) => (
                                    <TimelineItem key={u.id} item={u} isLast={i === updates.length - 1} />
                                ))}
                            </View>
                        </Section>
                    )}

                    {/* Attachments */}
                    <Section
                        title={`Attachments (${attachments.length})`}
                        style={styles.sectionLast}>
                        {attachments.length === 0 ? (
                            <Text style={styles.emptyText}>No attachments</Text>
                        ) : (
                            <View style={styles.attachGrid}>
                                {attachments.map((f, i) => (
                                    <AttachmentCard
                                        key={f.id ?? f.file_path ?? i}
                                        file={f}
                                        onOpen={setViewerFile}
                                    />
                                ))}
                            </View>
                        )}
                    </Section>
                </ScrollView>
            )}

            {/* Full-screen attachment viewer (photos + PDFs) */}
            <AttachmentViewer file={viewerFile} onClose={() => setViewerFile(null)} />

            {/* Bottom Navigation */}
            <BottomTabBar active="Sites" onNavigate={screen => go(screen)} />

            {/* Overflow menu */}
            <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
                <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
                    <View style={styles.menu}>
                        {menuActions.map(a => (
                            <TouchableOpacity
                                key={a.key}
                                style={styles.menuItem}
                                activeOpacity={0.7}
                                onPress={() => handleMenu(a.key)}>
                                <Icon name={a.icon} size={16} color={COLORS.body} />
                                <Text style={styles.menuText}>{a.label}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </Pressable>
            </Modal>

            {/* Close Shortage Modal */}
            <Modal
                visible={closeModalOpen}
                transparent
                animationType="fade"
                onRequestClose={() => {
                    if (!closing) setCloseModalOpen(false);
                }}
            >
                <Pressable
                    style={styles.closeModalBackdrop}
                    onPress={() => {
                        if (!closing) setCloseModalOpen(false);
                    }}
                >
                    <Pressable style={styles.closeModalCard} onPress={() => {}}>
                        <View style={styles.closeModalHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.closeModalTitle}>Close Material Shortage</Text>
                                {!!d && (
                                    <Text style={styles.closeModalSubtitle} numberOfLines={1}>
                                        {d.reference} • {d.material_name}
                                    </Text>
                                )}
                            </View>
                            <TouchableOpacity
                                style={styles.closeModalCloseBtn}
                                activeOpacity={0.7}
                                onPress={() => {
                                    if (!closing) setCloseModalOpen(false);
                                }}
                                disabled={closing}
                            >
                                <Icon name="x" size={20} color={COLORS.muted} />
                            </TouchableOpacity>
                        </View>

                        <Text style={styles.closeModalLabel}>Closing Remarks / Notes</Text>
                        <TextInput
                            style={styles.closeModalInput}
                            placeholder="Enter remarks (e.g. Material received on-site, shortage fulfilled)..."
                            placeholderTextColor={COLORS.muted}
                            value={closeRemarks}
                            onChangeText={setCloseRemarks}
                            multiline
                            numberOfLines={3}
                            textAlignVertical="top"
                            editable={!closing}
                        />

                        <View style={styles.closeModalActions}>
                            <TouchableOpacity
                                style={styles.closeModalCancelBtn}
                                activeOpacity={0.7}
                                onPress={() => setCloseModalOpen(false)}
                                disabled={closing}
                            >
                                <Text style={styles.closeModalCancelText}>Cancel</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[styles.closeModalConfirmBtn, closing && { opacity: 0.7 }]}
                                activeOpacity={0.85}
                                onPress={handleCloseShortage}
                                disabled={closing}
                            >
                                {closing ? (
                                    <ActivityIndicator size="small" color="#FFFFFF" />
                                ) : (
                                    <>
                                        <Icon name="check-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                                        <Text style={styles.closeModalConfirmText}>Close Shortage</Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
};

export default MaterialShortageDetailsScreen;

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */
const styles = StyleSheet.create({
    safe:  { flex: 1, backgroundColor: COLORS.screen },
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
    headerBtn:   { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { flex: 1, fontSize: 16.5, fontWeight: '700', color: COLORS.text, textAlign: 'center' },

    content: { paddingBottom: 24 },

    /* Loading / Error */
    errorBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
    errorText: { fontSize: 14, color: COLORS.body, textAlign: 'center', marginTop: 12, marginBottom: 20 },
    retryBtn:  { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 8, backgroundColor: COLORS.primary },
    retryText: { fontSize: 14, fontWeight: '700', color: '#FFF' },

    /* Status + ids */
    topBlock:       { paddingHorizontal: 16, paddingTop: 14, backgroundColor: COLORS.card, paddingBottom: 12 },
    idRow:          { flexDirection: 'row', alignItems: 'flex-start', marginTop: 12 },
    metaRight:      { alignItems: 'flex-end', marginLeft: 16 },
    metaLabel:      { fontSize: 11.5, color: COLORS.muted },
    metaValue:      { fontSize: 14, fontWeight: '700', color: COLORS.text, marginTop: 4 },
    metaValueMuted: { fontSize: 12.5, color: COLORS.body, marginTop: 5 },

    /* Pill */
    pill:         { alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 5 },
    pillSmall:    { paddingHorizontal: 7, paddingVertical: 3 },
    pillText:     { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.3 },
    pillTextSmall:{ fontSize: 9.5 },

    /* Material card */
    materialCard: {
        flexDirection: 'row',
        marginHorizontal: 16,
        marginTop: 12,
        marginBottom: 2,
        padding: 12,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        backgroundColor: COLORS.card,
    },
    materialThumb:      { width: 52, height: 52, borderRadius: 8, marginRight: 12 },
    materialThumbEmpty: { backgroundColor: COLORS.thumb, alignItems: 'center', justifyContent: 'center' },
    materialName:       { fontSize: 15.5, fontWeight: '700', color: COLORS.text },
    materialMeta:       { fontSize: 12.5, color: COLORS.body, marginTop: 4 },
    shortByValue:       { color: COLORS.danger, fontWeight: '700' },

    /* Sections */
    section: {
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderTopWidth: 1,
        borderTopColor: COLORS.divider,
        marginTop: 8,
        backgroundColor: COLORS.card,
    },
    sectionLast:  { borderBottomWidth: 0 },
    sectionTitle: { fontSize: 13.5, fontWeight: '700', color: COLORS.text, marginBottom: 10 },
    siteText:     { fontSize: 14, color: COLORS.body },
    emptyText:    { fontSize: 13, color: COLORS.muted, textAlign: 'center', paddingVertical: 8 },

    /* Detail rows */
    detailRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingVertical: 7,
    },
    detailRowLast: { paddingBottom: 0 },
    detailLabel:   { flex: 1, fontSize: 13, color: COLORS.body, marginRight: 16 },
    detailValue:   { flex: 1.2, fontSize: 13, color: COLORS.text, fontWeight: '600', textAlign: 'right' },
    strongValue:   { fontWeight: '700' },
    dangerValue:   { color: COLORS.danger, fontWeight: '700' },

    /* Timeline */
    timeline:          { marginTop: 2 },
    timelineRow:       { flexDirection: 'row' },
    timelineGutter:    { width: 22, alignItems: 'center' },
    dot: {
        width: 12,
        height: 12,
        borderRadius: 6,
        borderWidth: 3.5,
        backgroundColor: COLORS.card,
        marginTop: 3,
    },
    connector:          { flex: 1, width: 1.5, backgroundColor: COLORS.border, marginVertical: 3 },
    timelineBody:       { flex: 1, paddingLeft: 10, paddingBottom: 16 },
    timelineBodyLast:   { paddingBottom: 0 },
    timelineHeader:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    timelineTime:       { flex: 1, fontSize: 12, color: COLORS.muted, marginRight: 10 },
    timelineTitle:      { fontSize: 13.5, fontWeight: '600', color: COLORS.text, marginTop: 4 },
    timelineNote:       { fontSize: 12.5, color: COLORS.muted, marginTop: 3 },

    /* Attachments */
    attachGrid:    { gap: 8 },
    attachCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 9,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 9,
        backgroundColor: COLORS.card,
    },
    attachThumb:      { width: 40, height: 36, borderRadius: 5, marginRight: 10, backgroundColor: COLORS.thumb },
    attachThumbEmpty: { alignItems: 'center', justifyContent: 'center' },
    attachName:       { fontSize: 12, color: COLORS.text },
    attachSize:       { fontSize: 11, color: COLORS.muted, marginTop: 2 },

    /* Overflow menu */
    menuBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(17,24,39,0.2)',
        paddingTop: STATUS_BAR_HEIGHT + 54,
        paddingRight: 12,
        alignItems: 'flex-end',
    },
    menu: {
        minWidth: 190,
        backgroundColor: COLORS.card,
        borderRadius: 10,
        paddingVertical: 6,
        ...Platform.select({
            ios:     { shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
            android: { elevation: 8 },
        }),
    },
    menuItem: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 },
    menuText: { marginLeft: 10, fontSize: 13.5, color: COLORS.text },

    /* Close Shortage Modal */
    closeModalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(17, 24, 39, 0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
    },
    closeModalCard: {
        width: '100%',
        maxWidth: 420,
        backgroundColor: COLORS.card,
        borderRadius: 14,
        padding: 20,
        ...Platform.select({
            ios:     { shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
            android: { elevation: 10 },
        }),
    },
    closeModalHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
        marginBottom: 14,
    },
    closeModalTitle: {
        fontSize: 16.5,
        fontWeight: '700',
        color: COLORS.text,
    },
    closeModalSubtitle: {
        fontSize: 12.5,
        color: COLORS.muted,
        marginTop: 3,
    },
    closeModalCloseBtn: {
        padding: 4,
        marginLeft: 8,
    },
    closeModalLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: COLORS.body,
        marginBottom: 8,
    },
    closeModalInput: {
        backgroundColor: '#F9FAFB',
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        padding: 12,
        fontSize: 13.5,
        color: COLORS.text,
        minHeight: 80,
        marginBottom: 16,
    },
    closeModalActions: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 10,
    },
    closeModalCancelBtn: {
        paddingVertical: 10,
        paddingHorizontal: 16,
        borderRadius: 8,
        backgroundColor: '#F3F4F6',
    },
    closeModalCancelText: {
        fontSize: 13.5,
        fontWeight: '600',
        color: COLORS.body,
    },
    closeModalConfirmBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        paddingHorizontal: 18,
        borderRadius: 8,
        backgroundColor: COLORS.closed,
    },
    closeModalConfirmText: {
        fontSize: 13.5,
        fontWeight: '700',
        color: '#FFFFFF',
    },
});