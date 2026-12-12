import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TouchableOpacity,
    Image,
    Modal,
    Platform,
    StatusBar,
    ActivityIndicator,
    RefreshControl,
    TextInput,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';
const HEADER_BG = colors.navy ?? '#16296B';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// e.g. "12 Aug 2026, Tuesday"
const formatDate = (date) =>
    `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${DAYS[date.getDay()]}`;

/* Milestone keys defined in the Safety Screen system */
const MILESTONE_KEYS = ['installed', 'hgap', 'vgap', 'jump1', 'jump2', 'jump3', 'handover'];

/* Derive pending steps count from unit milestones */
const calculatePendingSteps = (unit) => {
    if (unit?.status === 'handed_over' || unit?.status === 'completed') {
        return 0;
    }

    let pending = 0;
    let hasMilestoneData = false;

    MILESTONE_KEYS.forEach((key) => {
        const m = unit?.milestones?.[key] || unit?.[key];
        if (m && typeof m === 'object') {
            hasMilestoneData = true;
            if (!m.completed && !m.skipped) {
                pending++;
            }
        }
    });

    if (hasMilestoneData) {
        return pending;
    }

    if (typeof unit?.pending_steps === 'number') {
        return unit.pending_steps;
    }
    return 0;
};

/* =====================================================
   API CALL: GET /api/units
   ===================================================== */

const fetchUnitsApi = async (towerId, projectId) => {
    let token = await SecureStore.getItemAsync('auth_token');
    if (!token) token = await SecureStore.getItemAsync('token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
    const cleanToken = token ? token.trim().replace(/^bearer\s+/i, '').trim() : null;

    const headers = {
        Accept: 'application/json',
        ...(cleanToken ? { Authorization: `${tokenType} ${cleanToken}` } : {}),
    };

    const queryParams = new URLSearchParams({ per_page: '100' });
    if (towerId) {
        queryParams.append('tower_id', String(towerId));
    }
    if (projectId) {
        queryParams.append('project_id', String(projectId));
    }

    const res = await fetch(`${BASE_URL}/api/units?${queryParams.toString()}`, {
        method: 'GET',
        headers,
    });

    const json = await res.json();
    if (!res.ok) {
        throw new Error(json?.message || `Failed to fetch units (Status ${res.status})`);
    }

    const rawList = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.data?.data)
                ? json.data.data
                : [];

    return rawList.map((u) => {
        const milestones = {
            installed: u.installed || u.milestones?.installed || null,
            hgap: u.hgap || u.milestones?.hgap || null,
            vgap: u.vgap || u.milestones?.vgap || null,
            jump1: u.jump1 || u.milestones?.jump1 || null,
            jump2: u.jump2 || u.milestones?.jump2 || null,
            jump3: u.jump3 || u.milestones?.jump3 || null,
            handover: u.handover || u.milestones?.handover || null,
        };

        const pendingSteps = calculatePendingSteps({ ...u, milestones });
        const name = u.unit_code ? `Unit – ${u.unit_code}` : (u.name || `Unit #${u.id}`);
        const towerName = u.tower?.name || (u.tower_id ? `Tower #${u.tower_id}` : null);

        return {
            id: String(u.id),
            rawId: u.id,
            name,
            unit_code: u.unit_code || '',
            tower_id: u.tower_id || u.tower?.id,
            towerName,
            floor_number: u.floor_number,
            status: u.status,
            current_milestone: u.current_milestone,
            milestones,
            installed: milestones.installed,
            hgap: milestones.hgap,
            vgap: milestones.vgap,
            jump1: milestones.jump1,
            jump2: milestones.jump2,
            jump3: milestones.jump3,
            handover: milestones.handover,
            remarks: u.remarks,
            boq_item: u.boq_item,
            pendingSteps,
            raw: u,
        };
    });
};

/* =====================================================
   PIECES
   ===================================================== */

