import React, { useEffect, useState, useMemo } from 'react';
import {
    ActivityIndicator,
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    ScrollView,
    Modal,
    Platform,
    Alert,
} from 'react-native';
import BottomTabBar from '../components/BottomTabBar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as SecureStore from 'expo-secure-store';
import { colors } from '../theme';

import { BASE_URL as API_BASE } from '../config';

// NOTE: Requires the date picker package.
// Install with:  npx expo install @react-native-community/datetimepicker

// =====================================================
// MASTER DATA
// Replace each list with your API response.
// =====================================================

const LABOUR_CATEGORIES = [
    { id: 'installation_technicians', name: 'Installation Technicians' },
    { id: 'hydraulic_unit_technicians', name: 'Hydraulic Unit Technicians' },
    { id: 'riggers_helpers', name: 'Riggers / Helpers' },
    { id: 'electricians', name: 'Electricians' },
    { id: 'welders', name: 'Welders' },
    { id: 'safety_personnel', name: 'Safety Personnel' },
];

// =====================================================
// HELPERS
// =====================================================

const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const formatDate = (date) =>
    `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

let rowCounter = 0;

const makeRow = () => {
    rowCounter += 1;

    return {
        id: `row-${rowCounter}`,
        category: null,
        planned: '',
        actual: '',
    };
};

let contractorCounter = 0;

const makeContractor = () => {
    contractorCounter += 1;

    return {
        id: `contractor-${contractorCounter}`,
        name: '',
        rows: [makeRow()],
    };
};

// =====================================================
// REUSABLE LIST PICKER
// Used by tower and category.
// =====================================================

function ListPickerModal({
    visible,
    title,
    options,
    selectedId,
    emptyText,
    onSelect,
    onClose,
}) {
    return (
        <Modal
            visible={visible}
            transparent={true}
            animationType="fade"
            statusBarTranslucent={true}
            onRequestClose={onClose}
        >
            <TouchableOpacity
                style={styles.modalOverlay}
                activeOpacity={1}
                onPress={onClose}
            >
                <TouchableOpacity style={styles.listModal} activeOpacity={1}>
                    <View style={styles.listHeader}>
                        <Text style={styles.listTitle}>{title}</Text>

                        <TouchableOpacity onPress={onClose} activeOpacity={0.7}>
                            <Ionicons
                                name="close"
                                size={22}
                                color={colors.textPrimary}
                            />
                        </TouchableOpacity>
                    </View>

                    {options.length === 0 ? (
                        <Text style={styles.listEmpty}>{emptyText}</Text>
                    ) : (
                        <ScrollView showsVerticalScrollIndicator={false}>
                            {options.map((item) => {
                                const selected = selectedId === item.id;

                                return (
                                    <TouchableOpacity
                                        key={item.id}
                                        style={styles.listItem}
                                        onPress={() => onSelect(item)}
                                        activeOpacity={0.7}
                                    >
                                        <Text
                                            style={[
                                                styles.listItemText,
                                                selected && styles.listItemTextActive,
                                            ]}
                                        >
                                            {item.name}
                                        </Text>

                                        {selected && (
                                            <Ionicons
                                                name="checkmark"
                                                size={20}
                                                color={colors.blue}
                                            />
                                        )}
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    )}
                </TouchableOpacity>
            </TouchableOpacity>
        </Modal>
    );
}

import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

export default function DLR({ navigation, route }) {
    // Starts empty. Contractors appear only when the
    // user taps "Add New Contractor".
    const [contractors, setContractors] = useState([]);

    // Report date
    const [reportDate, setReportDate] = useState(new Date());
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [tempDate, setTempDate] = useState(new Date());

    // Tower
    const [towers, setTowers] = useState([]);
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [tower, setTower] = useState(null);
    const [showTowerModal, setShowTowerModal] = useState(false);

    // Which row is currently picking a category:
    // { contractorId, rowId }
    const [cellPicker, setCellPicker] = useState(null);

    // Free text note for the day.
    const [comment, setComment] = useState('');

    // Submission loading state
    const [submitting, setSubmitting] = useState(false);
    const [submitStep, setSubmitStep] = useState('Creating DLR...');
    const [submitProgress, setSubmitProgress] = useState(0.25);

    // Load towers dynamically from API
    useEffect(() => {
        let mounted = true;
        (async () => {
            setLoadingTowers(true);
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';
                const selProj = await getSelectedProject(route?.params);
                const projId = selProj?.id;

                const url = projId ? `${API_BASE}/api/towers?project_id=${projId}&per_page=100` : `${API_BASE}/api/towers?per_page=100`;
                const res = await fetch(url, {
                    headers: {
                        Accept: 'application/json',
                        Authorization: `${tokenType} ${token}`,
                    },
                });
                const json = await res.json();

                const rawItems = Array.isArray(json?.data?.items)
                    ? json.data.items
                    : Array.isArray(json?.data)
                        ? json.data
                        : Array.isArray(json?.data?.data)
                            ? json.data.data
                            : [];

                const filteredItems = filterTowersByProject(rawItems, projId);

                if (mounted) {
                    const mapped = filteredItems.map((t) => ({
                        id: String(t.id),
                        name: t.name,
                    }));
                    setTowers(mapped);
                }
            } catch (err) {
                console.warn('[DLR] Failed to fetch towers:', err);
            } finally {
                if (mounted) setLoadingTowers(false);
            }
        })();
        return () => {
            mounted = false;
        };
    }, [route?.params]);

    // =====================================================
    // TOTALS
    // =====================================================

    const totals = useMemo(() => {
        return contractors
            .flatMap((contractor) => contractor.rows)
            .reduce(
                (acc, row) => {
                    acc.planned += Number(row.planned) || 0;
                    acc.actual += Number(row.actual) || 0;
                    return acc;
                },
                { planned: 0, actual: 0 }
            );
    }, [contractors]);

    // =====================================================
    // DATE PICKER
    // =====================================================

    const openDatePicker = () => {
        setTempDate(reportDate);
        setShowDatePicker(true);
    };

    // Android shows its own dialog and fires once.
    // iOS keeps the calendar mounted until we confirm.
    const onDateChange = (event, selectedDate) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);

            if (event.type === 'set' && selectedDate) {
                setReportDate(selectedDate);
            }
            return;
        }

        if (selectedDate) {
            setTempDate(selectedDate);
        }
    };

    const confirmDate = () => {
        setReportDate(tempDate);
        setShowDatePicker(false);
    };

    // =====================================================
    // CONTRACTOR ACTIONS
    // =====================================================

    const addContractor = () => {
        if (!tower) {
            Alert.alert(
                'Required',
                'Please choose a tower before adding contractors.'
            );
            return;
        }

        setContractors((prev) => [...prev, makeContractor()]);
    };

    const removeContractor = (id) => {
        setContractors((prev) =>
            prev.filter((contractor) => contractor.id !== id)
        );
    };

    const updateContractorName = (id, name) => {
        setContractors((prev) =>
            prev.map((contractor) =>
                contractor.id === id ? { ...contractor, name } : contractor
            )
        );
    };

    // =====================================================
    // ROW ACTIONS
    // =====================================================

    const updateRows = (contractorId, getRows) => {
        setContractors((prev) =>
            prev.map((contractor) =>
                contractor.id === contractorId
                    ? { ...contractor, rows: getRows(contractor.rows) }
                    : contractor
            )
        );
    };

    const addRow = (contractorId) => {
        updateRows(contractorId, (rows) => [...rows, makeRow()]);
    };

    const removeRow = (contractorId, rowId) => {
        updateRows(contractorId, (rows) =>
            rows.filter((row) => row.id !== rowId)
        );
    };

    const updateRow = (contractorId, rowId, field, value) => {
        updateRows(contractorId, (rows) =>
            rows.map((row) =>
                row.id === rowId ? { ...row, [field]: value } : row
            )
        );
    };

    const updateNumber = (contractorId, rowId, field, value) => {
        // Digits only.
        updateRow(contractorId, rowId, field, value.replace(/[^0-9]/g, ''));
    };

    const selectCellValue = (item) => {
        if (!cellPicker) return;

        updateRow(cellPicker.contractorId, cellPicker.rowId, 'category', item);
        setCellPicker(null);
    };

    // Value currently selected in the open cell picker.
    const activeCellRow = cellPicker
        ? contractors
            .find((contractor) => contractor.id === cellPicker.contractorId)
            ?.rows.find((row) => row.id === cellPicker.rowId)
        : null;

    const activeCellSelectedId = activeCellRow?.category?.id;

    // =====================================================
    // SUBMIT
    // =====================================================

    const handleSubmit = async () => {
        if (!tower) {
            Alert.alert('Required', 'Please choose a tower.');
            return;
        }

        if (contractors.length === 0) {
            Alert.alert('Required', 'Please add at least one contractor.');
            return;
        }

        const incomplete = contractors.some(
            (contractor) =>
                !contractor.name.trim() ||
                contractor.rows.length === 0 ||
                contractor.rows.some(
                    (row) =>
                        !row.category ||
                        row.planned === '' ||
                        row.actual === ''
                )
        );

        if (incomplete) {
            Alert.alert(
                'Incomplete',
                'Please enter each contractor name and fill in every row before submitting.'
            );
            return;
        }

        try {
            setSubmitting(true);
            setSubmitStep('Creating Daily Labour Report...');
            setSubmitProgress(0.3);

            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

            // Format date as YYYY-MM-DD
            const apiDate = reportDate.toISOString().split('T')[0];

            // Map rows to the API's lines[] structure
            const lines = contractors.flatMap((contractor) =>
                contractor.rows.map((row) => ({
                    labour_category: row.category.id || row.category.name
                        .toLowerCase()
                        .replace(/\s+/g, '_')
                        .replace(/[^a-z0-9_]/g, ''),
                    contractor_name: contractor.name.trim(),
                    planned_count: Number(row.planned),
                    actual_count: Number(row.actual),
                    remarks: '',
                }))
            );

            const body = {
                tower_id: tower.id,
                date: apiDate,
                notes: comment.trim(),
                lines,
            };

            console.log('[DLR] Submitting:', JSON.stringify(body));

            const response = await fetch(`${API_BASE}/api/dlrs`, {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
                body: JSON.stringify(body),
            });

            const json = await response.json().catch(() => ({}));
            console.log('[DLR] Response status:', response.status);
            console.log('[DLR] Response body:', JSON.stringify(json)?.slice(0, 300));

            if (!response.ok || json?.success === false) {
                throw new Error(json?.message || `Server error (${response.status})`);
            }

            const createdDlrId = json?.data?.id || json?.id;

            // Wait 2 seconds with progress before calling submit API automatically
            setSubmitStep('Finalizing DLR creation...');
            setSubmitProgress(0.7);
            await new Promise((resolve) => setTimeout(resolve, 2000));

            // Automatically call Submit DLR API: POST /api/dlrs/:dlr/submit
            setSubmitStep('Submitting DLR...');
            setSubmitProgress(0.9);
            if (createdDlrId) {
                try {
                    const submitRes = await fetch(`${API_BASE}/api/dlrs/${createdDlrId}/submit`, {
                        method: 'POST',
                        headers: {
                            'Accept': 'application/json',
                            'Content-Type': 'application/json',
                            ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                        },
                    });
                    const submitJson = await submitRes.json().catch(() => ({}));
                    console.log('[DLR] Submit API response:', submitJson);
                } catch (submitErr) {
                    console.warn('[DLR] Submit API call failed:', submitErr);
                }
            }

            setSubmitStep('DLR Submitted Successfully!');
            setSubmitProgress(1.0);
            await new Promise((resolve) => setTimeout(resolve, 500));

            Alert.alert(
                'Submitted \u2713',
                'Daily Labour Report created and submitted successfully.',
                [
                    {
                        text: 'OK',
                        onPress: () => navigation?.navigate?.('Dashboard'),
                    },
                ]
            );
        } catch (err) {
            console.warn('[DLR] Submission error:', err);
            Alert.alert(
                'Submission Failed',
                err.message || 'Something went wrong. Please try again.'
            );
        } finally {
            setSubmitting(false);
            setSubmitStep('');
            setSubmitProgress(0);
        }
    };

    // =====================================================
    // UI
    // =====================================================

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* =================================================
          HEADER
      ================================================= */}

            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerIconLeft}
                    onPress={() => navigation?.goBack?.()}
                    activeOpacity={0.6}
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                    <Ionicons
                        name="chevron-back"
                        size={24}
                        color={colors.textPrimary}
                    />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>DLR Entry</Text>

                <View style={styles.headerIconRight} />
            </View>

            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                {/* =================================================
            REPORT DATE
        ================================================= */}

                <TouchableOpacity
                    style={styles.selectRow}
                    onPress={openDatePicker}
                    activeOpacity={0.7}
                >
                    <Text style={styles.selectLabel}>
                        Report Date:{' '}
                        <Text style={styles.selectValue}>
                            {formatDate(reportDate)}
                        </Text>
                    </Text>

                    <Ionicons
                        name="calendar-outline"
                        size={19}
                        color={colors.blue}
                    />
                </TouchableOpacity>

                {/* =================================================
            CHOOSE TOWER
        ================================================= */}

                <TouchableOpacity
                    style={styles.selectRow}
                    onPress={() => setShowTowerModal(true)}
                    disabled={!loadingTowers && towers.length === 0}
                    activeOpacity={0.7}
                >
                    <Text style={styles.selectLabel} numberOfLines={1}>
                        Choose Tower:{' '}
                        <Text
                            style={[
                                styles.selectValue,
                                !tower && styles.selectPlaceholder,
                            ]}
                        >
                            {tower
                                ? tower.name
                                : loadingTowers
                                    ? 'Loading towers...'
                                    : towers.length === 0
                                        ? 'No towers'
                                        : 'Select a tower'}
                        </Text>
                    </Text>

                    <Ionicons
                        name="chevron-down"
                        size={18}
                        color={colors.textMuted}
                    />
                </TouchableOpacity>

                {/* =================================================
            CONTRACTORS
        ================================================= */}

                {/* EMPTY STATE */}
                {contractors.length === 0 && (
                    <View style={styles.table}>
                        <View style={styles.emptyState}>
                            <Ionicons
                                name="list-outline"
                                size={30}
                                color={colors.textMuted}
                            />

                            <Text style={styles.emptyText}>
                                No entries yet. Tap Add New Contractor to record
                                labour.
                            </Text>
                        </View>
                    </View>
                )}

                {contractors.map((contractor) => (
                    <View key={contractor.id} style={styles.table}>
                        {/* CONTRACTOR NAME */}
                        <View style={styles.contractorHeader}>
                            <TextInput
                                style={styles.contractorInput}
                                value={contractor.name}
                                onChangeText={(value) =>
                                    updateContractorName(contractor.id, value)
                                }
                                placeholder="Contractor name"
                                placeholderTextColor={colors.textMuted}
                                maxLength={100}
                            />

                            <TouchableOpacity
                                style={styles.contractorRemove}
                                onPress={() => removeContractor(contractor.id)}
                                activeOpacity={0.6}
                                hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                            >
                                <Ionicons
                                    name="trash-outline"
                                    size={19}
                                    color="#D64545"
                                />
                            </TouchableOpacity>
                        </View>

                        {/* HEADER ROW */}
                        <View style={styles.tableHeaderRow}>
                            <Text style={[styles.headerCell, styles.colCategory]}>
                                Labour Category
                            </Text>

                            <Text style={[styles.headerCell, styles.colNumber]}>
                                Planned
                            </Text>

                            <Text style={[styles.headerCell, styles.colNumber]}>
                                Actual
                            </Text>

                            <View style={styles.colAction} />
                        </View>

                        {/* DATA ROWS */}
                        {contractor.rows.map((row) => (
                            <View key={row.id} style={styles.tableRow}>
                                {/* CATEGORY DROPDOWN */}
                                <TouchableOpacity
                                    style={[styles.dropdownCell, styles.colCategory]}
                                    onPress={() =>
                                        setCellPicker({
                                            contractorId: contractor.id,
                                            rowId: row.id,
                                        })
                                    }
                                    activeOpacity={0.7}
                                >
                                    <Text
                                        style={[
                                            styles.dropdownText,
                                            !row.category && styles.dropdownPlaceholder,
                                        ]}
                                        numberOfLines={2}
                                    >
                                        {row.category ? row.category.name : 'Select'}
                                    </Text>

                                    <Ionicons
                                        name="chevron-down"
                                        size={13}
                                        color={colors.textMuted}
                                    />
                                </TouchableOpacity>

                                {/* PLANNED */}
                                <View style={styles.colNumber}>
                                    <TextInput
                                        style={styles.numberInput}
                                        value={row.planned}
                                        onChangeText={(value) =>
                                            updateNumber(contractor.id, row.id, 'planned', value)
                                        }
                                        placeholder="0"
                                        placeholderTextColor={colors.textMuted}
                                        keyboardType="number-pad"
                                        maxLength={3}
                                        selectTextOnFocus
                                    />
                                </View>

                                {/* ACTUAL */}
                                <View style={styles.colNumber}>
                                    <TextInput
                                        style={styles.numberInput}
                                        value={row.actual}
                                        onChangeText={(value) =>
                                            updateNumber(contractor.id, row.id, 'actual', value)
                                        }
                                        placeholder="0"
                                        placeholderTextColor={colors.textMuted}
                                        keyboardType="number-pad"
                                        maxLength={3}
                                        selectTextOnFocus
                                    />
                                </View>

                                {/* REMOVE */}
                                <TouchableOpacity
                                    style={styles.colAction}
                                    onPress={() => removeRow(contractor.id, row.id)}
                                    activeOpacity={0.6}
                                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                                >
                                    <Ionicons
                                        name="close-circle-outline"
                                        size={19}
                                        color="#D64545"
                                    />
                                </TouchableOpacity>
                            </View>
                        ))}

                        {/* ADD MORE */}
                        <TouchableOpacity
                            style={styles.addMoreButton}
                            onPress={() => addRow(contractor.id)}
                            activeOpacity={0.7}
                        >
                            <Ionicons name="add" size={18} color={colors.blue} />

                            <Text style={styles.addMoreText}>Add More</Text>
                        </TouchableOpacity>
                    </View>
                ))}

                {/* =================================================
            ADD NEW CONTRACTOR
        ================================================= */}

                <TouchableOpacity
                    style={styles.addButton}
                    onPress={addContractor}
                    activeOpacity={0.7}
                >
                    <Ionicons name="add" size={19} color={colors.blue} />

                    <Text style={styles.addButtonText}>Add New Contractor</Text>
                </TouchableOpacity>

                {/* =================================================
            TOTAL
        ================================================= */}

                {contractors.length > 0 && (
                    <View style={styles.totalRow}>
                        <Text style={[styles.totalLabel, styles.colCategory]}>
                            Total
                        </Text>

                        <Text style={[styles.totalValue, styles.colNumber]}>
                            {totals.planned}
                        </Text>

                        <Text style={[styles.totalValue, styles.colNumber]}>
                            {totals.actual}
                        </Text>

                        <View style={styles.colAction} />
                    </View>
                )}

                {/* =================================================
            COMMENT
        ================================================= */}

                <View style={styles.commentBlock}>
                    <Text style={styles.commentLabel}>Comment</Text>

                    <TextInput
                        style={styles.commentInput}
                        value={comment}
                        onChangeText={setComment}
                        placeholder="Add a note about today's labour, delays or site conditions"
                        placeholderTextColor={colors.textMuted}
                        multiline
                        numberOfLines={4}
                        maxLength={500}
                        textAlignVertical="top"
                    />

                    <Text style={styles.commentCount}>
                        {comment.length}/500
                    </Text>
                </View>

                {/* =================================================
            SUBMIT
        ================================================= */}

                <TouchableOpacity
                    style={[styles.submitButton, submitting && { opacity: 0.7 }]}
                    onPress={handleSubmit}
                    activeOpacity={0.8}
                    disabled={submitting}
                >
                    {submitting ? (
                        <ActivityIndicator color={colors.white} />
                    ) : (
                        <Text style={styles.submitText}>Submit DLR</Text>
                    )}
                </TouchableOpacity>
            </ScrollView>

            {/* Bottom Navigation — shared component */}
            <BottomTabBar
                active="Home"
                onNavigate={(route) => navigation?.navigate?.(route)}
            />

            {/* =====================================================
          DATE PICKER
          Android renders its own dialog, so it is mounted bare.
          iOS gets the calendar inside a bottom sheet.
      ===================================================== */}

            {showDatePicker && Platform.OS === 'android' && (
                <DateTimePicker
                    value={reportDate}
                    mode="date"
                    display="calendar"
                    onChange={onDateChange}
                />
            )}

            {Platform.OS === 'ios' && (
                <Modal
                    visible={showDatePicker}
                    transparent={true}
                    animationType="slide"
                    onRequestClose={() => setShowDatePicker(false)}
                >
                    <View style={styles.sheetOverlay}>
                        <View style={styles.sheet}>
                            <View style={styles.sheetHeader}>
                                <TouchableOpacity
                                    onPress={() => setShowDatePicker(false)}
                                    activeOpacity={0.7}
                                >
                                    <Text style={styles.sheetCancel}>Cancel</Text>
                                </TouchableOpacity>

                                <Text style={styles.sheetTitle}>Report Date</Text>

                                <TouchableOpacity
                                    onPress={confirmDate}
                                    activeOpacity={0.7}
                                >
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

            {/* =====================================================
          TOWER PICKER
      ===================================================== */}

            <ListPickerModal
                visible={showTowerModal}
                title="Choose Tower"
                options={towers}
                selectedId={tower?.id}
                emptyText={loadingTowers ? 'Loading towers...' : 'No towers available.'}
                onSelect={(item) => {
                    setTower(item);
                    setShowTowerModal(false);
                }}
                onClose={() => setShowTowerModal(false)}
            />

            {/* =====================================================
          ROW CELL PICKER (category)
      ===================================================== */}

            <ListPickerModal
                visible={cellPicker !== null}
                title="Select Labour Category"
                options={LABOUR_CATEGORIES}
                selectedId={activeCellSelectedId}
                emptyText="No options available."
                onSelect={selectCellValue}
                onClose={() => setCellPicker(null)}
            />

            {/* Progress overlay modal */}
            <Modal visible={submitting} transparent animationType="fade">
                <View style={styles.progressBackdrop}>
                    <View style={styles.progressCard}>
                        <ActivityIndicator size="large" color={colors.blue} style={{ marginBottom: 16 }} />
                        <Text style={styles.progressTitle}>Processing DLR</Text>
                        <Text style={styles.progressStepText}>{submitStep}</Text>
                        <View style={styles.progressBarBg}>
                            <View style={[styles.progressBarFill, { width: `${Math.round(submitProgress * 100)}%` }]} />
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: colors.white,
    },

    // ===================================================
    // HEADER
    // ===================================================

    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 54,
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    headerIconLeft: {
        width: 32,
        alignItems: 'flex-start',
    },

    headerIconRight: {
        width: 32,
        alignItems: 'flex-end',
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    scrollContent: {
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 32,
    },

    // ===================================================
    // SELECT ROWS (date + tower)
    // ===================================================

    selectRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 46,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 14,
        marginBottom: 12,
    },

    selectLabel: {
        flex: 1,
        fontSize: 13,
        fontWeight: '600',
        color: colors.textSecondary,
        paddingRight: 10,
    },

    selectValue: {
        color: colors.textPrimary,
        fontWeight: '700',
    },

    selectPlaceholder: {
        color: colors.textMuted,
        fontWeight: '600',
    },

    // ===================================================
    // TABLE
    // ===================================================

    table: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        overflow: 'hidden',
        marginTop: 6,
        marginBottom: 6,
    },

    contractorHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    contractorInput: {
        flex: 1,
        height: 42,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        paddingHorizontal: 10,
        paddingVertical: 0,
        fontSize: 13,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    contractorRemove: {
        width: 32,
        alignItems: 'flex-end',
    },

    tableHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.bg,
        paddingVertical: 12,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    headerCell: {
        fontSize: 11,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'center',
    },

    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 58,
        paddingVertical: 8,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    // Column widths
    colCategory: {
        flex: 3,
        marginRight: 8,
    },

    colNumber: {
        flex: 1.3,
        paddingHorizontal: 2,
    },

    colAction: {
        width: 24,
        alignItems: 'center',
    },

    // ===================================================
    // ROW CELLS
    // ===================================================

    dropdownCell: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        paddingHorizontal: 7,
        paddingVertical: 7,
        minHeight: 40,
    },

    dropdownText: {
        flex: 1,
        fontSize: 11,
        lineHeight: 15,
        color: colors.textPrimary,
        paddingRight: 3,
    },

    dropdownPlaceholder: {
        color: colors.textMuted,
    },

    numberInput: {
        height: 40,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 6,
        textAlign: 'center',
        fontSize: 13,
        fontWeight: '600',
        color: colors.textPrimary,
        paddingVertical: 0,
    },

    // ===================================================
    // EMPTY STATE
    // ===================================================

    emptyState: {
        alignItems: 'center',
        paddingVertical: 34,
        paddingHorizontal: 30,
    },

    emptyText: {
        marginTop: 10,
        fontSize: 12.5,
        lineHeight: 19,
        color: colors.textSecondary,
        textAlign: 'center',
    },

    // ===================================================
    // TOTAL ROW
    // ===================================================

    totalRow: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 52,
        paddingHorizontal: 8,
        marginTop: 14,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        backgroundColor: colors.bg,
    },

    totalLabel: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    totalValue: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.blue,
        textAlign: 'center',
    },

    // ===================================================
    // ADD MORE + ADD NEW CONTRACTOR
    // ===================================================

    addMoreButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 44,
    },

    addMoreText: {
        marginLeft: 4,
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
    },

    addButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 46,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: colors.blue,
        borderStyle: 'dashed',
        marginTop: 14,
    },

    addButtonText: {
        marginLeft: 6,
        fontSize: 14,
        fontWeight: '700',
        color: colors.blue,
    },

    // ===================================================
    // COMMENT
    // ===================================================

    commentBlock: {
        marginTop: 20,
    },

    commentLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        marginBottom: 8,
    },

    commentInput: {
        minHeight: 100,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 12,
        fontSize: 13,
        lineHeight: 19,
        color: colors.textPrimary,
        backgroundColor: colors.white,
    },

    commentCount: {
        alignSelf: 'flex-end',
        marginTop: 6,
        fontSize: 11,
        color: colors.textMuted,
    },

    // ===================================================
    // SUBMIT
    // ===================================================

    submitButton: {
        height: 50,
        borderRadius: 8,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 20,
    },

    submitText: {
        color: colors.white,
        fontSize: 15,
        fontWeight: '700',
    },

    // ===================================================
    // iOS DATE SHEET
    // ===================================================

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

    // ===================================================
    // LIST PICKER MODAL
    // ===================================================

    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 24,
    },

    listModal: {
        width: '100%',
        maxWidth: 420,
        maxHeight: '70%',
        backgroundColor: colors.white,
        borderRadius: 16,
        paddingHorizontal: 18,
        paddingBottom: 10,

        elevation: 10,

        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 8,
        },
        shadowOpacity: 0.25,
        shadowRadius: 20,
    },

    listHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    listTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    listEmpty: {
        fontSize: 14,
        color: colors.textSecondary,
        textAlign: 'center',
        paddingVertical: 28,
    },

    listItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 15,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    listItemText: {
        flex: 1,
        fontSize: 14,
        color: colors.textPrimary,
        paddingRight: 10,
    },

    listItemTextActive: {
        fontWeight: '700',
        color: colors.blue,
    },

    /* Progress modal */
    progressBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
    },
    progressCard: {
        width: '100%',
        maxWidth: 380,
        backgroundColor: colors.white,
        borderRadius: 16,
        padding: 24,
        alignItems: 'center',
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.2,
        shadowRadius: 10,
    },
    progressTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.textPrimary,
        marginBottom: 6,
    },
    progressStepText: {
        fontSize: 13.5,
        color: colors.textSecondary,
        marginBottom: 16,
        textAlign: 'center',
    },
    progressBarBg: {
        width: '100%',
        height: 6,
        backgroundColor: colors.border,
        borderRadius: 3,
        overflow: 'hidden',
    },
    progressBarFill: {
        height: '100%',
        backgroundColor: colors.blue,
        borderRadius: 3,
    },
});