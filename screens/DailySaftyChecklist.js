import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Modal,
    Pressable,
    Platform,
    Alert,
    StatusBar,
    ActivityIndicator,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';

import { BASE_URL } from '../config';

// Navy used for the status bar and header (matches My Tasks screen).
const HEADER_BG = '#0E2A5C';

// Fallback towers if API is offline
const INITIAL_TOWERS = [
    { id: '1', name: 'Tower A', meta: 'Residential – 24 floors' },
    { id: '2', name: 'Tower B', meta: 'Residential – 18 floors' },
    { id: '3', name: 'Tower C', meta: 'Commercial – 12 floors' },
];

const CHECKLIST_ITEMS = [
    { id: 1, title: 'Was the Tool Box Talk conducted before work started?' },
    { id: 2, title: 'Did every worker on shift attend and sign the Tool Box Talk register?' },
    { id: 3, title: "Is a valid work permit available for today's activities?" },
    { id: 4, title: 'Is hot work (welding / cutting) being done without a hot work permit?' },
    { id: 5, title: 'Are all workers wearing helmets with chin straps fastened?' },
    { id: 6, title: 'Are all workers wearing safety shoes and reflective jackets?' },
    { id: 7, title: 'Are full-body harnesses worn and anchored for all work at height?' },
    { id: 8, title: 'Are welders using face shields and leather gloves?' },
    { id: 9, title: 'Are safety screens / edge protection intact on all working floors?' },
    { id: 10, title: 'Are lift shafts and floor openings covered or barricaded?' },
    { id: 11, title: 'Are loose materials or debris lying at the slab edge?' },
    { id: 12, title: 'Is anyone working at height without a lifeline?' },
    { id: 13, title: 'Are hydraulic units free of visible oil leaks?' },
    { id: 14, title: 'Were the hoist / crane and lifting tackle inspected today?' },
    { id: 15, title: 'Are electrical cables damaged, joined with tape or lying in water?' },
    { id: 16, title: 'Is the concrete pump in use today with its outriggers fully deployed?' },
    { id: 17, title: 'Are access routes and staircases clear of obstruction?' },
    { id: 18, title: 'Is adequate lighting provided in all working areas?' },
    { id: 19, title: 'Were any unsafe acts or conditions left uncorrected at shift start?' },
    { id: 20, title: 'Is the first-aid kit stocked and accessible on site?' },
    { id: 21, title: 'Are fire extinguishers in place, charged and within their service date?' },
    { id: 22, title: 'Are emergency contact numbers displayed at the site office?' },
    { id: 23, title: 'Was a mock drill scheduled for today carried out?' },
];

// How many rows to show before "View All Items".
const PREVIEW_COUNT = 5;

const ANSWERS = ['yes', 'no', 'na'];