function UnitRow({ unit, towerName, selected, onPress }) {
    const subtext = [
        unit.towerName || towerName || (unit.tower_id ? `Tower #${unit.tower_id}` : null),
        unit.floor_number !== undefined && unit.floor_number !== null ? `Floor ${unit.floor_number}` : null,
    ]
        .filter(Boolean)
        .join(' • ');

    return (
        <TouchableOpacity
            style={[styles.unitRow, selected && styles.unitRowSelected]}
            activeOpacity={0.75}
            onPress={onPress}
        >
            <View style={[styles.unitIconBox, selected && styles.unitIconBoxSelected]}>
                <Ionicons
                    name="shield-checkmark"
                    size={22}
                    color={selected ? colors.white : colors.blue}
                />
            </View>

            <View style={styles.unitBody}>
                <Text style={[styles.unitName, selected && styles.unitNameSelected]} numberOfLines={1}>
                    {unit.name}
                </Text>

                {!!subtext && <Text style={styles.unitTower}>{subtext}</Text>}
            </View>

            <Ionicons
                name={selected ? 'checkmark-circle' : 'chevron-forward'}
                size={22}
                color={selected ? colors.blue : colors.textMuted}
            />
        </TouchableOpacity>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function SaftyScreenSelectUnit({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => loadUnits(true));

    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    const project = route?.params?.project;
    const preselectedTower = route?.params?.tower;

    const [units, setUnits] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [loadingUnits, setLoadingUnits] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);

    const [reportDate, setReportDate] = useState(new Date());
    const [tempDate, setTempDate] = useState(new Date());
    const [showDatePicker, setShowDatePicker] = useState(false);

    const loadUnits = useCallback(async (isRefresh = false) => {
        if (isRefresh) {
            setRefreshing(true);
        } else {
            setLoadingUnits(true);
        }
        setErrorMessage(null);

        try {
            const list = await fetchUnitsApi(preselectedTower?.id, project?.id);
            // If tower was preselected, ensure units match that tower
            const filtered = preselectedTower?.id
                ? list.filter((u) => !u.tower_id || String(u.tower_id) === String(preselectedTower.id))
                : list;
            setUnits(filtered);
        } catch (err) {
            console.warn('[SaftyScreenSelectUnit] Error loading units:', err);
            setErrorMessage(err.message || 'Unable to load units.');
        } finally {
            setLoadingUnits(false);
            setRefreshing(false);
        }
    }, [preselectedTower?.id, project?.id]);

    useEffect(() => {
        loadUnits();
    }, [loadUnits]);

    const filteredUnits = units.filter((u) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
            (u.name && u.name.toLowerCase().includes(q)) ||
            (u.unit_code && u.unit_code.toLowerCase().includes(q)) ||
            (u.towerName && u.towerName.toLowerCase().includes(q)) ||
            (u.floor_number && String(u.floor_number).includes(q))
        );
    });

    const selectedUnit = units.find((u) => u.id === selectedId) || null;

    /* ---------- Date picker ---------- */

    const openDatePicker = () => {
        setTempDate(reportDate);
        setShowDatePicker(true);
    };

    const onDateChange = (event, selectedDate) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);
            if (event.type === 'set' && selectedDate) {
                setReportDate(selectedDate);
            }
            return;
        }
        if (selectedDate) setTempDate(selectedDate);
    };

    const confirmDate = () => {
        setReportDate(tempDate);
        setShowDatePicker(false);
    };

    /* ---------- Continue ---------- */

    const handleSelectUnit = () => {
        if (!selectedUnit) return;

        navigation?.navigate?.('SaftyScreenProgressStep', {
            project,
            tower: preselectedTower || (selectedUnit.tower_id ? { id: selectedUnit.tower_id, name: selectedUnit.towerName } : null),
            unit: selectedUnit,
            reportDate: reportDate.toISOString(),
        });
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" />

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
                    <Text style={styles.headerTitle}>Select Unit</Text>
                    {!!preselectedTower?.name && (
                        <Text style={styles.headerSubtitle} numberOfLines={1}>
                            {preselectedTower.name}
                        </Text>
                    )}
                </View>

                <TouchableOpacity
                    style={[styles.headerBtn, { alignItems: 'flex-end' }]}
                    activeOpacity={0.7}
                    onPress={() => loadUnits(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="refresh-outline" size={20} color={colors.white} />
                </TouchableOpacity>
            </View>

            {/* Body */}
            <View style={styles.body}>
                {/* Report date selector */}
                <View style={styles.dateWrap}>
                    <Text style={styles.dateLabel}>Report Date</Text>
                    <TouchableOpacity style={styles.dateBox} activeOpacity={0.7} onPress={openDatePicker}>
                        <Text style={styles.dateValue}>{formatDate(reportDate)}</Text>
                        <Ionicons name="calendar-outline" size={19} color={colors.blue} />
                    </TouchableOpacity>
                </View>

                {/* Search box if units are available */}
                {units.length > 3 && (
                    <View style={styles.searchWrap}>
                        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search by unit code or floor..."
                            placeholderTextColor={colors.textMuted}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            clearButtonMode="while-editing"
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity onPress={() => setSearchQuery('')}>
                                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                {/* Units List */}
                {loadingUnits ? (
                    <View style={styles.loadingContainer}>
                        <ActivityIndicator color={colors.blue} size="large" />
                        <Text style={styles.loadingText}>Fetching units from server...</Text>
                    </View>
                ) : errorMessage ? (
                    <View style={styles.empty}>
                        <Ionicons name="alert-circle-outline" size={36} color={colors.red ?? '#EF4444'} />
                        <Text style={styles.errorText}>{errorMessage}</Text>
                        <TouchableOpacity style={styles.retryBtn} onPress={() => loadUnits(false)} activeOpacity={0.7}>
                            <Ionicons name="refresh-outline" size={16} color={colors.blue} />
                            <Text style={styles.retryText}>Retry</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <FlatList
                        data={filteredUnits}
                        keyExtractor={(item) => item.id}
                        contentContainerStyle={styles.listContent}
                        showsVerticalScrollIndicator={false}
                        refreshControl={
                            <RefreshControl
                                refreshing={refreshing}
                                onRefresh={() => loadUnits(true)}
                                colors={[colors.blue]}
                                tintColor={colors.blue}
                            />
                        }
                        ListEmptyComponent={
                            <View style={styles.empty}>
                                <Ionicons name="cube-outline" size={32} color={colors.textMuted} />
                                <Text style={styles.emptyText}>
                                    {searchQuery ? 'No matching units found.' : 'No units available for this tower.'}
                                </Text>
                                {!searchQuery && (
                                    <TouchableOpacity style={styles.retryBtn} onPress={() => loadUnits(false)} activeOpacity={0.7}>
                                        <Ionicons name="refresh-outline" size={16} color={colors.blue} />
                                        <Text style={styles.retryText}>Refresh</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                        }
                        renderItem={({ item }) => (
                            <UnitRow
                                unit={item}
                                towerName={preselectedTower?.name}
                                selected={selectedId === item.id}
                                onPress={() => setSelectedId(item.id)}
                            />
                        )}
                    />
                )}

                {/* Footer Action Button */}
                <View style={[styles.footer, { paddingBottom: 14 + insets.bottom }]}>
                    <TouchableOpacity
                        style={[styles.selectButton, !selectedUnit && styles.selectButtonDisabled]}
                        activeOpacity={0.85}
                        onPress={handleSelectUnit}
                        disabled={!selectedUnit}
                    >
                        <Text style={styles.selectButtonText}>
                            {selectedUnit ? `Proceed with ${selectedUnit.name}` : 'Select Unit'}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>

            {/* Date picker — Android dialog */}
            {showDatePicker && Platform.OS === 'android' && (
                <DateTimePicker
                    value={reportDate}
                    mode="date"
                    display="calendar"
                    onChange={onDateChange}
                />
            )}

            {/* Date picker — iOS sheet */}
            {Platform.OS === 'ios' && (
                <Modal
                    visible={showDatePicker}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setShowDatePicker(false)}
                >
                    <View style={styles.sheetOverlay}>
                        <View style={styles.sheet}>
                            <View style={styles.sheetHeader}>
                                <TouchableOpacity onPress={() => setShowDatePicker(false)} activeOpacity={0.7}>
                                    <Text style={styles.sheetCancel}>Cancel</Text>
                                </TouchableOpacity>

                                <Text style={styles.sheetTitle}>Report Date</Text>

                                <TouchableOpacity onPress={confirmDate} activeOpacity={0.7}>
                                    <Text style={styles.sheetDone}>Done</Text>
                                </TouchableOpacity>
                            </View>

                            <DateTimePicker
                                value={tempDate}
                                mode="date"
                                display="inline"
                                onChange={onDateChange}
                                style={styles.iosPicker}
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
        backgroundColor: colors.white,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 56,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },

    headerBtn: {
        width: 36,
        height: 36,
        alignItems: 'flex-start',
        justifyContent: 'center',
    },

    headerCenter: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.white,
    },

    headerSubtitle: {
        fontSize: 11,
        color: 'rgba(255, 255, 255, 0.75)',
        marginTop: 1,
    },

    /* Report date */
    dateWrap: {
        marginHorizontal: 20,
        marginTop: 14,
        marginBottom: 8,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        paddingHorizontal: 14,
        paddingTop: 10,
        paddingBottom: 12,
        backgroundColor: colors.white,
    },

    dateLabel: {
        fontSize: 11.5,
        color: colors.textSecondary,
        marginBottom: 6,
    },

    dateBox: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    dateValue: {
        flex: 1,
        fontSize: 14.5,
        fontWeight: '700',
        color: colors.textPrimary,
        paddingRight: 10,
    },

    /* Search */
    searchWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 20,
        marginBottom: 8,
        paddingHorizontal: 12,
        height: 42,
        borderRadius: 10,
        backgroundColor: colors.bg ?? '#F4F6FB',
        borderWidth: 1,
        borderColor: colors.border,
    },

    searchInput: {
        flex: 1,
        fontSize: 13.5,
        color: colors.textPrimary,
        marginLeft: 8,
    },

    /* Loading / Empty */
    loadingContainer: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 50,
    },

    loadingText: {
        marginTop: 12,
        fontSize: 13,
        color: colors.textSecondary,
    },

    empty: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: 60,
        paddingHorizontal: 20,
    },

    emptyText: {
        marginTop: 10,
        fontSize: 13,
        color: colors.textSecondary,
        textAlign: 'center',
    },

    errorText: {
        marginTop: 10,
        fontSize: 13,
        color: colors.red ?? '#EF4444',
        textAlign: 'center',
    },

    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 14,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderRadius: 8,
        backgroundColor: colors.blueLight ?? '#EEF3FF',
    },

    retryText: {
        marginLeft: 6,
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
    },

    /* Rows */
    listContent: {
        paddingHorizontal: 20,
        paddingTop: 8,
        paddingBottom: 24,
    },

    unitRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 12,
        borderRadius: 10,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: 10,
    },

    unitRowSelected: {
        backgroundColor: colors.blueLight ?? '#EEF3FF',
        borderColor: colors.blue,
    },

    unitIconBox: {
        width: 42,
        height: 42,
        borderRadius: 8,
        backgroundColor: colors.blueLight ?? '#EEF3FF',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },

    unitIconBoxSelected: {
        backgroundColor: colors.blue,
    },

    unitBody: {
        flex: 1,
        marginRight: 8,
    },

    unitName: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    unitNameSelected: {
        color: colors.blue,
    },

    unitTower: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 3,
    },

    /* Footer */
    footer: {
        paddingHorizontal: 20,
        paddingVertical: 14,
        backgroundColor: colors.white,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    selectButton: {
        height: 50,
        borderRadius: 10,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
    },

    selectButtonDisabled: {
        backgroundColor: colors.border,
    },

    selectButtonText: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },

    /* iOS date sheet */
    sheetOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        justifyContent: 'flex-end',
    },

    sheet: {
        backgroundColor: colors.white,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingBottom: 24,
    },

    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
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
        fontWeight: '600',
        color: colors.textSecondary,
    },

    sheetDone: {
        fontSize: 15,
        fontWeight: '700',
        color: colors.blue,
    },

    iosPicker: {
        alignSelf: 'center',
    },
});