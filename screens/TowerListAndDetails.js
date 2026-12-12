import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Linking,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, shadow } from '../theme';
import { apiFetch } from '../utils/api';
import { getSelectedProject } from '../utils/projectHelper';
import * as SecureStore from 'expo-secure-store';
import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';
import { openRemoteFile } from '../utils/fileUtils';

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const statusTheme = (status) => {
    const key = String(status ?? '').toLowerCase().replace(/[-_]/g, ' ');

    if (key.includes('complete') || key.includes('finish')) {
        return { color: colors.green, bg: colors.greenBg };
    }

    if (key.includes('plan') || key.includes('pend') || key.includes('design') || key.includes('hold')) {
        return { color: colors.orange, bg: colors.amberBg };
    }

    if (key.includes('install') || key.includes('progress') || key.includes('active') || key.includes('handover')) {
        return { color: colors.blue, bg: colors.blueLight };
    }

    return { color: colors.blue, bg: colors.blueLight };
};

const formatStatusLabel = (status) => {
    if (!status) return 'In Progress';
    return String(status)
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
};

const initialsOf = (name) =>
    String(name ?? '')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('');

// The API's photo field name isn't documented, so accept the common ones.
// Relative paths (e.g. "storage/avatars/1.jpg") are resolved against BASE_URL.
const userImageOf = (user) => {
    const raw =
        user?.avatar_url ??
        user?.profile_photo_url ??
        user?.photo_url ??
        user?.image_url ??
        user?.avatar ??
        user?.profile_photo_path ??
        user?.photo ??
        user?.image ??
        null;
    if (!raw || typeof raw !== 'string') return null;
    if (/^(https?:|file:|data:)/i.test(raw)) return raw;
    return `${BASE_URL}/${raw.replace(/^\/+/, '')}`;
};

const DOC_TYPE_LABELS = {
    eps: 'EPS',
    layout: 'Layout',
    load_calc: 'Load Calculation',
    fab_drawing: 'Fabrication Drawing',
};

const docTypeLabel = (type) => DOC_TYPE_LABELS[type] ?? formatStatusLabel(type ?? 'Document');

