import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Image,
    StatusBar,
    ActivityIndicator,
    Alert,
    RefreshControl,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';

import { BASE_URL } from '../config';
import { isCurrentUserReviewer } from '../utils/roles';
const HEADER_BG = colors.navy ?? '#16296B';

const RED = colors.red ?? '#DC2626';
const RED_SOFT = '#F5B4B4';

/* =====================================================
   FIXED STEPS
   Same seven steps for every unit, in this order.
   Steps must be completed in order.
   allowCross: step allows check or cross (e.g. for jump steps).
   ===================================================== */

const STEPS = [
    { id: 's1', name: 'Installed', milestoneKey: 'installed' },
    { id: 's2', name: 'Horizontal Gap', milestoneKey: 'hgap' },
    { id: 's3', name: 'Vertical Gap', milestoneKey: 'vgap' },
    { id: 's4', name: '1st Jump', milestoneKey: 'jump1', allowCross: true },
    { id: 's5', name: '2nd Jump', milestoneKey: 'jump2', allowCross: true },
    { id: 's6', name: '3rd Jump', milestoneKey: 'jump3', allowCross: true },
    { id: 's7', name: 'Handover', milestoneKey: 'handover' },
];

const FALLBACK_UNIT = {
    name: 'Hydraulic Unit – 01',
    tower: 'Tower A',
    image: 'https://picsum.photos/seed/hydraulic1/120/120',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatDate = (date) =>
    `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

const formatDateToYYYYMMDD = (date) => {
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/* "2026-07-10" -> local Date (new Date("2026-07-10") is UTC and can shift a day) */
const parseApiDate = (ymd) => {
    const [y, m, d] = String(ymd || '').slice(0, 10).split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
};

/* Parse initial answered steps from unit's API milestone response.
   Only completed (✓) or skipped (✗) milestones count as answered —
   the API sends { completed: false, skipped: false } for pending ones. */
const parseInitialDone = (milestones) => {
    if (!milestones || typeof milestones !== 'object') return {};
    const map = {};
    for (const step of STEPS) {
        const m = milestones[step.milestoneKey];
        if (m?.completed === true || m?.skipped === true) {
            const dateObj = parseApiDate(m.date);
            map[step.id] = {
                on: dateObj ? formatDate(dateObj) : '—',
                rawDate: dateObj ? formatDateToYYYYMMDD(dateObj) : null,
                result: m.skipped === true ? 'cross' : 'check',
                isExisting: true,
            };
        } else {
            // Steps run in order, so stop at the first pending one
            break;
        }
    }
    return map;
};

/* Steps run in sequence, so a step is one of:
   done        — answered, but an earlier one, so it can't be changed
   undoable    — the most recent answered step, the only one that can be changed or cleared
   next        — the only step that can be answered
   locked      — still out of reach */
const stepStatus = (index, completedCount, savedCount = 0) => {
    // Steps already saved on the server can't be changed here
    if (index < savedCount) return 'done';
    if (index < completedCount - 1) return 'done';
    if (index === completedCount - 1) return 'undoable';
    if (index === completedCount) return 'next';
    return 'locked';
};

/* =====================================================
   PIECES
   ===================================================== */

function ChoiceBox({ variant = 'check', selected, locked, hint }) {
    const isCross = variant === 'cross';
    const icon = isCross ? 'close' : 'checkmark';

    return (
        <View
            style={[
                styles.checkbox,
                selected
                    ? isCross
                        ? styles.crossSelected
                        : styles.checkboxChecked
                    : styles.checkboxIdle,
                !selected && hint && isCross && !locked && styles.crossIdle,
                locked && styles.checkboxLocked,
            ]}
        >
            {selected && <Ionicons name={icon} size={16} color={colors.white} />}

            {!selected && locked && !isCross && (
                <Ionicons name="lock-closed" size={12} color={colors.textMuted} />
            )}

            {/* Hint only on the ✗ box: a ✓ is shown only once a step is actually done */}
            {!selected && !locked && hint && isCross && (
                <Ionicons name={icon} size={15} color={RED} />
            )}
        </View>
    );
}

function StepRow({ step, index, total, status, entry, onSelect }) {
    const isLast = index === total - 1;

    const answered = status === 'done' || status === 'undoable';
    const result = answered ? entry?.result : null;
    const isCross = result === 'cross';
    const locked = status === 'locked';
    const disabled = locked || status === 'done';

    const meta = () => {
        if (answered && isCross) return `Marked ✗ on: ${entry?.on}`;
        if (answered) return `Completed on: ${entry?.on}`;
        if (locked) return 'Complete earlier steps first';
        if (step.allowCross) return 'Select ✓ or ✗';
        return 'Not completed yet';
    };

    const text = (
        <View style={styles.stepText}>
            <Text style={[styles.stepName, locked && styles.stepNameLocked]}>
                {step.name}
            </Text>

            <Text style={[styles.stepMeta, isCross && styles.stepMetaCross]}>
                {meta()}
            </Text>
        </View>
    );

    const bodyStyle = [
        styles.stepBody,
        isLast && styles.stepBodyLast,
        locked && styles.stepBodyLocked,
    ];

    return (
        <View style={styles.stepRow}>
            {/* Timeline gutter */}
            <View style={styles.gutter}>
                <View
                    style={[
                        styles.marker,
                        answered
                            ? isCross
                                ? styles.markerCross
                                : styles.markerDone
                            : styles.markerIdle,
                    ]}
                >
                    <Text style={[styles.markerText, answered && styles.markerTextDone]}>
                        {index + 1}
                    </Text>
                </View>

                {!isLast && (
                    <View style={[styles.connector, answered && styles.connectorDone]} />
                )}
            </View>

            {step.allowCross ? (
                /* Jump steps: two boxes (check or cross) */
                <View style={bodyStyle}>
                    {text}

                    <View style={styles.choiceRow}>
                        <TouchableOpacity
                            activeOpacity={0.7}
                            onPress={() => onSelect('check')}
                            disabled={disabled}
                            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        >
                            <ChoiceBox
                                variant="check"
                                selected={result === 'check'}
                                locked={locked}
                                hint
                            />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.choiceGap}
                            activeOpacity={0.7}
                            onPress={() => onSelect('cross')}
                            disabled={disabled}
                            hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        >
                            <ChoiceBox
                                variant="cross"
                                selected={result === 'cross'}
                                locked={locked}
                                hint
                            />
                        </TouchableOpacity>
                    </View>
                </View>
            ) : (
                /* Other steps: single check toggle */
                <TouchableOpacity
                    style={bodyStyle}
                    activeOpacity={0.7}
                    onPress={() => onSelect('check')}
                    disabled={disabled}
                >
                    {text}

                    <ChoiceBox variant="check" selected={answered} locked={locked} />
                </TouchableOpacity>
            )}
        </View>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function SaftyScreenProgressStep({ navigation, route }) {
    const unit = route?.params?.unit || FALLBACK_UNIT;
    const tower = route?.params?.tower;
    const reportDate = route?.params?.reportDate;

    const [unitData, setUnitData] = useState(unit);
    const [loading, setLoading] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [done, setDone] = useState(() => parseInitialDone(unit?.milestones));
    const [submitting, setSubmitting] = useState(false);

    // Keeps "Save & Continue" above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    // PC/PMO can only view safety screen progress, never update it.
    useEffect(() => {
        isCurrentUserReviewer().then((isReviewer) => {
            if (!isReviewer) return;
            Alert.alert('View only', 'Only site users can update safety screen progress.', [
                { text: 'OK', onPress: () => navigation?.goBack?.() },
            ], { cancelable: false });
        });
    }, [navigation]);

    /* Fetch Unit Details from GET /api/units/:unit */
    const fetchUnitDetails = useCallback(async (isRefresh = false) => {
        const cleanUnitId = unit?.rawId || unit?.id;
        if (!cleanUnitId) return;

        if (isRefresh) setRefreshing(true);
        else setLoading(true);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const res = await fetch(`${BASE_URL}/api/units/${cleanUnitId}`, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });

            const json = await res.json();
            if (res.ok && (json.success || json.data || json.id)) {
                const data = json.data || json;
                setUnitData((prev) => ({
                    ...prev,
                    ...data,
                    tower: data.tower?.name || data.tower || prev.tower,
                }));
                if (data.milestones) {
                    setDone(parseInitialDone(data.milestones));
                }
            }
        } catch (err) {
            console.warn('[SaftyScreenProgressStep] Error fetching unit:', err);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [unit]);

    useEffect(() => {
        fetchUnitDetails();
    }, [fetchUnitDetails]);

    const onRefresh = useCallback(() => {
        fetchUnitDetails(true);
    }, [fetchUnitDetails]);

    // How many steps are answered consecutively from start
    const completedCount = useMemo(() => {
        let count = 0;
        for (const step of STEPS) {
            if (!done[step.id]) break;
            count += 1;
        }
        return count;
    }, [done]);

    // How many leading steps are already saved on the server
    const savedCount = useMemo(() => {
        let count = 0;
        for (const step of STEPS) {
            if (!done[step.id]?.isExisting) break;
            count += 1;
        }
        return count;
    }, [done]);

    const hasNewSteps = completedCount > savedCount;

    // "Completed" when Handover is done (✓), or every milestone is ✓ (a ✗ step is not done)
    const allChecked = done[STEPS[STEPS.length - 1].id]?.result === 'check'
        || STEPS.every((step) => done[step.id]?.result === 'check');

    const selectResult = (index, result) => {
        const step = STEPS[index];
        const status = stepStatus(index, completedCount, savedCount);

        if (status !== 'next' && status !== 'undoable') return;

        setDone((current) => {
            const next = { ...current };
            const existing = current[step.id];

            if (status === 'undoable' && existing?.result === result) {
                delete next[step.id];
            } else {
                const parsed = reportDate ? new Date(reportDate) : null;
                const dateObj = parsed && !isNaN(parsed.getTime()) ? parsed : new Date();
                next[step.id] = {
                    on: existing?.on ?? formatDate(dateObj),
                    rawDate: existing?.rawDate ?? formatDateToYYYYMMDD(dateObj),
                    result,
                };
            }

            return next;
        });
    };

    /* =====================================================
       SAVE TO API:
       1. POST /api/units/:unit/update-milestone (for completed: true)
       2. POST /api/units/:unit/skip-milestone   (for skipped: true)
       ===================================================== */
    const handleContinue = async () => {
        if (!hasNewSteps || submitting) return;

        const unitId = unit?.rawId || unit?.id;
        if (!unitId) {
            Alert.alert('Error', 'Unit ID is missing. Please select a valid unit.');
            return;
        }

        setSubmitting(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const defaultDate = reportDate
                ? formatDateToYYYYMMDD(new Date(reportDate))
                : formatDateToYYYYMMDD(new Date());

            // Post the newly answered milestones in sequence (already-saved ones are skipped)
            for (let i = 0; i < completedCount; i++) {
                const step = STEPS[i];
                const entry = done[step.id];
                if (!entry || entry.isExisting) continue;

                if (entry.result === 'cross') {
                    // Call Skip Milestone API: POST /api/units/:unit/skip-milestone
                    const payload = {
                        milestone: step.milestoneKey,
                        skipped: true,
                    };

                    const res = await fetch(`${BASE_URL}/api/units/${unitId}/skip-milestone`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Accept: 'application/json',
                            Authorization: `${tokenType} ${token}`,
                        },
                        body: JSON.stringify(payload),
                    });

                    const json = await res.json();
                    if (!res.ok) {
                        throw new Error(json?.message || `Failed to skip ${step.name}`);
                    }
                } else {
                    // Call Update Milestone API: POST /api/units/:unit/update-milestone
                    const payload = {
                        milestone: step.milestoneKey,
                        completed: true,
                        date: entry.rawDate || defaultDate,
                    };

                    const res = await fetch(`${BASE_URL}/api/units/${unitId}/update-milestone`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Accept: 'application/json',
                            Authorization: `${tokenType} ${token}`,
                        },
                        body: JSON.stringify(payload),
                    });

                    const json = await res.json();
                    if (!res.ok) {
                        throw new Error(json?.message || `Failed to update ${step.name}`);
                    }
                }
            }

            // Stay on this screen: reload the unit so the saved steps show as saved
            // (locked) and the next step can be answered.
            await fetchUnitDetails(true);
            Alert.alert('Success', 'Milestones updated successfully.');
        } catch (err) {
            console.warn('[SaftyScreenProgressStep] Error saving milestones:', err);
            // Some steps may have saved before the failure; reload so they show correctly.
            await fetchUnitDetails(true);
            Alert.alert('Update Failed', err.message || 'Failed to save milestone progress.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    disabled={submitting}
                >
                    <Ionicons name="chevron-back" size={24} color={colors.white} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Safety Screen – Progress Steps</Text>

                <View style={styles.headerSpacer} />
            </View>

            {/* Body */}
            <View style={styles.body}>
                {/* Unit summary */}
                <View style={styles.unitCard}>
                    <Image source={{ uri: unitData.image || unit.image }} style={styles.unitThumb} />

                    <View style={styles.unitText}>
                        <Text style={styles.unitName} numberOfLines={1}>
                            {unitData.name || unit.name}
                        </Text>

                        <Text style={styles.unitTower}>
                            {[tower?.name || unitData.tower?.name || unitData.tower || unit.tower, unitData.floor_number ? `Floor ${unitData.floor_number}` : null]
                                .filter(Boolean)
                                .join(' • ')}
                        </Text>
                    </View>
                </View>

                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.content}
                    refreshControl={
                        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.blue]} tintColor={colors.blue} />
                    }
                >
                    <View style={styles.captionRow}>
                        <Text style={styles.caption}>Complete the steps in order</Text>

                        <View
                            style={[
                                styles.statusBadge,
                                allChecked
                                    ? styles.statusBadgeCompleted
                                    : styles.statusBadgePending,
                            ]}
                        >
                            <Text
                                style={[
                                    styles.statusBadgeText,
                                    allChecked
                                        ? styles.statusTextCompleted
                                        : styles.statusTextPending,
                                ]}
                            >
                                {allChecked ? 'Completed' : 'Pending'}
                            </Text>
                        </View>
                    </View>

                    {STEPS.map((step, index) => (
                        <StepRow
                            key={step.id}
                            step={step}
                            index={index}
                            total={STEPS.length}
                            status={stepStatus(index, completedCount, savedCount)}
                            entry={done[step.id]}
                            onSelect={(result) => selectResult(index, result)}
                        />
                    ))}
                </ScrollView>

                {/* Footer Action */}
                <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
                    <TouchableOpacity
                        style={[
                            styles.continueButton,
                            (!hasNewSteps || submitting) && styles.continueDisabled,
                        ]}
                        activeOpacity={0.85}
                        onPress={handleContinue}
                        disabled={!hasNewSteps || submitting}
                    >
                        {submitting ? (
                            <ActivityIndicator color={colors.white} size="small" />
                        ) : (
                            <Text style={styles.continueText}>Save & Continue</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </View>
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
        backgroundColor: colors.white,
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

    headerTitle: {
        fontSize: 15.5,
        fontWeight: '800',
        color: colors.white,
    },

    headerSpacer: {
        width: 24,
    },

    /* Unit card */
    unitCard: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    unitThumb: {
        width: 46,
        height: 46,
        borderRadius: 8,
        backgroundColor: colors.border,
        marginRight: 14,
    },

    unitText: {
        flex: 1,
    },

    unitName:   {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    unitTower: {
        fontSize: 13,
        color: colors.textSecondary,
        marginTop: 4,
    },

    /* Content */
    content: {
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 24,
    },

    captionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 16,
    },

    caption: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.blue,
    },

    captionCount: {
        fontSize: 12.5,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    statusBadge: {
        paddingHorizontal: 10,
        paddingVertical: 3,
        borderRadius: 12,
    },

    statusBadgeCompleted: {
        backgroundColor: '#DCFCE7',
    },

    statusBadgePending: {
        backgroundColor: '#FEF3C7',
    },

    statusBadgeText: {
        fontSize: 12,
        fontWeight: '700',
    },

    statusTextCompleted: {
        color: colors.green ?? '#10B981',
    },

    statusTextPending: {
        color: colors.amber ?? '#F59E0B',
    },

    /* Step rows */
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

    markerText: {
        fontSize: 12,
        fontWeight: '800',
        color: colors.textSecondary,
    },

    markerTextDone: {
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
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    stepBodyLast: {
        borderBottomWidth: 0,
    },

    stepBodyLocked: {
        opacity: 0.5,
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

    stepNameLocked: {
        color: colors.textSecondary,
    },

    stepMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 5,
    },

    stepMetaCross: {
        color: RED,
    },

    /* Check / cross pair */
    choiceRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    choiceGap: {
        marginLeft: 10,
    },

    /* Boxes */
    checkbox: {
        width: 26,
        height: 26,
        borderRadius: 6,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
    },

    checkboxIdle: {
        borderColor: colors.border,
        backgroundColor: colors.bg,
    },

    checkboxChecked: {
        borderColor: colors.green,
        backgroundColor: colors.green,
    },

    crossIdle: {
        borderColor: RED_SOFT,
        backgroundColor: colors.white,
    },

    crossSelected: {
        borderColor: RED,
        backgroundColor: RED,
    },

    checkboxLocked: {
        backgroundColor: colors.border,
    },

    /* Footer */
    footer: {
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: colors.white,
    },

    continueButton: {
        height: 50,
        borderRadius: 8,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
    },

    continueDisabled: {
        backgroundColor: colors.border,
    },

    continueText: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },
});