import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    StatusBar,
    RefreshControl,
    ActivityIndicator,
    TextInput,
    Modal,
    Pressable,
    ScrollView,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors, shadow } from '../theme';
import { getSelectedProject, setSelectedProject as persistSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import { getPrimaryRole, ROLES, normalizeRole } from '../auth/roles';

import { BASE_URL } from '../config';
const HEADER_BG = colors.navy ?? '#16296B';

// =====================================================
// STATUS STYLE MAP  (keyed by the API `status` field)
// =====================================================

const STATUS_MAP = {
    uploaded: { label: 'Uploaded', color: colors.blue, bg: colors.blueLight, icon: 'file-upload-outline' },
    scheduled: { label: 'Scheduled', color: colors.amber, bg: colors.amberBg, icon: 'calendar-clock' },
    submitted: { label: 'Submitted', color: colors.blue, bg: colors.blueLight, icon: 'checkbox-marked-circle-outline' },
    completed: { label: 'Completed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
    approved: { label: 'Approved', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
    passed: { label: 'Passed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
    closed: { label: 'Closed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
    in_progress: { label: 'In Progress', color: colors.blue, bg: colors.blueLight, icon: 'progress-clock' },
    pending: { label: 'Pending', color: colors.amber, bg: colors.amberBg, icon: 'clock-outline' },
    open: { label: 'Open', color: colors.amber, bg: colors.amberBg, icon: 'clock-outline' },
    non_compliant: { label: 'Non-Compliant', color: colors.red, bg: colors.redBg, icon: 'alert-circle-outline' },
    rejected: { label: 'Rejected', color: colors.red, bg: colors.redBg, icon: 'close-circle-outline' },
};

const DEFAULT_STATUS = STATUS_MAP.pending;

// =====================================================
// HELPERS
// =====================================================

/** Format ISO or YYYY-MM-DD date -> "25 Sep 2026" */
function formatDate(val) {
    if (!val) return '—';
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
        const [y, m, d] = val.trim().split('-').map(Number);
        const dateObj = new Date(y, m - 1, d);
        return dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Format real timestamp -> "02:42 PM" (returns '—' if input has no time component) */
function formatTime(val) {
    if (!val) return '—';
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
        return '—';
    }
    const d = new Date(val);
    if (isNaN(d.getTime())) return '—';
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${m} ${suffix}`;
}

/** Normalize raw API audit item to standard UI shape */
function normalizeAudit(raw) {
    const statusKey = String(raw?.status ?? 'pending').toLowerCase().trim();
    const serialNo =
        raw?.serial_no ??
        raw?.serial_number ??
        raw?.audit_no ??
        raw?.reference ??
        raw?.code ??
        raw?.audit_cycle ??
        (raw?.id ? `SA-${raw.id}` : 'SA-0000');

    // Date for calendar display
    const auditDate =
        raw?.scheduled_date ??
        raw?.uploaded_at ??
        raw?.created_at ??
        raw?.audited_at ??
        raw?.audit_date ??
        raw?.date ??
        null;

    // Real timestamp for time display
    const auditTime =
        (raw?.uploaded_at && typeof raw.uploaded_at === 'string' && raw.uploaded_at.includes('T')) ? raw.uploaded_at :
        (raw?.created_at && typeof raw.created_at === 'string' && raw.created_at.includes('T')) ? raw.created_at :
        (raw?.work_done_at && typeof raw.work_done_at === 'string' && raw.work_done_at.includes('T')) ? raw.work_done_at :
        (raw?.audited_at && typeof raw.audited_at === 'string' && raw.audited_at.includes('T')) ? raw.audited_at :
        (raw?.updated_at && typeof raw.updated_at === 'string' && raw.updated_at.includes('T')) ? raw.updated_at :
        null;

    const towerId = raw?.tower_id ?? raw?.tower?.id ?? null;
    const towerName =
        raw?.tower_name ??
        raw?.tower?.name ??
        raw?.tower?.code ??
        (towerId ? `Tower #${towerId}` : null);

    const projectId = raw?.project_id ?? raw?.project?.id ?? null;
    const projectName = raw?.project_name ?? raw?.project?.name ?? null;

    return {
        ...raw,
        id: String(raw?.id ?? Math.random()),
        serial_no: serialNo,
        audited_at: auditDate,
        time_stamp: auditTime,
        status: statusKey,
        tower_id: towerId,
        tower_name: towerName,
        project_id: projectId,
        project_name: projectName,
        raw,
    };
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: HEADER_BG,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: HEADER_BG,
    },

    headerTextWrap: {
        flex: 1,
        marginLeft: 14,
    },

    headerTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: colors.white,
    },

    headerSub: {
        fontSize: 12,
        color: 'rgba(255, 255, 255, 0.75)',
        marginTop: 1,
    },

    /* Top Controls (Project, Tower & Search) */
    controlsContainer: {
        backgroundColor: HEADER_BG,
        paddingHorizontal: 20,
        paddingBottom: 14,
        gap: 10,
    },

    /* Project Selector Box (PMO only) */
    projectBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 9,
    },

    projectIconWrap: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },

    projectTextWrap: {
        flex: 1,
    },

    projectLabel: {
        fontSize: 10.5,
        fontWeight: '600',
        color: colors.textMuted,
        textTransform: 'uppercase',
    },

    projectValue: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 1,
    },

    /* Tower Selector Box */
    towerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 9,
    },

    towerIconWrap: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },

    towerTextWrap: {
        flex: 1,
    },

    towerLabel: {
        fontSize: 10.5,
        fontWeight: '600',
        color: colors.textMuted,
        textTransform: 'uppercase',
    },

    towerValue: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 1,
    },

    /* Search Box */
    searchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },

    searchInput: {
        flex: 1,
        marginLeft: 8,
        fontSize: 13.5,
        color: colors.textPrimary,
        paddingVertical: 0,
    },

    /* List */
    list: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    listContent: {
        paddingHorizontal: 20,
        paddingTop: 16,
        paddingBottom: 24,
        flexGrow: 1,
    },

    listHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
    },

    countText: {
        fontSize: 12.5,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    badgesWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },

    projectFilterBadge: {
        backgroundColor: colors.blueLight,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        maxWidth: 140,
    },

    projectFilterBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.blue,
    },

    towerFilterBadge: {
        backgroundColor: colors.blueLight,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
    },

    towerFilterBadgeText: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.blue,
    },

    /* Card */
    card: {
        flexDirection: 'row',
        backgroundColor: colors.white,
        borderRadius: 14,
        marginTop: 10,
        overflow: 'hidden',
    },

    cardAccent: {
        width: 4,
    },

    cardBody: {
        flex: 1,
        paddingHorizontal: 14,
        paddingVertical: 12,
    },

    cardTopRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
    },

    serialWrap: {
        flex: 1,
        marginRight: 8,
    },

    serialLabel: {
        fontSize: 11,
        fontWeight: '600',
        color: colors.textMuted,
    },

    serialValue: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 1,
    },

    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 20,
        paddingHorizontal: 8,
        paddingVertical: 4,
    },

    statusText: {
        fontSize: 11,
        fontWeight: '700',
        marginLeft: 4,
    },

    cardTowerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },

    cardTowerText: {
        fontSize: 12,
        fontWeight: '600',
        color: colors.blue,
        marginLeft: 4,
    },

    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 10,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    metaItem: {
        flexDirection: 'row',
        alignItems: 'center',
        marginRight: 18,
    },

    metaText: {
        fontSize: 12,
        color: colors.textSecondary,
        marginLeft: 5,
        fontWeight: '600',
    },

    chevron: {
        marginLeft: 'auto',
    },

    /* Loading & Error */
    loadingBox: {
        flex: 1,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
    },

    loadingText: {
        fontSize: 14,
        color: colors.textSecondary,
        marginTop: 12,
        fontWeight: '500',
    },

    errorBox: {
        flex: 1,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 30,
    },

    errorTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 12,
    },

    errorText: {
        fontSize: 13,
        color: colors.textSecondary,
        textAlign: 'center',
        marginTop: 6,
        lineHeight: 18,
    },

    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.blue,
        borderRadius: 8,
        paddingHorizontal: 16,
        paddingVertical: 10,
        marginTop: 16,
    },

    retryBtnText: {
        fontSize: 14,
        fontWeight: '600',
        color: colors.white,
        marginLeft: 6,
    },

    /* Empty */
    emptyBox: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
        paddingHorizontal: 30,
    },

    emptyTitle: {
        fontSize: 15,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 12,
    },

    emptyText: {
        fontSize: 13,
        color: colors.textSecondary,
        textAlign: 'center',
        marginTop: 4,
        lineHeight: 19,
    },

    footerLoader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 16,
    },

    footerLoaderText: {
        fontSize: 12,
        color: colors.textSecondary,
        marginLeft: 8,
    },

    /* Footer button */
    footer: {
        backgroundColor: colors.white,
        paddingHorizontal: 20,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    createBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.orange ?? colors.blue,
        borderRadius: 12,
        paddingVertical: 14,
    },

    createBtnText: {
        fontSize: 15,
        fontWeight: '700',
        color: colors.white,
        marginLeft: 6,
    },

    /* Modal / Dialog */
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

    dialogTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    dialogSearchBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.bg,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 7,
        marginTop: 10,
        marginBottom: 6,
    },

    dialogSearchInput: {
        flex: 1,
        marginLeft: 6,
        fontSize: 13,
        color: colors.textPrimary,
        paddingVertical: 0,
    },

    dialogList: {
        maxHeight: 380,
    },

    dialogListContent: {
        paddingVertical: 8,
    },

    dialogEmpty: {
        paddingVertical: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },

    dialogEmptyText: {
        fontSize: 13,
        color: colors.textSecondary,
    },

    dialogRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 13,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    dialogRowSelected: {
        backgroundColor: 'transparent',
    },

    dialogRowText: {
        flex: 1,
    },

    dialogRowTitle: {
        fontSize: 14.5,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    dialogRowSubtitle: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 2,
    },
});