const formatUploadedAt = (value) => {
    if (!value) return null;
    const d = new Date(value);
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export default function TowerListAndDetails({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => fetchTowers(true));

    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    const site = route?.params?.site ?? route?.params?.project ?? null;

    const [towers, setTowers] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);

    // Logged-in user's id, so their own contact card isn't shown to them
    const [myUserId, setMyUserId] = useState(null);
    useEffect(() => {
        SecureStore.getItemAsync('auth_user').then((raw) => {
            try {
                const user = raw ? JSON.parse(raw) : null;
                if (user?.id != null) setMyUserId(String(user.id));
            } catch (_) {}
        });
    }, []);
    const isMe = (person) => !!person && myUserId != null && String(person.id) === myUserId;

    /* ------------------------------------------------
       FETCH TOWERS (GET /api/towers)
    ------------------------------------------------ */

    const fetchTowers = useCallback(
        async (isRefresh = false) => {
            if (isRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }
            setErrorMessage(null);

            try {
                let effectiveProjectId = site?.id ?? site?.rawId ?? null;
                if (!effectiveProjectId) {
                    const saved = await getSelectedProject();
                    if (saved?.id) effectiveProjectId = saved.id;
                }

                // GET /api/towers?project_id=...&per_page=100
                // apiFetch adds the token, sends the user to Login on 401 and
                // throws on any other error or `success: false`.
                const json = await apiFetch('/api/towers', {
                    params: { project_id: effectiveProjectId, per_page: 100 },
                });
                console.log('[TowerListAndDetails] project', effectiveProjectId, 'towers response:', json?.data);

                const rawItems = Array.isArray(json?.data?.items)
                    ? json.data.items
                    : Array.isArray(json?.data)
                        ? json.data
                        : Array.isArray(json?.data?.data)
                            ? json.data.data
                            : Array.isArray(json?.items)
                                ? json.items
                                : [];

                if (rawItems.length > 0) {
                    // Keep only this project's towers. Towers without project
                    // info are kept (the API already filtered by project_id).
                    let targetList = rawItems;
                    if (effectiveProjectId) {
                        targetList = rawItems.filter((item) => {
                            const pId = item.project_id ?? item.project?.id;
                            return pId == null || String(pId) === String(effectiveProjectId);
                        });
                    }

                    const mapped = targetList.map((item) => {
                        const pc = item.project_coordinator || item.coordinator;
                        const si = item.site_incharge || item.incharge;

                        // Calculate progress percent
                        let percent = item.progress_percent ?? item.percent ?? 0;
                        const statusKey = String(item.status || item.installation_phase || '').toLowerCase();
                        if (!percent) {
                            if (statusKey.includes('complete')) percent = 100;
                            else if (statusKey.includes('handover')) percent = 90;
                            else if (statusKey.includes('install')) percent = 50;
                            else if (statusKey.includes('design')) percent = 25;
                            else if (statusKey.includes('plan')) percent = 15;
                            else if (statusKey.includes('hold')) percent = 30;
                        }

                        const typeStr = item.system_type || item.type || '—';
                        const statusStr = formatStatusLabel(item.status || item.installation_phase || 'In Progress');

                        const cityName = typeof item.city === 'object' ? item.city?.name : item.city;
                        const locationStr = [item.address, cityName, item.state].filter(Boolean).join(', ');

                        return {
                            id: String(item.id),
                            name: item.name ?? `Tower ${item.code ?? item.id}`,
                            code: item.code ?? '',
                            type: typeStr,
                            systemType: item.system_type ?? null,
                            requiresHydraulicPm: item.requires_hydraulic_pm ?? false,
                            floors: item.floors ?? item.total_floors ?? null,
                            units: item.units ?? item.total_units ?? null,
                            area: item.total_area_sqm ? Number(item.total_area_sqm).toLocaleString('en-IN') : null,
                            dprsCount: item.dprs_count ?? 0,
                            tasksCount: item.tasks_count ?? 0,
                            startDate: item.start_date ?? null,
                            expectedEndDate: item.expected_end_date ?? null,
                            location: locationStr || null,
                            projectName: item.project?.name ?? null,
                            companyName: item.company?.name ?? null,
                            status: statusStr,
                            rawStatus: item.status,
                            installationPhase: item.installation_phase ?? null,
                            percent: Math.min(100, Math.max(0, Math.round(percent))),

                            coordinator: pc && pc.name
                                ? {
                                    id: pc.id,
                                    name: pc.name,
                                    designation: 'Project Coordinator',
                                    phone: pc.phone ?? pc.mobile ?? null,
                                    email: pc.email ?? null,
                                    image: userImageOf(pc), // null shows initials
                                }
                                : null,

                            incharge: si && si.name
                                ? {
                                    id: si.id,
                                    name: si.name,
                                    designation: 'Site Incharge',
                                    phone: si.phone ?? si.mobile ?? null,
                                    email: si.email ?? null,
                                    employeeId: si.employee_id ?? null,
                                    shift: si.shift ?? null,
                                    image: userImageOf(si), // null shows initials
                                }
                                : null,

                            raw: item,
                        };
                    });

                    setTowers(mapped);
                    if (mapped.length > 0) {
                        setSelectedId((prev) => (mapped.some((t) => t.id === prev) ? prev : mapped[0].id));
                    }
                } else {
                    setTowers([]);
                }
            } catch (error) {
                if (error?.status === 401) return; // apiFetch already sent the user to Login
                console.warn('[TowerListAndDetails] Failed to fetch towers:', error?.status, error?.message);
                setErrorMessage(error?.message || 'Unable to load towers.');
                setTowers([]);
            } finally {
                setLoading(false);
                setRefreshing(false);
            }
        },
        [site?.id, site?.rawId]
    );

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    const selectedTower = useMemo(
        () => towers.find((tower) => tower.id === selectedId) ?? towers[0] ?? null,
        [towers, selectedId]
    );

    /* ------------------------------------------------
       DESIGN FILES (GET /api/towers/{tower}/design-files)
    ------------------------------------------------ */

    // { towerId, loading, error, designs }
    const [designFiles, setDesignFiles] = useState({ towerId: null, loading: false, error: null, designs: [] });
    const [openingFileId, setOpeningFileId] = useState(null);

    const selectedTowerId = selectedTower?.id ?? null;

    // Re-runs when the selected tower changes and after every tower refresh
    // (the `towers` array is replaced on each fetch).
    useEffect(() => {
        if (!selectedTowerId) return undefined;
        let active = true;

        setDesignFiles((prev) => ({
            towerId: selectedTowerId,
            loading: true,
            error: null,
            // keep showing this tower's files while refreshing
            designs: prev.towerId === selectedTowerId ? prev.designs : [],
        }));

        (async () => {
            try {
                const json = await apiFetch(`/api/towers/${selectedTowerId}/design-files`);
                const designs = json?.designs ?? json?.data?.designs ?? [];
                if (active) {
                    setDesignFiles({
                        towerId: selectedTowerId,
                        loading: false,
                        error: null,
                        designs: Array.isArray(designs) ? designs : [],
                    });
                }
            } catch (error) {
                if (error?.status === 401) return; // apiFetch already sent the user to Login
                console.warn('[TowerListAndDetails] Failed to fetch design files:', error?.status, error?.message);
                if (active) {
                    setDesignFiles({
                        towerId: selectedTowerId,
                        loading: false,
                        error: error?.message || 'Unable to load design files.',
                        designs: [],
                    });
                }
            }
        })();

        return () => {
            active = false;
        };
    }, [selectedTowerId, towers]);

    const handleOpenDesignFile = async (design, file) => {
        if (openingFileId) return;
        setOpeningFileId(file.id);
        try {
            await openRemoteFile({
                // prefixed so the cache file never clashes with other modules' file ids
                id: `design-${file.id}`,
                file_url: file.file_url,
                name: `${design.name || 'Design'}_${docTypeLabel(file.doc_type)}_v${file.version ?? 1}`,
            });
        } finally {
            setOpeningFileId(null);
        }
    };

    const siteTitle = useMemo(() => {
        if (site?.name) return site.name;
        if (selectedTower?.projectName) return selectedTower.projectName;
        return 'Project Towers';
    }, [site?.name, selectedTower?.projectName]);

    const siteSubtitle = useMemo(() => {
        if (site?.location) return site.location;
        if (selectedTower?.location) return selectedTower.location;
        if (selectedTower?.companyName) return selectedTower.companyName;
        return '';
    }, [site?.location, selectedTower?.location, selectedTower?.companyName]);

    /* ------------------------------------------------
       CALL
    ------------------------------------------------ */

    const handleCall = async (phone, name) => {
        if (!phone) {
            Alert.alert('No Number', `No phone number is on file for ${name}.`);
            return;
        }

        const url = `tel:${String(phone).replace(/\s/g, '')}`;

        try {
            const supported = await Linking.canOpenURL(url);

            if (!supported) {
                Alert.alert('Cannot Call', 'This device cannot place phone calls.');
                return;
            }

            await Linking.openURL(url);
        } catch (_) {
            Alert.alert('Cannot Call', 'The dialer could not be opened.');
        }
    };

    /* ------------------------------------------------
       UI
    ------------------------------------------------ */

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    onPress={() => navigation.goBack()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
                </TouchableOpacity>

                <View style={styles.headerTextWrap}>
                    <Text style={styles.headerTitle} numberOfLines={1}>
                        {siteTitle}
                    </Text>

                    <Text style={styles.headerSubtitle} numberOfLines={1}>
                        {towers.length} tower{towers.length === 1 ? '' : 's'}
                        {siteSubtitle ? ` · ${siteSubtitle}` : ''}
                    </Text>
                </View>

                <TouchableOpacity
                    onPress={() => fetchTowers(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="refresh-outline" size={22} color={colors.textPrimary} />
                </TouchableOpacity>
            </View>

            {loading ? (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={colors.navy} />
                    <Text style={styles.loadingText}>Fetching towers…</Text>
                </View>
            ) : (
                <ScrollView
                    contentContainerStyle={[styles.scrollContent, { paddingBottom: 28 + insets.bottom }]}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={() => fetchTowers(true)}
                            tintColor={colors.navy}
                            colors={[colors.navy]}
                        />
                    }
                >
                    {/* With no towers the empty state below shows the error instead */}
                    {!!errorMessage && towers.length > 0 && (
                        <View style={styles.errorNotice}>
                            <Ionicons name="information-circle-outline" size={16} color={colors.amber} />
                            <Text style={styles.errorNoticeText}>{errorMessage}</Text>
                        </View>
                    )}

                    {towers.length === 0 ? (
                        <View style={styles.emptyContainer}>
                            <Ionicons name="business-outline" size={48} color={colors.textMuted} />
                            <Text style={styles.emptyTitle}>
                                {errorMessage ? 'Could not load towers' : 'No Towers Found'}
                            </Text>
                            <Text style={styles.emptySub}>
                                {errorMessage || 'No towers are registered for this project yet.'}
                            </Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => fetchTowers(true)}>
                                <Text style={styles.retryBtnText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <>
                            {/* ---------- Tower list ---------- */}
                            <Text style={styles.sectionLabel}>Towers</Text>

                            {towers.map((tower) => {
                                const isSelected = tower.id === selectedId;
                                const theme = statusTheme(tower.status);

                                // Format meta description
                                const metaParts = [];
                                if (tower.code) metaParts.push(tower.code);
                                if (tower.type && tower.type !== '—') metaParts.push(tower.type);
                                if (tower.floors) metaParts.push(`${tower.floors} floors`);
                                if (tower.units) metaParts.push(`${tower.units} units`);
                                if (tower.area) metaParts.push(`${tower.area} sqm`);
                                if (tower.dprsCount > 0) metaParts.push(`${tower.dprsCount} DPRs`);
                                if (tower.tasksCount > 0) metaParts.push(`${tower.tasksCount} Tasks`);
                                const metaString = metaParts.length > 0 ? metaParts.join(' · ') : (tower.type || 'Tower Details');

                                return (
                                    <TouchableOpacity
                                        key={tower.id}
                                        activeOpacity={0.7}
                                        style={[
                                            styles.towerCard,
                                            shadow,
                                            isSelected && styles.towerCardSelected,
                                        ]}
                                        onPress={() => setSelectedId(tower.id)}
                                    >
                                        <View
                                            style={[
                                                styles.towerIcon,
                                                { backgroundColor: theme.bg },
                                            ]}
                                        >
                                            <Ionicons
                                                name="business"
                                                size={20}
                                                color={theme.color}
                                            />
                                        </View>

                                        <View style={styles.towerBody}>
                                            <View style={styles.towerTopRow}>
                                                <Text style={styles.towerName} numberOfLines={1}>
                                                    {tower.name}
                                                </Text>

                                                <View
                                                    style={[
                                                        styles.statusPill,
                                                        { backgroundColor: theme.bg },
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.statusPillText,
                                                            { color: theme.color },
                                                        ]}
                                                    >
                                                        {tower.status}
                                                    </Text>
                                                </View>
                                            </View>

                                            <Text style={styles.towerMeta} numberOfLines={1}>
                                                {metaString}
                                            </Text>

                                            <View style={styles.progressRow}>
                                                <View style={styles.progressBarBg}>
                                                    <View
                                                        style={[
                                                            styles.progressBarFill,
                                                            {
                                                                width: `${tower.percent}%`,
                                                                backgroundColor: theme.color,
                                                            },
                                                        ]}
                                                    />
                                                </View>

                                                <Text
                                                    style={[
                                                        styles.progressPercent,
                                                        { color: theme.color },
                                                    ]}
                                                >
                                                    {tower.percent}%
                                                </Text>
                                            </View>
                                        </View>

                                        <Ionicons
                                            name={
                                                isSelected
                                                    ? 'radio-button-on'
                                                    : 'radio-button-off'
                                            }
                                            size={20}
                                            color={isSelected ? colors.blue : colors.textMuted}
                                        />
                                    </TouchableOpacity>
                                );
                            })}

                            {/* ---------- Specifications for selected tower ---------- */}
                            {!!selectedTower && (
                                <>
                                    <Text style={styles.sectionLabel}>
                                        Tower Overview – {selectedTower.name}
                                    </Text>

                                    <View style={[styles.specsCard, shadow]}>
                                        <View style={styles.specsGrid}>
                                            <View style={styles.specItem}>
                                                <Text style={styles.specLabel}>System Type</Text>
                                                <Text style={styles.specValue} numberOfLines={1}>
                                                    {selectedTower.type || '—'}
                                                </Text>
                                            </View>

                                            <View style={styles.specItem}>
                                                <Text style={styles.specLabel}>Hydraulic PM</Text>
                                                <View style={styles.pmBadge}>
                                                    <Ionicons
                                                        name={selectedTower.requiresHydraulicPm ? 'shield-checkmark' : 'remove-circle-outline'}
                                                        size={13}
                                                        color={selectedTower.requiresHydraulicPm ? colors.blue : colors.textSecondary}
                                                    />
                                                    <Text style={[styles.specValue, { marginLeft: 4 }]}>
                                                        {selectedTower.requiresHydraulicPm ? 'Required' : 'No'}
                                                    </Text>
                                                </View>
                                            </View>

                                            {!!selectedTower.area && (
                                                <View style={styles.specItem}>
                                                    <Text style={styles.specLabel}>Total Area</Text>
                                                    <Text style={styles.specValue}>{selectedTower.area} sqm</Text>
                                                </View>
                                            )}

                                            <View style={styles.specItem}>
                                                <Text style={styles.specLabel}>DPR Entries</Text>
                                                <Text style={styles.specValue}>{selectedTower.dprsCount}</Text>
                                            </View>

                                            <View style={styles.specItem}>
                                                <Text style={styles.specLabel}>Site Tasks</Text>
                                                <Text style={styles.specValue}>{selectedTower.tasksCount}</Text>
                                            </View>

                                            {!!selectedTower.startDate && (
                                                <View style={styles.specItem}>
                                                    <Text style={styles.specLabel}>Start Date</Text>
                                                    <Text style={styles.specValue}>{selectedTower.startDate}</Text>
                                                </View>
                                            )}
                                        </View>

                                        {!!selectedTower.location && (
                                            <View style={styles.locationRow}>
                                                <Ionicons name="location-outline" size={14} color={colors.textSecondary} />
                                                <Text style={styles.locationText} numberOfLines={2}>
                                                    {selectedTower.location}
                                                </Text>
                                            </View>
                                        )}
                                    </View>

                                    {/* ---------- Design files for the selected tower ---------- */}
                                    <Text style={styles.sectionLabel}>
                                        Design Files – {selectedTower.name}
                                    </Text>

                                    <DesignFilesSection
                                        state={designFiles.towerId === selectedTower.id ? designFiles : { loading: true, error: null, designs: [] }}
                                        openingFileId={openingFileId}
                                        onOpen={handleOpenDesignFile}
                                    />

                                    {/* ---------- Contacts for the selected tower ---------- */}
                                    <Text style={styles.sectionLabel}>
                                        Contacts – {selectedTower.name}
                                    </Text>

                                    {!isMe(selectedTower.coordinator) && (
                                    <ContactCard
                                        person={selectedTower.coordinator}
                                        emptyLabel="No project coordinator assigned."
                                        accent={colors.blue}
                                        accentBg={colors.blueLight}
                                        onCall={handleCall}
                                    />
                                    )}

                                    {!isMe(selectedTower.incharge) && (
                                    <ContactCard
                                        person={selectedTower.incharge}
                                        emptyLabel="No site incharge assigned."
                                        accent={colors.green}
                                        accentBg={colors.greenBg}
                                        onCall={handleCall}
                                        extraRows={[
                                            selectedTower.incharge?.employeeId && {
                                                icon: 'id-card-outline',
                                                text: selectedTower.incharge.employeeId,
                                            },
                                            selectedTower.incharge?.shift && {
                                                icon: 'time-outline',
                                                text: selectedTower.incharge.shift,
                                            },
                                        ].filter(Boolean)}
                                    />
                                    )}
                                </>
                            )}
                        </>
                    )}
                </ScrollView>
            )}
        </SafeAreaView>
    );
}

/* -------------------------------------------------------------------------- */
/*  Design Files                                                              */
/* -------------------------------------------------------------------------- */

function DesignFilesSection({ state, openingFileId, onOpen }) {
    const { loading, error, designs } = state;

    if (loading && designs.length === 0) {
        return (
            <View style={[styles.specsCard, shadow, styles.designStateRow]}>
                <ActivityIndicator size="small" color={colors.navy} />
                <Text style={styles.emptyText}>Loading design files…</Text>
            </View>
        );
    }

    if (error) {
        return (
            <View style={[styles.specsCard, shadow, styles.designStateRow]}>
                <Ionicons name="alert-circle-outline" size={20} color={colors.red} />
                <Text style={styles.emptyText}>{error}</Text>
            </View>
        );
    }

    const withFiles = designs.filter((d) => Array.isArray(d.files) && d.files.length > 0);

    if (withFiles.length === 0) {
        return (
            <View style={[styles.specsCard, shadow, styles.designStateRow]}>
                <Ionicons name="document-outline" size={20} color={colors.textMuted} />
                <Text style={styles.emptyText}>No design files uploaded for this tower yet.</Text>
            </View>
        );
    }

    return withFiles.map((design) => (
        <View key={design.id} style={[styles.specsCard, shadow]}>
            <View style={styles.designHeader}>
                <Text style={styles.designName} numberOfLines={1}>
                    {design.name || `Design ${design.id}`}
                </Text>
                {!!design.stage && (
                    <View style={[styles.statusPill, { backgroundColor: colors.purpleBg }]}>
                        <Text style={[styles.statusPillText, { color: colors.purple }]}>
                            {formatStatusLabel(design.stage)}
                        </Text>
                    </View>
                )}
            </View>

            {design.files.map((file, index) => {
                const meta = [
                    `v${file.version ?? 1}`,
                    formatUploadedAt(file.uploaded_at),
                    file.uploaded_by,
                ].filter(Boolean).join(' · ');
                const opening = openingFileId === file.id;

                return (
                    <TouchableOpacity
                        key={file.id}
                        activeOpacity={0.7}
                        style={[styles.fileRow, index > 0 && styles.fileRowDivider]}
                        onPress={() => onOpen(design, file)}
                        disabled={!file.file_url || !!openingFileId}
                    >
                        <View style={styles.fileIcon}>
                            <MaterialCommunityIcons name="file-document-outline" size={20} color={colors.blue} />
                        </View>
                        <View style={styles.fileTextWrap}>
                            <Text style={styles.fileName} numberOfLines={1}>
                                {docTypeLabel(file.doc_type)}
                            </Text>
                            <Text style={styles.fileMeta} numberOfLines={1}>
                                {meta}
                            </Text>
                        </View>
                        {opening ? (
                            <ActivityIndicator size="small" color={colors.blue} />
                        ) : (
                            <Ionicons name="open-outline" size={18} color={colors.blue} />
                        )}
                    </TouchableOpacity>
                );
            })}
        </View>
    ));
}

/* -------------------------------------------------------------------------- */
/*  Contact Card                                                              */
/* -------------------------------------------------------------------------- */

function ContactCard({
    person,
    emptyLabel,
    accent,
    accentBg,
    onCall,
    extraRows = [],
}) {
    // Falls back to initials when the photo URL fails to load
    const [imageFailed, setImageFailed] = useState(false);
    useEffect(() => setImageFailed(false), [person?.image]);

    if (!person) {
        return (
            <View style={[styles.contactCard, shadow]}>
                <View style={styles.emptyContactRow}>
                    <Ionicons name="person-circle-outline" size={24} color={colors.textMuted} />
                    <Text style={styles.emptyText}>{emptyLabel}</Text>
                </View>
            </View>
        );
    }

    return (
        <View style={[styles.contactCard, shadow]}>
            <View style={styles.contactTopRow}>
                {person.image && !imageFailed ? (
                    <Image
                        source={{ uri: person.image }}
                        style={styles.avatar}
                        onError={(e) => {
                            console.warn('[TowerListAndDetails] avatar failed:', person.image, e?.nativeEvent?.error);
                            setImageFailed(true);
                        }}
                    />
                ) : (
                    <View style={[styles.avatar, styles.avatarFallback, { backgroundColor: accentBg }]}>
                        <Text style={[styles.avatarInitials, { color: accent }]}>
                            {initialsOf(person.name)}
                        </Text>
                    </View>
                )}

                <View style={styles.contactTextWrap}>
                    <View style={[styles.rolePill, { backgroundColor: accentBg }]}>
                        <Text style={[styles.rolePillText, { color: accent }]}>
                            {person.designation}
                        </Text>
                    </View>

                    <Text style={styles.contactName} numberOfLines={1}>
                        {person.name}
                    </Text>

                    {!!person.phone && (
                        <View style={styles.detailRow}>
                            <Ionicons
                                name="call-outline"
                                size={13}
                                color={colors.textMuted}
                            />
                            <Text style={styles.detailText} numberOfLines={1}>
                                {person.phone}
                            </Text>
                        </View>
                    )}

                    {!!person.email && (
                        <View style={styles.detailRow}>
                            <Ionicons
                                name="mail-outline"
                                size={13}
                                color={colors.textMuted}
                            />
                            <Text style={styles.detailText} numberOfLines={1}>
                                {person.email}
                            </Text>
                        </View>
                    )}

                    {extraRows.map((row) => (
                        <View key={row.text} style={styles.detailRow}>
                            <Ionicons
                                name={row.icon}
                                size={13}
                                color={colors.textMuted}
                            />
                            <Text style={styles.detailText} numberOfLines={1}>
                                {row.text}
                            </Text>
                        </View>
                    ))}
                </View>
            </View>

            <TouchableOpacity
                style={[styles.callButton, { backgroundColor: accent }]}
                activeOpacity={0.85}
                onPress={() => onCall(person.phone, person.name)}
            >
                <Ionicons name="call" size={16} color={colors.white} />

                <Text style={styles.callButtonText}>
                    Call {person.name.split(' ')[0]}
                </Text>
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: colors.white,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    headerTextWrap: {
        flex: 1,
        marginHorizontal: 14,
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    headerSubtitle: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 1,
    },

    scrollContent: {
        paddingBottom: 28,
    },

    /* Loading */
    loadingContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },

    loadingText: {
        marginTop: 10,
        fontSize: 13,
        color: colors.textSecondary,
    },

    /* Notice */
    errorNotice: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.amberBg,
        marginHorizontal: 20,
        marginTop: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        gap: 8,
    },

    errorNoticeText: {
        fontSize: 12,
        color: colors.textPrimary,
        flex: 1,
    },

    /* Empty state */
    emptyContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 60,
        paddingHorizontal: 24,
    },

    emptyTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 12,
    },

    emptySub: {
        fontSize: 13,
        color: colors.textSecondary,
        textAlign: 'center',
        marginTop: 4,
    },

    retryBtn: {
        marginTop: 16,
        paddingHorizontal: 20,
        paddingVertical: 8,
        backgroundColor: colors.navy,
        borderRadius: 8,
    },

    retryBtnText: {
        color: colors.white,
        fontSize: 13,
        fontWeight: '700',
    },

    /* Section */
    sectionLabel: {
        fontSize: 13,
        fontWeight: '800',
        color: colors.textSecondary,
        textTransform: 'uppercase',
        letterSpacing: 0.4,
        marginTop: 20,
        marginBottom: 4,
        marginHorizontal: 20,
    },

    /* Tower card */
    towerCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 10,
        padding: 13,
        borderWidth: 1.5,
        borderColor: 'transparent',
    },

    towerCardSelected: {
        borderColor: colors.blue,
    },

    towerIcon: {
        width: 42,
        height: 42,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },

    towerBody: {
        flex: 1,
        marginHorizontal: 12,
    },

    towerTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
    },

    towerName: {
        flex: 1,
        fontSize: 14.5,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    statusPill: {
        borderRadius: 20,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },

    statusPillText: {
        fontSize: 10.5,
        fontWeight: '700',
    },

    towerMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 3,
    },

    progressRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 8,
    },

    progressBarBg: {
        flex: 1,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.border,
        overflow: 'hidden',
    },

    progressBarFill: {
        height: 6,
        borderRadius: 3,
    },

    progressPercent: {
        fontSize: 12,
        fontWeight: '800',
    },

    /* Specs card */
    specsCard: {
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 10,
        padding: 14,
        borderWidth: 1,
        borderColor: colors.border,
    },

    specsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        rowGap: 12,
    },

    specItem: {
        width: '50%',
        paddingRight: 8,
    },

    specLabel: {
        fontSize: 11,
        color: colors.textSecondary,
        fontWeight: '600',
    },

    specValue: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 2,
    },

    pmBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 2,
    },

    locationRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 12,
        paddingTop: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    locationText: {
        flex: 1,
        fontSize: 12,
        color: colors.textSecondary,
    },

    /* Design files */
    designStateRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },

    designHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 8,
        marginBottom: 4,
    },

    designName: {
        flex: 1,
        fontSize: 14,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    fileRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
    },

    fileRowDivider: {
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    fileIcon: {
        width: 36,
        height: 36,
        borderRadius: 9,
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
    },

    fileTextWrap: {
        flex: 1,
        marginHorizontal: 12,
    },

    fileName: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    fileMeta: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginTop: 2,
    },

    /* Contact card */
    contactCard: {
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 10,
        padding: 14,
    },

    contactTopRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
    },

    avatar: {
        width: 58,
        height: 58,
        borderRadius: 29,
        backgroundColor: colors.border,
    },

    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    avatarInitials: {
        fontSize: 19,
        fontWeight: '800',
    },

    contactTextWrap: {
        flex: 1,
        marginLeft: 13,
    },

    rolePill: {
        alignSelf: 'flex-start',
        borderRadius: 20,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },

    rolePillText: {
        fontSize: 10.5,
        fontWeight: '700',
    },

    contactName: {
        fontSize: 15.5,
        fontWeight: '800',
        color: colors.textPrimary,
        marginTop: 5,
    },

    detailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 4,
    },

    detailText: {
        flex: 1,
        fontSize: 12.5,
        color: colors.textSecondary,
    },

    callButton: {
        height: 44,
        borderRadius: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 13,
    },

    callButtonText: {
        fontSize: 14,
        fontWeight: '800',
        color: colors.white,
    },

    emptyContactRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 6,
    },

    emptyText: {
        fontSize: 13,
        color: colors.textMuted,
        flex: 1,
    },
});