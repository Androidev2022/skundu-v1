/**
 * SaftyScreenDetails.js
 * -------------------------------------------------------------
 * One unit's safety screen progress.
 * Opened from SaftyScreenStatusList with route.params.record, then
 * kept fresh from GET /api/units/:unit. Site users can mark the next
 * milestone complete via POST /api/units/:unit/update-milestone.
 * -------------------------------------------------------------
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    TouchableOpacity,
    Image,
    StyleSheet,
    StatusBar,
    RefreshControl,
    ActivityIndicator,
    Alert,
    Modal,
    Platform,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import { BASE_URL } from '../config';
import { useIsReviewer } from '../utils/roles';

const HEADER_BG = colors.navy ?? '#16296B';
const RED = colors.red ?? '#DC2626';

/* =====================================================
   STEPS + HELPERS
   Kept in this file so the page doesn't depend on
   SaftyScreenStatus.js. Keep STEPS in the same order as
   SaftyScreenProgressStep.
   ===================================================== */

const STEPS = [
    { id: 's1', name: 'Installed', milestoneKey: 'installed' },
    { id: 's2', name: 'Horizontal Gap', milestoneKey: 'hgap' },
    { id: 's3', name: 'Vertical Gap', milestoneKey: 'vgap' },
    { id: 's4', name: '1st Jump', milestoneKey: 'jump1' },
    { id: 's5', name: '2nd Jump', milestoneKey: 'jump2', allowCross: true },
    { id: 's6', name: '3rd Jump', milestoneKey: 'jump3', allowCross: true },
    { id: 's7', name: 'Handover', milestoneKey: 'handover' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const isValidDate = (d) => d instanceof Date && !Number.isNaN(d.getTime());

const formatDate = (d) =>
    isValidDate(d) ? `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : '—';

const formatLongDate = (d) =>
    isValidDate(d) ? `${formatDate(d)}, ${DAYS[d.getDay()]}` : '—';

const formatTime = (d) => {
    if (!isValidDate(d)) return '';
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const suffix = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
};

/** Date -> "2026-07-10" (local date) */
const toYMD = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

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

/**
 * Merge a GET /api/units/:unit response into the screen's record
 * shape (same shape SaftyScreenStatusList builds).
 */
const mergeUnit = (prev, u) => {
    const steps = {};
    for (const step of STEPS) {
        const m = u.milestones?.[step.milestoneKey];
        if (m?.completed || m?.skipped) {
            steps[step.id] = {
                on: formatApiDate(m.date) ?? '—',
                result: m.skipped ? 'cross' : 'check',
                // Who recorded this milestone (GET /api/units milestones[].updated_by)
                by: personLabel(m.updated_by),
            };
        }
    }

    const towerName = u.tower?.name || prev?.unit?.tower || (u.tower_id ? `Tower #${u.tower_id}` : '—');
    const updatedAt = u.updated_at || u.created_at || prev?.updatedAt;

    return {
        ...prev,
        id: String(u.id),
        unit: {
            ...(prev?.unit ?? {}),
            id: String(u.id),
            name: u.unit_code || prev?.unit?.name || `Unit #${u.id}`,
            tower: towerName,
        },
        floor: u.floor_number ?? prev?.floor ?? null,
        project: towerName.includes(',') ? towerName.split(',')[0].trim() : prev?.project ?? null,
        reportDate: updatedAt,
        // Name + designation, e.g. "Ravi Kumar (Site Incharge)"
        updatedBy: personLabel(u.updated_by) ?? pickUpdatedBy(u) ?? prev?.updatedBy ?? null,
        updatedAt,
        remarks: u.remarks ?? null,
        steps,
        raw: u,
    };
};

const authHeaders = async (json = false) => {
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
    return {
        Accept: 'application/json',
        ...(json ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `${tokenType} ${token}`,
    };
};

const summarise = (record) => {
    let completed = 0;
    for (const step of STEPS) {
        if (!record?.steps?.[step.id]) break;
        completed += 1;
    }

    const total = STEPS.length;
    const crossed = STEPS.filter((s) => record?.steps?.[s.id]?.result === 'cross');
    // Steps actually done (✓)
    const checked = STEPS.filter((s) => record?.steps?.[s.id]?.result === 'check').length;
    // Handover done (✓) = unit Completed, even if earlier steps (e.g. 2nd / 3rd Jump)
    // were skipped or never recorded. Otherwise every step must be ✓.
    const handedOver = record?.steps?.[STEPS[STEPS.length - 1].id]?.result === 'check';
    const allDone = handedOver || checked === total;
    // A completed unit has nothing pending and no next step
    const pending = allDone ? 0 : total - completed;
    const nextStep = allDone ? null : STEPS[completed] ?? null;

    let status;
    if (allDone) {
        status = { label: 'Completed', color: colors.green, bg: colors.greenBg };
    } else {
        status = { label: 'Pending', color: colors.amber, bg: colors.amberBg };
    }

    return { completed, total, pending, crossed, nextStep, checked, allDone, status };
};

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

/** Read-only result box: green ✓, red ✗, or empty. */
function ResultBox({ result }) {
    if (result === 'check') {
        return (
            <View style={[styles.resultBox, styles.resultCheck]}>
                <Ionicons name="checkmark" size={16} color={colors.white} />
            </View>
        );
    }

    if (result === 'cross') {
        return (
            <View style={[styles.resultBox, styles.resultCross]}>
                <Ionicons name="close" size={16} color={colors.white} />
            </View>
        );
    }

    return <View style={[styles.resultBox, styles.resultEmpty]} />;
}

function StepItem({ step, index, entry, isNext, isLast }) {
    const done = !!entry;
    const crossed = entry?.result === 'cross';

    const meta = () => {
        const by = entry?.by ? ` by ${entry.by}` : '';
        if (crossed) return `Marked ✗ on ${entry.on}${by}`;
        if (done) return `Completed on ${entry.on}${by}`;
        if (isNext) return 'Next step';
        return 'Not started';
    };

    return (
        <View style={styles.stepRow}>
            {/* Timeline */}
            <View style={styles.gutter}>
                <View
                    style={[
                        styles.marker,
                        done ? (crossed ? styles.markerCross : styles.markerDone) : styles.markerIdle,
                        isNext && styles.markerNext,
                    ]}
                >
                    <Text style={[styles.markerText, (done || isNext) && styles.markerTextActive]}>
                        {index + 1}
                    </Text>
                </View>

                {!isLast && <View style={[styles.connector, done && styles.connectorDone]} />}
            </View>

            {/* Body */}
            <View style={[styles.stepBody, isLast && styles.stepBodyLast]}>
                <View style={styles.stepText}>
                    <Text style={[styles.stepName, !done && !isNext && styles.stepNameMuted]}>
                        {step.name}
                    </Text>
                    <Text
                        style={[
                            styles.stepMeta,
                            crossed && styles.stepMetaCross,
                            isNext && styles.stepMetaNext,
                        ]}
                    >
                        {meta()}
                    </Text>
                </View>

                <ResultBox result={entry?.result} />
            </View>
        </View>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function SaftyScreenDetails({ navigation, route }) {
    const [record, setRecord] = useState(route?.params?.record ?? null);
    const unitId = record?.unit?.id ?? record?.id ?? route?.params?.unitId;
    const { isReviewer, roleChecked } = useIsReviewer();
    const insets = useSafeAreaInsets();

    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [loadError, setLoadError] = useState(null);

    // Date the next milestone is marked complete on (defaults to today)
    const [completeDate, setCompleteDate] = useState(() => new Date());
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [tempDate, setTempDate] = useState(() => new Date());
    const [saving, setSaving] = useState(false);

    /* GET /api/units/:unit */
    const fetchUnit = useCallback(async (isRefresh = false) => {
        if (!unitId) return;
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setLoadError(null);

        try {
            const res = await fetch(`${BASE_URL}/api/units/${unitId}`, { headers: await authHeaders() });
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.success === false || !json?.data) {
                throw new Error(json?.message || 'Could not load this unit.');
            }
            setRecord((prev) => mergeUnit(prev, json.data));
        } catch (e) {
            setLoadError(e?.message || 'Could not load this unit. Pull down to try again.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [unitId]);

    useEffect(() => {
        fetchUnit();
    }, [fetchUnit]);

    // Reload when coming back from the full update flow.
    useEffect(() => {
        const unsubscribe = navigation?.addListener?.('focus', () => fetchUnit(true));
        return unsubscribe;
    }, [navigation, fetchUnit]);

    if (!record) {
        return (
            <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
                <View style={[styles.body, styles.missing]}>
                    <Ionicons name="alert-circle-outline" size={34} color={colors.textMuted} />
                    <Text style={styles.missingText}>This unit could not be opened.</Text>
                    <TouchableOpacity style={styles.missingButton} onPress={() => navigation?.goBack?.()}>
                        <Text style={styles.missingButtonText}>Back to list</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    const unit = record.unit ?? {};
    const s = summarise(record);
    const updated = new Date(record.updatedAt);
    const reportDate = new Date(record.reportDate);
    // Only ✓ steps count toward the percentage, so it reaches 100% only when Completed
    const percent = s.allDone ? 100 : Math.round((s.checked / s.total) * 100);

    // Full update flow (also handles marking 2nd/3rd Jump ✗)
    const updateProgress = () =>
        navigation?.navigate?.('SaftyScreenProgressStep', {
            unit: { ...unit, milestones: record.raw?.milestones },
            tower: { name: unit.tower },
            // Date for newly ticked steps: the completion date picked on this screen (today by default)
            reportDate: completeDate.toISOString(),
            done: record.steps,
        });

    /* POST /api/units/:unit/update-milestone for the next step */
    const markNextComplete = async () => {
        const step = s.nextStep;
        if (!step || saving) return;

        setSaving(true);
        try {
            const res = await fetch(`${BASE_URL}/api/units/${unitId}/update-milestone`, {
                method: 'POST',
                headers: await authHeaders(true),
                body: JSON.stringify({
                    milestone: step.milestoneKey,
                    completed: true,
                    date: toYMD(completeDate),
                }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.success === false) {
                throw new Error(json?.message || `Could not update ${step.name}.`);
            }

            // Use the returned unit if the API sends one, otherwise re-fetch it
            if (json?.data?.milestones) setRecord((prev) => mergeUnit(prev, json.data));
            else await fetchUnit(true);

            setCompleteDate(new Date());
            Alert.alert('Progress updated', json?.message || `${step.name} marked complete.`);
        } catch (e) {
            Alert.alert('Update failed', e?.message || `Could not update ${step.name}.`);
        } finally {
            setSaving(false);
        }
    };

    const confirmMarkComplete = () => {
        const step = s.nextStep;
        if (!step) return;
        Alert.alert(
            'Mark complete?',
            `Mark "${step.name}" complete on ${formatDate(completeDate)}?`,
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Mark complete', onPress: markNextComplete },
            ]
        );
    };

    const onDateChange = (event, selected) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);
            if (event?.type === 'set' && selected) setCompleteDate(selected);
        } else if (selected) {
            setTempDate(selected);
        }
    };

    const openDatePicker = () => {
        setTempDate(completeDate);
        setShowDatePicker(true);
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

                <Text style={styles.headerTitle}>Safety Screen Details</Text>

                <View style={styles.headerBtn} />
            </View>

            <View style={styles.body}>
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.content}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={() => fetchUnit(true)}
                            colors={[colors.blue]}
                            tintColor={colors.blue}
                        />
                    }
                >
                    {loading && (
                        <View style={styles.syncRow}>
                            <ActivityIndicator size="small" color={colors.blue} />
                            <Text style={styles.syncText}>Loading latest progress…</Text>
                        </View>
                    )}

                    {!!loadError && !loading && (
                        <TouchableOpacity style={styles.errorBanner} activeOpacity={0.8} onPress={() => fetchUnit()}>
                            <Ionicons name="cloud-offline-outline" size={16} color={RED} />
                            <Text style={styles.errorBannerText}>{loadError} Tap to retry.</Text>
                        </TouchableOpacity>
                    )}

                    {/* Unit */}
                    <View style={styles.unitCard}>
                        {unit.image ? (
                            <Image source={{ uri: unit.image }} style={styles.unitThumb} />
                        ) : (
                            <View style={styles.unitThumb} />
                        )}

                        <View style={styles.unitText}>
                            <Text style={styles.unitName} numberOfLines={1}>
                                {unit.name}
                            </Text>
                            <Text style={styles.unitTower}>{unit.tower}</Text>
                        </View>

                        <View style={[styles.statusPill, { backgroundColor: s.status.bg }]}>
                            <Text style={[styles.statusText, { color: s.status.color }]}>
                                {s.status.label}
                            </Text>
                        </View>
                    </View>

                    {/* Progress summary */}
                    <View style={styles.card}>
                        <View style={styles.summaryTop}>
                            <View>
                                <Text style={[styles.summaryBig, { color: s.status.color }]}>
                                    {s.status.label}
                                </Text>
                                <Text style={styles.summarySub}>
                                    {s.nextStep
                                        ? `Next: ${s.nextStep.name}`
                                        : s.allDone
                                            ? 'All steps completed'
                                            : `${s.checked} of ${s.total} steps done`}
                                </Text>
                            </View>

                            <Text style={styles.summaryPercent}>{percent}%</Text>
                        </View>

                        <View style={styles.barTrack}>
                            <View style={[styles.barFill, { width: `${percent}%` }]} />
                        </View>

                        {s.crossed.length > 0 && (
                            <View style={styles.crossNotice}>
                                <Ionicons name="close-circle" size={16} color={RED} />
                                <Text style={styles.crossNoticeText}>
                                    Marked ✗ on {s.crossed.map((c) => c.name).join(' and ')}
                                </Text>
                            </View>
                        )}
                    </View>

                    {/* Report info */}
                    <View style={styles.card}>
                        <InfoRow
                            icon="business-outline"
                            label="Project"
                            value={record.project ?? '—'}
                        />
                        <InfoRow
                            icon="calendar-outline"
                            label="Report date"
                            value={formatLongDate(reportDate)}
                        />
                        <InfoRow
                            icon="person-outline"
                            label="Updated by"
                            value={record.updatedBy ?? '—'}
                        />
                        <InfoRow
                            icon="time-outline"
                            label="Last updated"
                            value={`${formatDate(updated)}, ${formatTime(updated)}`}
                            last
                        />
                    </View>

                    {/* Steps */}
                    <Text style={styles.sectionTitle}>Progress steps</Text>

                    <View style={[styles.card, styles.stepsCard]}>
                        {STEPS.map((step, index) => (
                            <StepItem
                                key={step.id}
                                step={step}
                                index={index}
                                entry={record.steps?.[step.id]}
                                isNext={s.nextStep?.id === step.id}
                                isLast={index === STEPS.length - 1}
                            />
                        ))}
                    </View>
                </ScrollView>

                {/* Footer — PC/PMO can view progress but not update it */}
                {!roleChecked || (isReviewer && s.pending > 0) ? null : s.pending > 0 ? (
                    <View style={[styles.footer, { paddingBottom: 14 + insets.bottom }]}>
                        <View style={styles.dateRow}>
                            <Text style={styles.dateLabel}>Completion date</Text>
                            <TouchableOpacity
                                style={styles.dateField}
                                activeOpacity={0.75}
                                onPress={openDatePicker}
                                disabled={saving}
                            >
                                <Ionicons name="calendar-outline" size={16} color={colors.blue} />
                                <Text style={styles.dateFieldText}>{formatDate(completeDate)}</Text>
                                <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
                            </TouchableOpacity>
                        </View>

                        <TouchableOpacity
                            style={[styles.primaryButton, (saving || loading) && styles.primaryButtonDisabled]}
                            activeOpacity={0.85}
                            onPress={confirmMarkComplete}
                            disabled={saving || loading}
                        >
                            {saving ? (
                                <ActivityIndicator size="small" color={colors.white} />
                            ) : (
                                <>
                                    <MaterialCommunityIcons name="progress-check" size={19} color={colors.white} />
                                    <Text style={styles.primaryButtonText} numberOfLines={1}>
                                        Mark {s.nextStep?.name} Complete
                                    </Text>
                                </>
                            )}
                        </TouchableOpacity>

                        {s.nextStep?.allowCross && (
                            <TouchableOpacity
                                style={styles.secondaryLink}
                                activeOpacity={0.7}
                                onPress={updateProgress}
                                disabled={saving}
                            >
                                <Text style={styles.secondaryLinkText}>Mark ✗ or update several steps</Text>
                            </TouchableOpacity>
                        )}
                    </View>
                ) : (
                    <View style={[styles.footer, { paddingBottom: 14 + insets.bottom }]}>
                        {s.allDone ? (
                            <View style={styles.doneBanner}>
                                <Ionicons name="checkmark-circle" size={18} color={colors.green} />
                                <Text style={styles.doneBannerText}>All steps completed for this unit</Text>
                            </View>
                        ) : (
                            <View style={[styles.doneBanner, { backgroundColor: colors.amberBg }]}>
                                <Ionicons name="alert-circle" size={18} color={colors.amber} />
                                <Text style={[styles.doneBannerText, { color: colors.amber }]}>
                                    Not completed: {s.crossed.map((c) => c.name).join(', ')} marked ✗
                                </Text>
                            </View>
                        )}
                    </View>
                )}
            </View>

            {/* Completion date picker: native dialog on Android, sheet on iOS */}
            {showDatePicker && Platform.OS === 'android' && (
                <DateTimePicker
                    value={completeDate}
                    mode="date"
                    display="calendar"
                    maximumDate={new Date()}
                    onChange={onDateChange}
                />
            )}

            {Platform.OS === 'ios' && (
                <Modal
                    visible={showDatePicker}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setShowDatePicker(false)}
                >
                    <View style={styles.sheetOverlay}>
                        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
                            <View style={styles.sheetHeader}>
                                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                                    <Text style={styles.sheetCancel}>Cancel</Text>
                                </TouchableOpacity>
                                <Text style={styles.sheetTitle}>Completion date</Text>
                                <TouchableOpacity
                                    onPress={() => {
                                        setCompleteDate(tempDate);
                                        setShowDatePicker(false);
                                    }}
                                >
                                    <Text style={styles.sheetDone}>Done</Text>
                                </TouchableOpacity>
                            </View>
                            <DateTimePicker
                                value={tempDate}
                                mode="date"
                                display="inline"
                                maximumDate={new Date()}
                                onChange={onDateChange}
                            />
                        </View>
                    </View>
                </Modal>
            )}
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

    content: {
        padding: 16,
        paddingBottom: 24,
    },

    /* Unit card */
    unitCard: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 14,
        borderRadius: 14,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
    },

    unitThumb: {
        width: 54,
        height: 54,
        borderRadius: 10,
        backgroundColor: colors.border,
    },

    unitText: {
        flex: 1,
        marginLeft: 12,
        marginRight: 8,
    },

    unitName: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    unitTower: {
        fontSize: 13,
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

    /* Generic card */
    card: {
        marginTop: 12,
        padding: 16,
        borderRadius: 14,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
    },

    /* Summary */
    summaryTop: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
    },

    summaryBig: {
        fontSize: 26,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    summaryOf: {
        fontSize: 14,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    summarySub: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.blue,
        marginTop: 2,
    },

    summaryPercent: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.blue,
    },

    barTrack: {
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.blueLight,
        overflow: 'hidden',
        marginTop: 12,
    },

    barFill: {
        height: '100%',
        borderRadius: 4,
        backgroundColor: colors.blue,
    },

    crossNotice: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 8,
        backgroundColor: colors.redBg,
    },

    crossNoticeText: {
        flex: 1,
        marginLeft: 6,
        fontSize: 12.5,
        fontWeight: '700',
        color: RED,
    },

    /* Info rows */
    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
    },

    infoRowDivider: {
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    infoLabel: {
        marginLeft: 8,
        fontSize: 13,
        color: colors.textSecondary,
        width: 100,
    },

    infoValue: {
        flex: 1,
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'right',
    },

    /* Steps */
    sectionTitle: {
        marginTop: 20,
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    stepsCard: {
        marginTop: 10,
        paddingVertical: 4,
    },

    stepRow: {
        flexDirection: 'row',
    },

    gutter: {
        width: 28,
        alignItems: 'center',
    },

    marker: {
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 12,
    },

    markerIdle: {
        backgroundColor: colors.border,
    },

    markerDone: {
        backgroundColor: colors.blue,
    },

    markerCross: {
        backgroundColor: RED,
    },

    markerNext: {
        backgroundColor: colors.white,
        borderWidth: 2,
        borderColor: colors.blue,
    },

    markerText: {
        fontSize: 12,
        fontWeight: '800',
        color: colors.textSecondary,
    },

    markerTextActive: {
        color: colors.white,
    },

    connector: {
        flex: 1,
        width: 2,
        backgroundColor: colors.border,
        marginVertical: 2,
    },

    connectorDone: {
        backgroundColor: colors.blue,
    },

    stepBody: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        marginLeft: 12,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    stepBodyLast: {
        borderBottomWidth: 0,
    },

    stepText: {
        flex: 1,
        marginRight: 12,
    },

    stepName: {
        fontSize: 14.5,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    stepNameMuted: {
        color: colors.textSecondary,
    },

    stepMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 4,
    },

    stepMetaCross: {
        color: RED,
        fontWeight: '600',
    },

    stepMetaNext: {
        color: colors.blue,
        fontWeight: '700',
    },

    resultBox: {
        width: 26,
        height: 26,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
    },

    resultCheck: {
        borderColor: colors.green,
        backgroundColor: colors.green,
    },

    resultCross: {
        borderColor: RED,
        backgroundColor: RED,
    },

    resultEmpty: {
        borderColor: colors.border,
        backgroundColor: colors.bg,
    },

    /* Footer */
    footer: {
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: colors.white,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    primaryButton: {
        height: 50,
        borderRadius: 10,
        backgroundColor: colors.blue,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },

    primaryButtonText: {
        marginLeft: 8,
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },

    primaryButtonDisabled: {
        opacity: 0.6,
    },

    dateRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },

    dateLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textMuted,
    },

    dateField: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.bg,
    },

    dateFieldText: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    secondaryLink: {
        alignItems: 'center',
        paddingTop: 10,
    },

    secondaryLinkText: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
    },

    syncRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginBottom: 12,
    },

    syncText: {
        fontSize: 12,
        color: colors.textMuted,
    },

    errorBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        padding: 10,
        marginBottom: 12,
        borderRadius: 8,
        backgroundColor: colors.redBg ?? '#FEF2F2',
    },

    errorBannerText: {
        flex: 1,
        fontSize: 12,
        color: RED,
    },

    /* iOS date sheet */
    sheetOverlay: {
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: 'rgba(10, 18, 40, 0.45)',
    },

    sheet: {
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        backgroundColor: colors.white,
    },

    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    sheetTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    sheetCancel: {
        fontSize: 15,
        color: colors.textMuted,
    },

    sheetDone: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.blue,
    },

    doneBanner: {
        height: 50,
        borderRadius: 10,
        backgroundColor: colors.greenBg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },

    doneBannerText: {
        marginLeft: 8,
        fontSize: 14,
        fontWeight: '700',
        color: colors.green,
    },

    /* Missing record */
    missing: {
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
    },

    missingText: {
        marginTop: 10,
        fontSize: 14,
        color: colors.textSecondary,
    },

    missingButton: {
        marginTop: 16,
        paddingHorizontal: 22,
        paddingVertical: 10,
        borderRadius: 10,
        backgroundColor: colors.blue,
    },

    missingButtonText: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.white,
    },
});