// =====================================================
// SUB-COMPONENTS
// =====================================================

/** Project selector dropdown (Specifically for PMO role) */
function ProjectDropdown({ project, onPress, loading }) {
    return (
        <TouchableOpacity style={styles.projectBox} activeOpacity={0.7} onPress={onPress}>
            <View style={styles.projectIconWrap}>
                <MaterialCommunityIcons name="office-building" size={18} color={colors.blue} />
            </View>

            <View style={styles.projectTextWrap}>
                <Text style={styles.projectLabel}>Project Filter</Text>
                <Text style={styles.projectValue} numberOfLines={1}>
                    {project ? (project.name || `Project #${project.id}`) : 'Select Project'}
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

/** Project selection modal bottom-sheet with search */
function ProjectPickerModal({ visible, projects, selected, onSelect, onClose }) {
    const [search, setSearch] = useState('');

    const filtered = useMemo(() => {
        if (!search.trim()) return projects;
        const q = search.toLowerCase().trim();
        return projects.filter(
            (p) =>
                (p.name && p.name.toLowerCase().includes(q)) ||
                (p.location && p.location.toLowerCase().includes(q))
        );
    }, [projects, search]);

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <Pressable style={styles.dialogOverlay} onPress={onClose}>
                <Pressable style={styles.dialog} onPress={() => { }}>
                    <View style={styles.dialogHeader}>
                        <Text style={styles.dialogTitle}>Select Project</Text>
                        <TouchableOpacity
                            onPress={onClose}
                            activeOpacity={0.7}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                            <Ionicons name="close" size={22} color={colors.textSecondary} />
                        </TouchableOpacity>
                    </View>

                    {projects.length > 5 && (
                        <View style={styles.dialogSearchBox}>
                            <Ionicons name="search-outline" size={16} color={colors.textMuted} />
                            <TextInput
                                style={styles.dialogSearchInput}
                                placeholder="Search project..."
                                placeholderTextColor={colors.textMuted}
                                value={search}
                                onChangeText={setSearch}
                                autoCapitalize="none"
                            />
                            {search.length > 0 && (
                                <TouchableOpacity onPress={() => setSearch('')}>
                                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                                </TouchableOpacity>
                            )}
                        </View>
                    )}

                    <ScrollView
                        style={styles.dialogList}
                        contentContainerStyle={styles.dialogListContent}
                        showsVerticalScrollIndicator={false}
                    >
                        {filtered.length === 0 ? (
                            <View style={styles.dialogEmpty}>
                                <Text style={styles.dialogEmptyText}>No projects found</Text>
                            </View>
                        ) : (
                            filtered.map((p) => {
                                const isSelected = String(p.id) === String(selected?.id);
                                return (
                                    <TouchableOpacity
                                        key={String(p.id)}
                                        style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                        activeOpacity={0.7}
                                        onPress={() => {
                                            setSearch('');
                                            onSelect(p);
                                        }}
                                    >
                                        <View style={styles.dialogRowText}>
                                            <Text
                                                style={[
                                                    styles.dialogRowTitle,
                                                    isSelected && { color: colors.blue, fontWeight: '700' },
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {p.name}
                                            </Text>
                                            {!!p.location && (
                                                <Text style={styles.dialogRowSubtitle}>{p.location}</Text>
                                            )}
                                        </View>
                                        {isSelected && <Ionicons name="checkmark-circle" size={20} color={colors.blue} />}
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

/** Tower selector dropdown */
function TowerDropdown({ tower, empty, onPress, loading }) {
    return (
        <TouchableOpacity style={styles.towerBox} activeOpacity={0.7} onPress={onPress}>
            <View style={styles.towerIconWrap}>
                <MaterialCommunityIcons name="office-building-outline" size={18} color={colors.blue} />
            </View>

            <View style={styles.towerTextWrap}>
                <Text style={styles.towerLabel}>Tower Filter</Text>
                <Text style={styles.towerValue} numberOfLines={1}>
                    {tower ? tower.name : empty ? 'No towers' : 'Select Tower'}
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
function TowerPickerModal({ visible, towers, selected, onSelect, onClose }) {
    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <Pressable style={styles.dialogOverlay} onPress={onClose}>
                <Pressable style={styles.dialog} onPress={() => { }}>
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
                    >
                        {towers.length === 0 ? (
                            <View style={styles.dialogEmpty}>
                                <Text style={styles.dialogEmptyText}>No towers available for this project</Text>
                            </View>
                        ) : (
                            towers.map((t) => {
                                const isSelected = String(t.id) === String(selected?.id);
                                return (
                                    <TouchableOpacity
                                        key={String(t.id)}
                                        style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                        activeOpacity={0.7}
                                        onPress={() => onSelect(t)}
                                    >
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
                                        {isSelected && <Ionicons name="checkmark-circle" size={20} color={colors.blue} />}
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

function AuditCard({ audit, onPress }) {
    const st = STATUS_MAP[audit.status] ?? DEFAULT_STATUS;

    return (
        <TouchableOpacity
            style={[styles.card, shadow]}
            activeOpacity={0.7}
            onPress={onPress}
        >
            <View style={[styles.cardAccent, { backgroundColor: st.color }]} />

            <View style={styles.cardBody}>
                <View style={styles.cardTopRow}>
                    <View style={styles.serialWrap}>
                        <Text style={styles.serialLabel}>Audit No.</Text>
                        <Text style={styles.serialValue} numberOfLines={1}>
                            {audit.serial_no}
                        </Text>
                    </View>

                    <View style={[styles.statusPill, { backgroundColor: st.bg }]}>
                        <MaterialCommunityIcons name={st.icon} size={13} color={st.color} />
                        <Text style={[styles.statusText, { color: st.color }]}>{st.label}</Text>
                    </View>
                </View>

                {!!audit.tower_name && (
                    <View style={styles.cardTowerRow}>
                        <MaterialCommunityIcons name="office-building-outline" size={14} color={colors.blue} />
                        <Text style={styles.cardTowerText}>{audit.tower_name}</Text>
                    </View>
                )}

                <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                        <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
                        <Text style={styles.metaText}>{formatDate(audit.audited_at)}</Text>
                    </View>

                    <View style={styles.metaItem}>
                        <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                        <Text style={styles.metaText}>
                            {formatTime(audit.time_stamp ?? audit.uploaded_at ?? audit.created_at ?? audit.audited_at)}
                        </Text>
                    </View>

                    <Ionicons
                        name="chevron-forward"
                        size={18}
                        color={colors.textMuted}
                        style={styles.chevron}
                    />
                </View>
            </View>
        </TouchableOpacity>
    );
}

// =====================================================
// SCREEN
// =====================================================

export default function AuditList({ navigation, route }) {
    const insets = useSafeAreaInsets();

    const [audits, setAudits] = useState([]);
    const [selectedProject, setSelectedProject] = useState(null);
    const [projects, setProjects] = useState([]);
    const [loadingProjects, setLoadingProjects] = useState(false);
    const [showProjectModal, setShowProjectModal] = useState(false);

    // Role state
    const [isPmo, setIsPmo] = useState(false);
    const [canCreate, setCanCreate] = useState(false);

    // Audits loading state
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState(null);

    // Tower filter state
    const [towers, setTowers] = useState([]);
    const [towersLoaded, setTowersLoaded] = useState(false);
    const [selectedTower, setSelectedTower] = useState(null);
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [showTowerModal, setShowTowerModal] = useState(false);

    // Search and pagination state
    const [searchQuery, setSearchQuery] = useState('');
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);

    // Active refs to eliminate dependency loops
    const selectedProjectRef = useRef(null);
    const selectedTowerRef = useRef(null);
    const searchQueryRef = useRef('');
    const isPmoRef = useRef(false);
    const searchDebounceRef = useRef(null);
    const hasMountedRef = useRef(false);

    // --------------------------------------------------
    // FETCH PROJECTS (For PMO role)
    // --------------------------------------------------
    const fetchProjects = useCallback(async () => {
        setLoadingProjects(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            const res = await fetch(`${BASE_URL}/api/projects?per_page=100`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
            });
            const json = await res.json().catch(() => ({}));
            const raw = json?.data?.items ?? json?.data?.data ?? json?.data ?? [];
            if (Array.isArray(raw)) {
                const mapped = raw.map((p) => ({
                    id: String(p.id),
                    name: p.name || `Project #${p.id}`,
                    location: p.location || '',
                    raw: p,
                }));
                setProjects(mapped);
                return mapped;
            }
            return [];
        } catch (e) {
            console.warn('[AuditList] fetchProjects error:', e);
            return [];
        } finally {
            setLoadingProjects(false);
        }
    }, []);

    // --------------------------------------------------
    // FETCH TOWERS FOR SPECIFIC PROJECT
    // --------------------------------------------------
    const fetchTowers = useCallback(async (projId) => {
        setLoadingTowers(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const url = projId ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100` : `${BASE_URL}/api/towers?per_page=100`;
            const res = await fetch(url, {
                headers: {
                    Accept: 'application/json',
                    ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
            });
            const json = await res.json().catch(() => ({}));
            const rawTowers = Array.isArray(json?.data?.items)
                ? json.data.items
                : Array.isArray(json?.data?.data)
                ? json.data.data
                : Array.isArray(json?.data)
                ? json.data
                : [];

            const filtered = filterTowersByProject(rawTowers, projId);

            const mapped = filtered.map((t) => ({
                id: String(t.id),
                name: t.name || t.code || `Tower #${t.id}`,
                code: t.code || '',
            }));

            const towerOptions = mapped;

            setTowers(towerOptions);

            // Default to the project's first tower
            const initialTower = towerOptions.length > 0 ? towerOptions[0] : null;
            setSelectedTower(initialTower);
            selectedTowerRef.current = initialTower;
            return { towers: towerOptions, selectedTower: initialTower };
        } catch (err) {
            console.warn('[AuditList] Failed to fetch towers:', err);
            setTowers([]);
            setSelectedTower(null);
            selectedTowerRef.current = null;
            return { towers: [], selectedTower: null };
        } finally {
            setLoadingTowers(false);
            setTowersLoaded(true);
        }
    }, []);

    // --------------------------------------------------
    // API CALL: GET /api/safety-audits (Stable callback)
    // --------------------------------------------------
    const fetchSafetyAudits = useCallback(
        async ({
            pageNum = 1,
            search = searchQueryRef.current,
            tower = selectedTowerRef.current,
            project = selectedProjectRef.current,
            isRefresh = false,
        } = {}) => {
            if (pageNum === 1) {
                if (isRefresh) setRefreshing(true);
                else setLoading(true);
            } else {
                setLoadingMore(true);
            }
            setError(null);

            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

                const params = new URLSearchParams({
                    per_page: '25',
                    page: String(pageNum),
                });

                if (search && search.trim()) {
                    params.append('search', search.trim());
                }

                if (project && project.id) {
                    params.append('project_id', String(project.id));
                }

                if (tower && tower.id) {
                    params.append('tower_id', String(tower.id));
                }

                const url = `${BASE_URL}/api/safety-audits?${params.toString()}`;
                const res = await fetch(url, {
                    method: 'GET',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                    },
                });

                const json = await res.json();
                console.log('[AuditList] Safety audits API response:', res.status, JSON.stringify(json));

                if (!res.ok) {
                    throw new Error(json?.message || `Failed to fetch safety audits (Status ${res.status})`);
                }

                // Parse all possible nested list structures
                let rawList = [];
                if (Array.isArray(json?.data?.items)) {
                    rawList = json.data.items;
                } else if (Array.isArray(json?.data?.data)) {
                    rawList = json.data.data;
                } else if (Array.isArray(json?.data?.safety_audits)) {
                    rawList = json.data.safety_audits;
                } else if (Array.isArray(json?.data?.audits)) {
                    rawList = json.data.audits;
                } else if (Array.isArray(json?.data)) {
                    rawList = json.data;
                } else if (Array.isArray(json?.items)) {
                    rawList = json.items;
                } else if (Array.isArray(json?.safety_audits)) {
                    rawList = json.safety_audits;
                } else if (Array.isArray(json?.audits)) {
                    rawList = json.audits;
                } else if (Array.isArray(json)) {
                    rawList = json;
                }

                const normalized = rawList.map(normalizeAudit);
                console.log(`[AuditList] Parsed ${normalized.length} safety audits successfully.`);

                // Determine if there are more pages
                const paginationMeta = json?.data?.meta || json?.meta || json?.pagination;
                if (paginationMeta && typeof paginationMeta.last_page === 'number') {
                    setHasMore(pageNum < paginationMeta.last_page);
                } else {
                    setHasMore(rawList.length >= 25);
                }

                setAudits((prev) => (pageNum === 1 ? normalized : [...prev, ...normalized]));
                setPage(pageNum);
            } catch (err) {
                console.warn('[SafetyAudits] Fetch error:', err);
                setError(err.message || 'Unable to load safety audits. Please check your connection.');
            } finally {
                setLoading(false);
                setRefreshing(false);
                setLoadingMore(false);
            }
        },
        []
    );

    // Initial load: resolve role, projects (for PMO), towers, and audits
    useEffect(() => {
        let isMounted = true;

        async function init() {
            let isUserPmo = false;

            // 1. Resolve role
            try {
                const rawUser = await SecureStore.getItemAsync('auth_user');
                const user = rawUser ? JSON.parse(rawUser) : null;
                const routeUser = route?.params?.user;
                const effectiveUser = user || routeUser;
                const role = getPrimaryRole(effectiveUser) || normalizeRole(effectiveUser?.roles?.[0]) || normalizeRole(effectiveUser?.role);
                const rawFirstRole = String(effectiveUser?.roles?.[0] ?? '').toLowerCase().trim();

                isUserPmo = role === ROLES.PMO || ['pmo', 'pmo_head', 'pmo-head', 'pmo head'].includes(rawFirstRole);
                const restricted = ['pmo', 'pmo_head', 'pmo-head', 'pc', 'project_coordinator'];
                const cannotCreate = restricted.includes(rawFirstRole) || role === ROLES.PMO || role === ROLES.PC;

                if (isMounted) {
                    setIsPmo(isUserPmo);
                    isPmoRef.current = isUserPmo;
                    setCanCreate(!cannotCreate);
                }
            } catch (e) {
                if (isMounted) setCanCreate(true);
            }

            // 2. Resolve initial project
            const selProj = await getSelectedProject(route?.params);
            let activeProject = selProj;
            if (isMounted && selProj) {
                setSelectedProject(selProj);
                selectedProjectRef.current = selProj;
            }

            // 3. For PMO role: fetch project options and ensure an active project is set
            if (isUserPmo) {
                const projectList = await fetchProjects();
                if (isMounted && (!activeProject || !activeProject.id)) {
                    if (projectList.length > 0) {
                        activeProject = projectList[0];
                        setSelectedProject(activeProject);
                        selectedProjectRef.current = activeProject;
                    }
                }
            }

            // 4. Fetch towers for the active project
            const { selectedTower: initTower } = await fetchTowers(activeProject?.id);

            // 5. Fetch audits
            if (isMounted) {
                fetchSafetyAudits({
                    pageNum: 1,
                    search: '',
                    tower: initTower,
                    project: activeProject,
                    isRefresh: false,
                });
            }
        }

        init();

        return () => {
            isMounted = false;
        };
    }, []); // Run exactly once on mount

    // Automatically reload when screen comes into focus (skip initial mount to avoid duplicate fetch)
    useFocusEffect(
        useCallback(() => {
            if (!hasMountedRef.current) {
                hasMountedRef.current = true;
                return;
            }
            fetchSafetyAudits({
                pageNum: 1,
                search: searchQueryRef.current,
                tower: selectedTowerRef.current,
                project: selectedProjectRef.current,
                isRefresh: true,
            });
        }, [fetchSafetyAudits])
    );

    // Pull to refresh handler
    const onRefresh = async () => {
        if (isPmoRef.current) {
            fetchProjects();
        }
        await fetchSafetyAudits({
            pageNum: 1,
            search: searchQueryRef.current,
            tower: selectedTowerRef.current,
            project: selectedProjectRef.current,
            isRefresh: true,
        });
    };

    // Load next page
    const handleLoadMore = () => {
        if (!loading && !loadingMore && !refreshing && hasMore) {
            fetchSafetyAudits({
                pageNum: page + 1,
                search: searchQueryRef.current,
                tower: selectedTowerRef.current,
                project: selectedProjectRef.current,
            });
        }
    };

    // Handle project change (Specifically for PMO)
    const handleSelectProject = async (newProj) => {
        setSelectedProject(newProj);
        selectedProjectRef.current = newProj;
        setShowProjectModal(false);
        persistSelectedProject(newProj).catch(() => {});

        // Fetch towers for newly selected project
        const { selectedTower: newTower } = await fetchTowers(newProj?.id);

        // Re-fetch safety audits
        fetchSafetyAudits({
            pageNum: 1,
            search: searchQueryRef.current,
            tower: newTower,
            project: newProj,
        });
    };

    // Handle tower change
    const handleSelectTower = (tower) => {
        setSelectedTower(tower);
        selectedTowerRef.current = tower;
        setShowTowerModal(false);
        fetchSafetyAudits({
            pageNum: 1,
            search: searchQueryRef.current,
            tower,
            project: selectedProjectRef.current,
        });
    };

    // Search input change with debounce
    const handleSearchChange = (text) => {
        setSearchQuery(text);
        searchQueryRef.current = text;
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        searchDebounceRef.current = setTimeout(() => {
            fetchSafetyAudits({
                pageNum: 1,
                search: text,
                tower: selectedTowerRef.current,
                project: selectedProjectRef.current,
            });
        }, 400);
    };

    const handleClearSearch = () => {
        setSearchQuery('');
        searchQueryRef.current = '';
        if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
        }
        fetchSafetyAudits({
            pageNum: 1,
            search: '',
            tower: selectedTowerRef.current,
            project: selectedProjectRef.current,
        });
    };

    // Filter audits if backend returns all
    const displayedAudits = useMemo(() => {
        let list = audits;

        // If PMO has a selected project, check if audits need client-side project filtering
        if (isPmo && selectedProject?.id) {
            const pId = String(selectedProject.id).trim();
            const anyHasProjId = list.some((item) => {
                const itemPId = item.project_id ?? item.project?.id ?? item.raw?.project_id ?? item.raw?.project?.id;
                return itemPId != null && itemPId !== '';
            });
            if (anyHasProjId) {
                list = list.filter((item) => {
                    const itemPId = item.project_id ?? item.project?.id ?? item.raw?.project_id ?? item.raw?.project?.id;
                    return itemPId != null && itemPId !== '' ? String(itemPId).trim() === pId : true;
                });
            }
        }

        // No tower (the project has none): show nothing rather than every audit
        if (!selectedTower) {
            return [];
        }
        return list.filter((item) => {
            const itemTowerId = item.tower_id ?? item.tower?.id ?? item.raw?.tower_id ?? item.raw?.tower?.id;
            return !itemTowerId || String(itemTowerId) === String(selectedTower.id);
        });
    }, [audits, selectedTower, isPmo, selectedProject]);

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    onPress={() => navigation.goBack()}
                    activeOpacity={0.7}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="arrow-back" size={24} color={colors.white} />
                </TouchableOpacity>

                <View style={styles.headerTextWrap}>
                    <Text style={styles.headerTitle}>Safety Audits</Text>
                    {!!selectedProject?.name && (
                        <Text style={styles.headerSub} numberOfLines={1}>
                            {selectedProject.name}
                        </Text>
                    )}
                </View>
            </View>

            {/* Top Controls: Project Selector (PMO only), Tower Selector & Search */}
            <View style={styles.controlsContainer}>
                {/* Project Filter Dropdown — specifically for PMO role only */}
                {isPmo && (
                    <ProjectDropdown
                        project={selectedProject}
                        loading={loadingProjects}
                        onPress={() => setShowProjectModal(true)}
                    />
                )}

                {/* Tower Filter Dropdown — shown after project selection */}
                <TowerDropdown
                    tower={selectedTower}
                    empty={towersLoaded && !loadingTowers && towers.length === 0}
                    loading={loadingTowers}
                    onPress={() => {
                        if (towersLoaded && !loadingTowers && towers.length === 0) return;
                        setShowTowerModal(true);
                    }}
                />

                {/* Search Bar */}
                <View style={styles.searchBox}>
                    <Ionicons name="search-outline" size={17} color={colors.textMuted} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search audit no, status..."
                        placeholderTextColor={colors.textMuted}
                        value={searchQuery}
                        onChangeText={handleSearchChange}
                        returnKeyType="search"
                        autoCapitalize="none"
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={handleClearSearch} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {/* Main Content */}
            {loading ? (
                <View style={styles.loadingBox}>
                    <ActivityIndicator size="large" color={colors.navy ?? '#16296B'} />
                    <Text style={styles.loadingText}>Loading safety audits...</Text>
                </View>
            ) : error && displayedAudits.length === 0 ? (
                <View style={styles.errorBox}>
                    <MaterialCommunityIcons name="alert-circle-outline" size={44} color={colors.red} />
                    <Text style={styles.errorTitle}>Failed to load audits</Text>
                    <Text style={styles.errorText}>{error}</Text>
                    <TouchableOpacity
                        style={styles.retryBtn}
                        activeOpacity={0.8}
                        onPress={() => fetchSafetyAudits({ pageNum: 1, search: searchQuery, tower: selectedTower, project: selectedProject })}
                    >
                        <Ionicons name="reload" size={16} color={colors.white} />
                        <Text style={styles.retryBtnText}>Try Again</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <FlatList
                    style={styles.list}
                    data={displayedAudits}
                    keyExtractor={(item) => String(item.id)}
                    contentContainerStyle={styles.listContent}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />
                    }
                    onEndReached={handleLoadMore}
                    onEndReachedThreshold={0.3}
                    ListHeaderComponent={
                        displayedAudits.length > 0 ? (
                            <View style={styles.listHeaderRow}>
                                <Text style={styles.countText}>
                                    {displayedAudits.length} {displayedAudits.length === 1 ? 'audit' : 'audits'} found
                                </Text>
                                <View style={styles.badgesWrap}>
                                    {isPmo && selectedProject?.name && (
                                        <View style={styles.projectFilterBadge}>
                                            <Text style={styles.projectFilterBadgeText} numberOfLines={1}>
                                                {selectedProject.name}
                                            </Text>
                                        </View>
                                    )}
                                    {selectedTower && (
                                        <View style={styles.towerFilterBadge}>
                                            <Text style={styles.towerFilterBadgeText}>{selectedTower.name}</Text>
                                        </View>
                                    )}
                                </View>
                            </View>
                        ) : null
                    }
                    ListEmptyComponent={
                        <View style={styles.emptyBox}>
                            <MaterialCommunityIcons name="shield-search" size={44} color={colors.textMuted} />
                            <Text style={styles.emptyTitle}>
                                {searchQuery ? 'No matching audits' : 'No safety audits found'}
                            </Text>
                            <Text style={styles.emptyText}>
                                {searchQuery
                                    ? 'Try searching with a different keyword.'
                                    : towersLoaded && towers.length === 0
                                    ? 'No towers in this project, so there are no safety audits.'
                                    : selectedTower?.name
                                    ? `No safety audits recorded for ${selectedTower?.name}.`
                                    : selectedProject?.name
                                    ? `No safety audits recorded for ${selectedProject?.name}.`
                                    : canCreate
                                    ? 'Create the first audit for this project using the button below.'
                                    : 'No safety audits recorded.'}
                            </Text>
                        </View>
                    }
                    renderItem={({ item }) => (
                        <AuditCard
                            audit={item}
                            onPress={() => navigation.navigate('AuditDetail', { audit: item })}
                        />
                    )}
                    ListFooterComponent={
                        loadingMore ? (
                            <View style={styles.footerLoader}>
                                <ActivityIndicator size="small" color={colors.navy ?? '#16296B'} />
                                <Text style={styles.footerLoaderText}>Loading more...</Text>
                            </View>
                        ) : null
                    }
                />
            )}

            {/* Bottom button — hidden for PMO / PC roles */}
            {canCreate && (
                <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                    <TouchableOpacity
                        style={styles.createBtn}
                        activeOpacity={0.8}
                        onPress={() => navigation.navigate('CreateSafetyAudit', { project: selectedProject, selectedTower })}
                    >
                        <Ionicons name="add" size={20} color={colors.white} />
                        <Text style={styles.createBtnText}>Create Safety Audit</Text>
                    </TouchableOpacity>
                </View>
            )}

            {/* Project Selection Modal (Specifically for PMO role) */}
            {isPmo && (
                <ProjectPickerModal
                    visible={showProjectModal}
                    projects={projects}
                    selected={selectedProject}
                    onSelect={handleSelectProject}
                    onClose={() => setShowProjectModal(false)}
                />
            )}

            {/* Tower Selection Modal */}
            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                onSelect={handleSelectTower}
                onClose={() => setShowTowerModal(false)}
            />
        </SafeAreaView>
    );
}