const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const formatDate = (date) =>
    `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

const appendFileToFormData = (formData, key, fileVal, fallbackName) => {
    if (!fileVal || !fileVal.uri) return;
    const uri = String(fileVal.uri).trim();
    formData.append(key, {
        uri: uri,
        name: fileVal.name || fallbackName,
        type: fileVal.mimeType || 'image/jpeg',
    });
};

const sendFormDataViaXHR = (url, formData, token, tokenType) => {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        if (token) {
            xhr.setRequestHeader('Authorization', `${tokenType} ${token}`);
        }
        xhr.setRequestHeader('Accept', 'application/json');

        xhr.onload = () => {
            let json = {};
            try {
                json = JSON.parse(xhr.responseText);
            } catch (e) {
                json = { message: xhr.responseText || 'Server returned invalid response' };
            }
            resolve({
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                json: () => Promise.resolve(json),
            });
        };

        xhr.onerror = () => reject(new Error('Network request failed'));
        xhr.ontimeout = () => reject(new Error('Network request timed out'));

        xhr.send(formData);
    });
};

/* --------------------------------------------------
   MAIN COMPONENT
-------------------------------------------------- */

import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import { getPrimaryRole, ROLES, normalizeRole } from '../auth/roles';

export default function DailySaftyChecklist({ navigation, route }) {
    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    // =====================================================
    // TOWER SELECTION
    // =====================================================

    const [towers, setTowers] = useState(INITIAL_TOWERS);
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [selectedTower, setSelectedTower] = useState(null);
    const [showTowerModal, setShowTowerModal] = useState(false);

    // FETCH TOWERS API (GET /api/towers?per_page=100)
    const fetchTowers = useCallback(async () => {
        setLoadingTowers(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            const selProj = await getSelectedProject(route?.params);
            const projId = selProj?.id;

            const url = projId ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100` : `${BASE_URL}/api/towers?per_page=100`;
            const res = await fetch(url, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();
            if (res.ok && json?.success !== false) {
                const list = json?.data?.items ?? json?.data ?? [];
                if (Array.isArray(list) && list.length > 0) {
                    const filtered = filterTowersByProject(list, projId);
                    setTowers(filtered.map((t) => ({
                        id: t.id,
                        name: t.name || t.tower_name || `Tower ${t.id}`,
                        meta: t.meta || t.description || `Tower ID: ${t.id}`,
                    })));
                }
            }
        } catch (err) {
            console.warn('[DailySaftyChecklist] Fetch towers error:', err);
        } finally {
            setLoadingTowers(false);
        }
    }, [route?.params]);

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    useEffect(() => {
        const paramTower = route?.params?.tower ?? route?.params?.selectedTower;
        if (paramTower && paramTower.id !== 'ALL') {
            setSelectedTower(paramTower);
        }
    }, [route?.params]);

    const handleSelectTower = (tower) => {
        setSelectedTower(tower);
        setShowTowerModal(false);
    };

    const [checkDate, setCheckDate] = useState(new Date());
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [tempDate, setTempDate] = useState(new Date());

    // { [itemId]: 'yes' | 'no' | 'na' }
    const [answers, setAnswers] = useState({});
    const [remarks, setRemarks] = useState('');

    // Turns on after a failed submit, so unanswered rows are highlighted.
    const [showErrors, setShowErrors] = useState(false);
    const [showAll, setShowAll] = useState(false);

    const [tbtFile, setTbtFile] = useState(null);
    const [permitFile, setPermitFile] = useState(null);

    const [submitting, setSubmitting] = useState(false);
    const [submissionId, setSubmissionId] = useState(null);

    const visibleItems = showAll
        ? CHECKLIST_ITEMS
        : CHECKLIST_ITEMS.slice(0, PREVIEW_COUNT);

    const answeredCount = CHECKLIST_ITEMS.filter(
        (item) => !!answers[item.id]
    ).length;

    /* ----------------------------------------------
       DATE PICKER
    ---------------------------------------------- */

    const openDatePicker = () => {
        setTempDate(checkDate);
        setShowDatePicker(true);
    };

    const onDateChange = (event, selectedDate) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);

            if (event.type === 'set' && selectedDate) {
                setCheckDate(selectedDate);
            }
            return;
        }

        if (selectedDate) {
            setTempDate(selectedDate);
        }
    };

    const confirmDate = () => {
        setCheckDate(tempDate);
        setShowDatePicker(false);
    };

    /* ----------------------------------------------
       ANSWERS
    ---------------------------------------------- */

    const setAnswer = (itemId, value) => {
        setAnswers((current) => ({
            ...current,
            [itemId]: value,
        }));
    };

    /* ----------------------------------------------
       FILE UPLOADS & REMOVAL
    ---------------------------------------------- */

    // TBT and work permit must be photographed on site: no gallery, no PDF
    const capturePhoto = async (setFile, namePrefix) => {
        try {
            const { granted } = await ImagePicker.requestCameraPermissionsAsync();
            if (!granted) {
                Alert.alert('Camera access needed', 'Allow camera access in Settings to capture photos.');
                return;
            }

            const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                quality: 0.7,
            });

            if (result.canceled) return;

            const asset = result.assets?.[0];

            if (asset && asset.uri) {
                // Check size (Max 15MB warning)
                if (asset.fileSize && asset.fileSize > 15 * 1024 * 1024) {
                    Alert.alert('Photo Too Large', 'Please take a photo smaller than 15 MB.');
                    return;
                }

                setFile({
                    name: `${namePrefix}_${Date.now()}.jpg`,
                    uri: String(asset.uri),
                    mimeType: 'image/jpeg',
                    size: asset.fileSize || 0,
                });
            }
        } catch (error) {
            console.error('[capturePhoto] Error:', error);
            Alert.alert(
                'Camera Failed',
                'The photo could not be captured. Please try again.'
            );
        }
    };

    // DELETE REMOVE DOCUMENT API (DELETE /api/safety-checklist-submissions/:id/documents/:document)
    const handleClearDocument = async (docType, setFileState) => {
        if (submissionId) {
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
                const res = await fetch(
                    `${BASE_URL}/api/safety-checklist-submissions/${submissionId}/documents/${docType}`,
                    {
                        method: 'DELETE',
                        headers: {
                            Accept: 'application/json',
                            Authorization: `${tokenType} ${token}`,
                        },
                    }
                );
                const json = await res.json();
                if (!res.ok || json?.success === false) {
                    Alert.alert('Error', json?.message ?? `Failed to remove ${docType} document.`);
                    return;
                }
            } catch (err) {
                console.warn('[handleClearDocument] Error:', err);
            }
        }
        setFileState(null);
    };

    /* ----------------------------------------------
       POST CREATE SUBMISSION (POST /api/safety-checklist-submissions)
    ---------------------------------------------- */

    const handleSubmit = async () => {
        // Enforce role restriction: PC and PMO never submit safety checklist
        try {
            const rawUser = await SecureStore.getItemAsync('auth_user');
            const user = rawUser ? JSON.parse(rawUser) : null;
            const effectiveUser = user || route?.params?.user;
            const role = getPrimaryRole(effectiveUser) || normalizeRole(effectiveUser?.roles?.[0]) || normalizeRole(effectiveUser?.role);
            const rawFirstRole = String(effectiveUser?.roles?.[0] ?? effectiveUser?.role ?? '').toLowerCase().trim();

            const isPcOrPmo =
                role === ROLES.PC ||
                role === ROLES.PMO ||
                ['pc', 'project_coordinator', 'project-coordinator', 'project coordinator', 'pmo', 'pmo_head', 'pmo-head', 'pmo head'].includes(rawFirstRole);

            if (isPcOrPmo) {
                Alert.alert('Permission Denied', 'PC and PMO roles are not authorized to submit safety checklists.');
                return;
            }
        } catch (_) {}

        if (!selectedTower) {
            setShowErrors(true);
            Alert.alert('Required', 'Please select a tower.');
            return;
        }

        const unanswered = CHECKLIST_ITEMS.filter(
            (item) => !answers[item.id]
        );

        if (unanswered.length > 0) {
            setShowErrors(true);
            setShowAll(true);

            const numbers = unanswered.map((item) => item.id).join(', ');

            Alert.alert(
                'Incomplete Checklist',
                `Please answer all ${CHECKLIST_ITEMS.length} items before submitting.\n\n` +
                `${unanswered.length} remaining: item ${numbers}`
            );
            return;
        }

        if (!tbtFile) {
            setShowErrors(true);
            Alert.alert('Required', 'Please take a photo of the TBT.');
            return;
        }

        if (!permitFile) {
            setShowErrors(true);
            Alert.alert('Required', 'Please take a photo of the work permit.');
            return;
        }

        setSubmitting(true);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const formData = new FormData();
            formData.append('tower_id', String(selectedTower.id));
            formData.append('date', String(checkDate.toISOString().split('T')[0]));

            if (remarks && remarks.trim()) {
                formData.append('remarks', String(remarks.trim()));
            }

            // Append answers[1], answers[2], etc.
            Object.keys(answers).forEach((itemId) => {
                if (answers[itemId]) {
                    formData.append(`answers[${itemId}]`, String(answers[itemId]));
                }
            });

            // TBT file attachment via Blob helper
            await appendFileToFormData(formData, 'tbt', tbtFile, 'tbt_photo.jpg');

            // Work permit attachment via Blob helper
            await appendFileToFormData(formData, 'work_permit', permitFile, 'work_permit_photo.jpg');

            const res = await sendFormDataViaXHR(
                `${BASE_URL}/api/safety-checklist-submissions`,
                formData,
                token,
                tokenType
            );

            const json = await res.json();

            if (!res.ok || json?.success === false) {
                Alert.alert('Submission Failed', json?.message ?? 'Failed to submit safety checklist.');
                return;
            }

            if (json?.data?.id) {
                setSubmissionId(json.data.id);
            }

            Alert.alert(
                'Checklist Submitted',
                json?.message ?? 'The daily safety checklist has been submitted successfully.',
                [
                    {
                        text: 'View Submissions',
                        onPress: async () => {
                            // Replace the form so Back doesn't return to a filled-in,
                            // already-submitted checklist. Pass the project and tower
                            // so the new submission is visible straight away.
                            const project = await getSelectedProject(route?.params);
                            navigation?.replace?.('SafetyChecklistListPage', {
                                project: project?.raw ?? project ?? undefined,
                                tower: selectedTower ?? undefined,
                            });
                        },
                    },
                    {
                        text: 'Done',
                        style: 'cancel',
                        onPress: () => {
                            if (navigation?.canGoBack?.()) {
                                navigation.goBack();
                            } else {
                                navigation?.navigate?.('Dashboard');
                            }
                        },
                    },
                ]
            );
        } catch (err) {
            console.error('[handleSubmit] Error:', err);
            Alert.alert('Error', err?.message ?? 'Network request failed.');
        } finally {
            setSubmitting(false);
        }
    };

    /* ----------------------------------------------
       UI
    ---------------------------------------------- */

    return (
        <SafeAreaView
            style={styles.safe}
            edges={['top', 'left', 'right']}
        >
            <StatusBar
                barStyle="light-content"
                backgroundColor={HEADER_BG}
            />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons
                        name="chevron-back"
                        size={26}
                        color={colors.white}
                    />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>
                    Daily Safety Checklist
                </Text>

                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => navigation?.navigate?.('SafetyChecklistListPage')}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons
                        name="list"
                        size={22}
                        color={colors.white}
                    />
                </TouchableOpacity>
            </View>

            <ScrollView
                style={styles.scroll}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.scrollContent, { paddingBottom: 36 + insets.bottom }]}
                keyboardShouldPersistTaps="handled"
            >
                {/* Tower */}
                <TouchableOpacity
                    style={[
                        styles.dropdownRow,
                        showErrors && !selectedTower && styles.uploadBoxError,
                    ]}
                    activeOpacity={0.7}
                    disabled={!loadingTowers && towers.length === 0}
                    onPress={() => setShowTowerModal(true)}
                >
                    <Text style={styles.dateLabel}>
                        Tower
                    </Text>

                    <View style={styles.dateValueWrap}>
                        <Text
                            style={[
                                styles.dateValue,
                                !selectedTower && styles.uploadPlaceholder,
                            ]}
                            numberOfLines={1}
                        >
                            {selectedTower
                                ? selectedTower.name
                                : loadingTowers
                                    ? 'Loading towers...'
                                    : towers.length === 0
                                        ? 'No towers'
                                        : 'Select tower'}
                        </Text>

                        <Ionicons
                            name="chevron-down"
                            size={17}
                            color={colors.textMuted}
                        />
                    </View>
                </TouchableOpacity>

                {/* Checkup Date */}
                <TouchableOpacity
                    style={styles.dateRow}
                    activeOpacity={0.7}
                    onPress={openDatePicker}
                >
                    <Text style={styles.dateLabel}>
                        Checkup Date
                    </Text>

                    <View style={styles.dateValueWrap}>
                        <Text style={styles.dateValue}>
                            {formatDate(checkDate)}
                        </Text>

                        <Ionicons
                            name="chevron-down"
                            size={17}
                            color={colors.textMuted}
                        />
                    </View>
                </TouchableOpacity>

                {/* Checklist */}
                <View style={styles.sectionLabelRow}>
                    <Text style={styles.sectionLabel}>
                        Checklist Items
                    </Text>

                    <Text
                        style={[
                            styles.progressText,
                            answeredCount === CHECKLIST_ITEMS.length &&
                            styles.progressTextDone,
                        ]}
                    >
                        {answeredCount}/{CHECKLIST_ITEMS.length} answered
                    </Text>
                </View>

                <View style={styles.table}>
                    {/* Column headings */}
                    <View style={styles.tableHeaderRow}>
                        <Text style={[styles.headerCell, styles.colIndex]}>
                            #
                        </Text>

                        <Text style={[styles.headerCell, styles.colItem]}>
                            Item
                        </Text>

                        <Text style={[styles.headerCell, styles.colAnswer]}>
                            Yes
                        </Text>

                        <Text style={[styles.headerCell, styles.colAnswer]}>
                            No
                        </Text>

                        <Text style={[styles.headerCell, styles.colAnswer]}>
                            N/A
                        </Text>
                    </View>

                    {/* Rows */}
                    {visibleItems.map((item, index) => {
                        const missing = showErrors && !answers[item.id];

                        return (
                            <View
                                key={item.id}
                                style={[
                                    styles.tableRow,
                                    index === visibleItems.length - 1 &&
                                    styles.tableRowLast,
                                    missing && styles.tableRowError,
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.indexText,
                                        styles.colIndex,
                                        missing && styles.errorTextColor,
                                    ]}
                                >
                                    {item.id}
                                </Text>

                                <Text style={[styles.itemText, styles.colItem]}>
                                    {item.title}
                                </Text>

                                {ANSWERS.map((value) => {
                                    const selected = answers[item.id] === value;

                                    return (
                                        <TouchableOpacity
                                            key={value}
                                            style={styles.colAnswer}
                                            activeOpacity={0.7}
                                            onPress={() =>
                                                setAnswer(item.id, value)
                                            }
                                            hitSlop={{
                                                top: 8,
                                                bottom: 8,
                                                left: 4,
                                                right: 4,
                                            }}
                                        >
                                            <View
                                                style={[
                                                    styles.radio,
                                                    missing && styles.radioError,
                                                    selected && styles.radioSelected,
                                                ]}
                                            >
                                                {selected && (
                                                    <Ionicons
                                                        name="checkmark"
                                                        size={13}
                                                        color={colors.white}
                                                    />
                                                )}
                                            </View>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        );
                    })}
                </View>

                {showErrors && answeredCount < CHECKLIST_ITEMS.length && (
                    <Text style={styles.errorText}>
                        Answer every item (Yes, No or N/A) before submitting.
                    </Text>
                )}

                {/* Expand / collapse */}
                <TouchableOpacity
                    style={styles.viewAllWrap}
                    activeOpacity={0.7}
                    onPress={() => setShowAll((current) => !current)}
                >
                    <Text style={styles.viewAllText}>
                        {showAll
                            ? 'Show Fewer Items'
                            : `View All Items (Total ${CHECKLIST_ITEMS.length})`}
                    </Text>
                </TouchableOpacity>

                {/* Remarks */}
                <View style={styles.uploadBlock}>
                    <Text style={styles.uploadLabel}>
                        Remarks (Optional)
                    </Text>

                    <View style={styles.remarksBox}>
                        <TextInput
                            value={remarks}
                            onChangeText={setRemarks}
                            placeholder="Add safety remarks or notes..."
                            placeholderTextColor={colors.textMuted}
                            multiline
                            numberOfLines={3}
                            textAlignVertical="top"
                            style={styles.remarksInput}
                        />
                    </View>
                </View>

                {/* Uploads */}
                <UploadField
                    label="TBT Photo"
                    file={tbtFile}
                    error={showErrors && !tbtFile}
                    onPick={() => capturePhoto(setTbtFile, 'tbt')}
                    onClear={() => handleClearDocument('tbt', setTbtFile)}
                />

                <UploadField
                    label="Work Permit Photo"
                    file={permitFile}
                    error={showErrors && !permitFile}
                    onPick={() => capturePhoto(setPermitFile, 'work_permit')}
                    onClear={() => handleClearDocument('work_permit', setPermitFile)}
                />

                {/* Submit */}
                <TouchableOpacity
                    style={[styles.submitButton, submitting && { opacity: 0.7 }]}
                    activeOpacity={0.85}
                    onPress={handleSubmit}
                    disabled={submitting}
                >
                    {submitting ? (
                        <ActivityIndicator size="small" color={colors.white} />
                    ) : (
                        <Text style={styles.submitText}>
                            Submit Checklist
                        </Text>
                    )}
                </TouchableOpacity>
            </ScrollView>

            {/* ----------------------------------------------
                TOWER SELECTION POPUP
            ---------------------------------------------- */}

            <Modal
                visible={showTowerModal}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setShowTowerModal(false)}
            >
                <Pressable
                    style={styles.sheetOverlay}
                    onPress={() => setShowTowerModal(false)}
                >
                    <Pressable
                        style={styles.towerSheet}
                        onPress={() => { }}
                    >
                        <View style={styles.sheetHeader}>
                            <Text style={styles.sheetTitle}>
                                Select Tower
                            </Text>

                            <TouchableOpacity
                                onPress={() => setShowTowerModal(false)}
                                activeOpacity={0.7}
                                hitSlop={{
                                    top: 10,
                                    bottom: 10,
                                    left: 10,
                                    right: 10,
                                }}
                            >
                                <Ionicons
                                    name="close"
                                    size={22}
                                    color={colors.textSecondary}
                                />
                            </TouchableOpacity>
                        </View>

                        <ScrollView
                            style={styles.towerList}
                            showsVerticalScrollIndicator={false}
                        >
                            {loadingTowers ? (
                                <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                                    <ActivityIndicator size="small" color={colors.blue} />
                                </View>
                            ) : (
                                towers.map((tower) => {
                                    const isSelected =
                                        String(tower.id) === String(selectedTower?.id);

                                    return (
                                        <TouchableOpacity
                                            key={tower.id}
                                            style={[
                                                styles.towerRow,
                                                isSelected &&
                                                styles.towerRowSelected,
                                            ]}
                                            activeOpacity={0.7}
                                            onPress={() =>
                                                handleSelectTower(tower)
                                            }
                                        >
                                            <View style={styles.towerTextWrap}>
                                                <Text
                                                    style={[
                                                        styles.towerName,
                                                        isSelected && {
                                                            color: colors.blue,
                                                        },
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {tower.name}
                                                </Text>

                                                {!!tower.meta && (
                                                    <Text
                                                        style={styles.towerMeta}
                                                        numberOfLines={1}
                                                    >
                                                        {tower.meta}
                                                    </Text>
                                                )}
                                            </View>

                                            <Ionicons
                                                name={
                                                    isSelected
                                                        ? 'radio-button-on'
                                                        : 'radio-button-off'
                                                }
                                                size={20}
                                                color={
                                                    isSelected
                                                        ? colors.blue
                                                        : colors.textMuted
                                                }
                                            />
                                        </TouchableOpacity>
                                    );
                                })
                            )}
                        </ScrollView>
                    </Pressable>
                </Pressable>
            </Modal>

            {/* ----------------------------------------------
                DATE PICKER
            ---------------------------------------------- */}

            {showDatePicker && Platform.OS === 'android' && (
                <DateTimePicker
                    value={checkDate}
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
                                    <Text style={styles.sheetCancel}>
                                        Cancel
                                    </Text>
                                </TouchableOpacity>

                                <Text style={styles.sheetTitle}>
                                    Checkup Date
                                </Text>

                                <TouchableOpacity
                                    onPress={confirmDate}
                                    activeOpacity={0.7}
                                >
                                    <Text style={styles.sheetDone}>
                                        Done
                                    </Text>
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

/* --------------------------------------------------
   Upload Field
-------------------------------------------------- */

function UploadField({ label, file, error, onPick, onClear }) {
    return (
        <View style={styles.uploadBlock}>
            <Text style={styles.uploadLabel}>
                {label}{' '}
                <Text style={styles.required}>*</Text>
            </Text>

            <TouchableOpacity
                style={[styles.uploadBox, error && styles.uploadBoxError]}
                activeOpacity={0.7}
                onPress={onPick}
            >
                <Ionicons
                    name={
                        file
                            ? 'image-outline'
                            : 'camera-outline'
                    }
                    size={18}
                    color={file ? colors.blue : colors.textMuted}
                />

                <Text
                    style={[
                        styles.uploadText,
                        !file && styles.uploadPlaceholder,
                    ]}
                    numberOfLines={1}
                >
                    {file ? file.name : 'Tap to take a photo'}
                </Text>

                {file && (
                    <TouchableOpacity
                        activeOpacity={0.7}
                        onPress={onClear}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <Ionicons
                            name="close"
                            size={18}
                            color={colors.textSecondary}
                        />
                    </TouchableOpacity>
                )}
            </TouchableOpacity>
        </View>
    );
}

const ERROR_RED = colors.red ?? '#DC2626';

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: HEADER_BG,
    },

    scroll: {
        flex: 1,
        backgroundColor: colors.white,
    },

    scrollContent: {
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 36,
    },

    /* Header */
    header: {
        height: 60,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        backgroundColor: HEADER_BG,
    },

    headerButton: {
        width: 36,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 19,
        fontWeight: '700',
        color: colors.white,
    },

    /* Tower dropdown */
    dropdownRow: {
        height: 46,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 13,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },

    /* Checkup Date */
    dateRow: {
        height: 46,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 13,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    dateLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    dateValueWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        flexShrink: 1,
    },

    dateValue: {
        fontSize: 13.5,
        fontWeight: '700',
        color: colors.textPrimary,
        flexShrink: 1,
    },

    /* Section label */
    sectionLabelRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        marginTop: 18,
        marginBottom: 10,
    },

    sectionLabel: {
        fontSize: 13.5,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    progressText: {
        fontSize: 12,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    progressTextDone: {
        color: colors.green,
    },

    /* Table */
    table: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        overflow: 'hidden',
    },

    tableHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 8,
        backgroundColor: colors.bg,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    headerCell: {
        fontSize: 11.5,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'center',
    },

    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 54,
        paddingVertical: 10,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    tableRowLast: {
        borderBottomWidth: 0,
    },

    tableRowError: {
        backgroundColor: colors.redBg ?? '#FEF2F2',
    },

    colIndex: {
        width: 22,
        textAlign: 'center',
    },

    colItem: {
        flex: 1,
        paddingHorizontal: 8,
    },

    colAnswer: {
        width: 46,
        alignItems: 'center',
    },

    indexText: {
        fontSize: 12,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    itemText: {
        fontSize: 12,
        lineHeight: 17,
        color: colors.textPrimary,
    },

    errorTextColor: {
        color: ERROR_RED,
        fontWeight: '800',
    },

    errorText: {
        marginTop: 8,
        fontSize: 12,
        color: ERROR_RED,
    },

    /* Radios */
    radio: {
        width: 19,
        height: 19,
        borderRadius: 10,
        borderWidth: 1.5,
        borderColor: '#AEB5C0',
        alignItems: 'center',
        justifyContent: 'center',
    },

    radioError: {
        borderColor: ERROR_RED,
    },

    radioSelected: {
        backgroundColor: colors.green,
        borderColor: colors.green,
    },

    /* View all */
    viewAllWrap: {
        paddingVertical: 12,
    },

    viewAllText: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
    },

    /* Uploads & Remarks */
    uploadBlock: {
        marginTop: 8,
    },

    remarksBox: {
        minHeight: 80,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 14,
        backgroundColor: colors.white,
    },

    remarksInput: {
        flex: 1,
        fontSize: 13,
        lineHeight: 18,
        color: colors.textPrimary,
        paddingVertical: 0,
    },

    uploadLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        marginBottom: 8,
    },

    required: {
        color: colors.red,
        fontWeight: '700',
    },

    uploadBox: {
        minHeight: 46,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 14,
    },

    uploadBoxError: {
        borderColor: ERROR_RED,
    },

    uploadText: {
        flex: 1,
        fontSize: 13,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    uploadPlaceholder: {
        fontWeight: '500',
        color: colors.textMuted,
    },

    /* Submit */
    submitButton: {
        height: 50,
        borderRadius: 8,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 12,
    },

    submitText: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },

    /* Shared bottom sheet */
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

    /* Tower sheet */
    towerSheet: {
        backgroundColor: colors.white,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingBottom: 24,
        maxHeight: '70%',
    },

    towerList: {
        paddingHorizontal: 18,
    },

    towerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 12,
        borderRadius: 10,
        marginTop: 8,
        borderWidth: 1,
        borderColor: colors.border,
    },

    towerRowSelected: {
        borderColor: colors.blue,
        backgroundColor: colors.blueLight,
    },

    towerTextWrap: {
        flex: 1,
        marginRight: 10,
    },

    towerName: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    towerMeta: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 2,
    },
});