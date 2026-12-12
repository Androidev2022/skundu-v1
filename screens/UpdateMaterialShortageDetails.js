/**
 * UpdateMaterialShortageDetails.js
 *
 * Screen for updating material shortage details via:
 *   PUT /api/material-shortages/{id}
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    KeyboardAvoidingView,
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
import { Feather as Icon } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';

import BottomTabBar from '../components/BottomTabBar';
import { getPrimaryRole, ROLES } from '../auth/roles';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

/* ------------------------------------------------------------------ */
/* Config                                                              */
/* ------------------------------------------------------------------ */

import { BASE_URL } from '../config';

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

const COLORS = {
    primary: '#1D4ED8',
    primarySoft: '#EEF3FF',
    screen: '#FFFFFF',
    card: '#FFFFFF',
    border: '#DFE3E8',
    chip: '#F1F2F4',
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
const MAX_REMARKS = 250;

/* ------------------------------------------------------------------ */
/* Options — IDs match API accepted values                            */
/* ------------------------------------------------------------------ */

const CATEGORIES = [
    { id: 'hydraulic', label: 'Hydraulic' },
    { id: 'mechanical', label: 'Mechanical' },
    { id: 'electrical', label: 'Electrical' },
    { id: 'construction', label: 'Construction' },
    { id: 'tools_accessories', label: 'Tools & Accessories' },
    { id: 'others', label: 'Others' },
];

const UNITS = [
    { id: 'nos', label: 'Nos' },
    { id: 'mtr', label: 'Mtr' },
    { id: 'kg', label: 'Kg' },
    { id: 'bags', label: 'Bags' },
    { id: 'ltr', label: 'Ltr' },
    { id: 'sqm', label: 'Sqm' },
];

const REASONS = [
    { id: 'delayed_supply_from_vendor', label: 'Delayed supply from vendor' },
    { id: 'quality_issue_from_vendor', label: 'Quality issue from vendor' },
    { id: 'transportation_delay', label: 'Transportation delay' },
    { id: 'higher_consumption_on_site', label: 'Higher consumption on site' },
    { id: 'scope_change_additional_requirement', label: 'Scope change / Additional requirement' },
    { id: 'incorrect_estimation_in_planning', label: 'Incorrect estimation in planning' },
    { id: 'other', label: 'Other' },
];

/* ------------------------------------------------------------------ */
/* Helpers for multipart form data                                    */
/* ------------------------------------------------------------------ */

const safeAppendFileToFormData = (formData, key, file) => {
    if (!file || !file.uri) return;
    const uri = String(file.uri);
    let name = file.name || file.fileName || '';
    const type = file.mimeType || file.type || (file.kind === 'photo' ? 'image/jpeg' : 'application/octet-stream');

    if (!name) {
        const parts = uri.split('/');
        const last = parts[parts.length - 1];
        name = last && last.includes('.') ? last.split('?')[0] : `file_${Date.now()}`;
    }

    formData.append(key, {
        uri: Platform.OS === 'android' ? uri : uri.replace('file://', ''),
        type,
        name,
    });
};

/* ------------------------------------------------------------------ */
/* UI Pieces                                                           */
/* ------------------------------------------------------------------ */

const Label = ({ text, required, hint }) => (
    <Text style={styles.label}>
        {text}
        {required ? <Text style={styles.req}> *</Text> : null}
        {hint ? <Text style={styles.hint}> ({hint})</Text> : null}
    </Text>
);

const Select = ({ value, placeholder, error, onPress }) => (
    <TouchableOpacity
        activeOpacity={0.8}
        onPress={onPress}
        style={[styles.control, styles.controlRow, !!error && styles.controlError]}>
        <Text style={[styles.controlText, !value && styles.placeholder]} numberOfLines={1}>
            {value || placeholder}
        </Text>
        <Icon name="chevron-down" size={18} color={COLORS.text} />
    </TouchableOpacity>
);

const PickerModal = ({
    visible,
    title,
    options,
    selectedId,
    onSelect,
    onClose,
}) => (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
                <Text style={styles.sheetTitle}>{title}</Text>
                <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Icon name="x" size={20} color={COLORS.muted} />
                </TouchableOpacity>
            </View>

            <FlatList
                data={options}
                keyExtractor={(item, index) => item.id ? String(item.id) : String(index)}
                renderItem={({ item }) => {
                    const selected = String(selectedId) === String(item.id);
                    return (
                        <TouchableOpacity
                            style={styles.option}
                            activeOpacity={0.7}
                            onPress={() => {
                                onSelect(item);
                                onClose();
                            }}>
                            <Text style={[styles.optionText, selected && styles.optionTextActive]}>
                                {item.label || item.name}
                            </Text>
                            {selected && <Icon name="check" size={17} color={COLORS.primary} />}
                        </TouchableOpacity>
                    );
                }}
            />
        </View>
    </Modal>
);

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

const UpdateMaterialShortageDetails = ({ navigation, route }) => {
    const rawShortage = route?.params?.shortage ?? route?.params?.data ?? {};
    const shortageId = route?.params?.id ?? rawShortage?.id ?? rawShortage?.shortageId;

    const [userRole, setUserRole] = useState(null);
    useEffect(() => {
        (async () => {
            try {
                const raw = await SecureStore.getItemAsync('auth_user');
                if (raw) {
                    const user = JSON.parse(raw);
                    setUserRole(getPrimaryRole(user));
                }
            } catch (_) {}
        })();
    }, []);

    const isPcOrPmo = userRole === ROLES.PC || userRole === ROLES.PMO;
    const canAddMaterial = !isPcOrPmo;

    // Form fields state
    const [towers, setTowers] = useState([]);
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [tower, setTower] = useState(null);

    const initialMatName = rawShortage.material_name ?? rawShortage.material ?? rawShortage.title ?? '';
    const [materialName, setMaterialName] = useState(initialMatName);

    const initialCat = CATEGORIES.find(c => c.id === (rawShortage.category?.id || rawShortage.category)) ?? CATEGORIES[0];
    const [category, setCategory] = useState(initialCat);

    const initialUnit = UNITS.find(u => u.id === (rawShortage.unit?.id || rawShortage.unit)) ?? UNITS[0];
    const [unit, setUnit] = useState(initialUnit);

    const initialReason = REASONS.find(r => r.id === (rawShortage.reason?.id || rawShortage.reason)) ?? REASONS[0];
    const [reason, setReason] = useState(initialReason);

    const initialReq = String(rawShortage.required_quantity ?? rawShortage.reqQty ?? rawShortage.required_qty ?? '');
    const [reqQty, setReqQty] = useState(initialReq);

    const initialAvail = String(rawShortage.available_quantity ?? rawShortage.availQty ?? rawShortage.available_qty ?? '');
    const [availQty, setAvailQty] = useState(initialAvail);

    const initialRemarks = rawShortage.remarks ?? rawShortage.note ?? '';
    const [remarks, setRemarks] = useState(initialRemarks);

    const [attachments, setAttachments] = useState([]);
    const [errors, setErrors] = useState({});
    const [picker, setPicker] = useState(null); // 'tower' | 'category' | 'unit' | 'reason'
    const [submitting, setSubmitting] = useState(false);

    // Auto-calculate shortage quantity
    const shortageQty = useMemo(() => {
        const r = parseFloat(reqQty) || 0;
        const a = parseFloat(availQty) || 0;
        return Math.max(0, r - a);
    }, [reqQty, availQty]);

    // Load Towers list from API filtered by selected project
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
            const rawTowers = Array.isArray(json.data?.items) ? json.data.items
                : Array.isArray(json.data) ? json.data
                    : Array.isArray(json.data?.data) ? json.data.data : [];

            const filtered = filterTowersByProject(rawTowers, projId);

            const mapped = filtered.map(t => ({
                id: String(t.id),
                label: t.name || t.tower_name || `Tower ${t.id}`,
            }));
            setTowers(mapped);

            // Pre-select tower from rawShortage
            const rawTowerId = rawShortage?.tower_id ?? rawShortage?.tower?.id;
            const rawTowerName = rawShortage?.tower?.name ?? rawShortage?.tower;
            if (rawTowerId || rawTowerName) {
                const found = mapped.find(t => t.id === String(rawTowerId) || t.label === rawTowerName);
                if (found) setTower(found);
                else if (mapped.length > 0) setTower(mapped[0]);
            } else if (mapped.length > 0) {
                setTower(mapped[0]);
            }
        } catch (err) {
            console.warn('[UpdateMaterialShortage] Failed to fetch towers:', err);
        } finally {
            setLoadingTowers(false);
        }
    }, [route?.params, rawShortage]);

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    /* -------------------------------------------------- */
    /* Attachments Upload helper                          */
    /* -------------------------------------------------- */
    // Uploads photos and documents separately with their `kind` (same as the
    // create screen). Returns the server's error messages; empty when all saved.
    const uploadAttachments = useCallback(async (targetId, token, tokenType) => {
        if (!attachments || attachments.length === 0) return [];
        const failures = [];
        const url = `${BASE_URL}/api/material-shortages/${targetId}/attachments`;

        for (const kind of ['photo', 'document']) {
            const files = attachments.filter((a) => (a.kind ?? 'document') === kind);
            if (files.length === 0) continue;

            const formData = new FormData();
            formData.append('kind', kind);
            files.forEach((file) => safeAppendFileToFormData(formData, 'files[]', file));

            try {
                const res = await fetch(url, {
                    method: 'POST',
                    headers: {
                        Accept: 'application/json',
                        Authorization: `${tokenType} ${token}`,
                    },
                    body: formData,
                });
                if (!res.ok) {
                    const json = await res.json().catch(() => ({}));
                    const detail = json?.errors ? Object.values(json.errors).flat().join(' ') : json?.message;
                    failures.push(`${kind === 'photo' ? 'Photos' : 'Documents'}: ${detail || `status ${res.status}`}`);
                }
            } catch (e) {
                console.warn('[uploadAttachments] error:', e);
                failures.push(`${kind === 'photo' ? 'Photos' : 'Documents'}: ${e?.message || 'network error'}`);
            }
        }
        return failures;
    }, [attachments]);

    /* -------------------------------------------------- */
    /* Form Validation                                     */
    /* -------------------------------------------------- */
    const validate = () => {
        const next = {};
        if (!tower) next.tower = 'Tower is required';
        if (!materialName.trim()) next.materialName = 'Material name is required';
        if (!category) next.category = 'Select a category';
        if (!unit) next.unit = 'Select a unit';
        if (!reason) next.reason = 'Select a reason';

        const rNum = parseFloat(reqQty);
        if (isNaN(rNum) || rNum <= 0) {
            next.reqQty = 'Enter a valid required quantity';
        }

        const aNum = parseFloat(availQty);
        if (isNaN(aNum) || aNum < 0) {
            next.availQty = 'Enter a valid available quantity';
        } else if (!isNaN(rNum) && aNum >= rNum) {
            next.availQty = 'Available quantity must be less than required';
        }

        setErrors(next);
        return Object.keys(next).length === 0;
    };

    /* -------------------------------------------------- */
    /* API SUBMIT  PUT /api/material-shortages/{id}       */
    /* -------------------------------------------------- */
    const handleUpdate = useCallback(async () => {
        if (!shortageId) {
            Alert.alert('Error', 'Missing material shortage ID.');
            return;
        }
        if (!validate()) return;

        setSubmitting(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const body = {
                tower_id: tower ? Number(tower.id) : (rawShortage.tower_id ? Number(rawShortage.tower_id) : 1),
                dpr_id: rawShortage.dpr_id ? Number(rawShortage.dpr_id) : (rawShortage.dpr?.id ? Number(rawShortage.dpr.id) : null),
                material_name: materialName.trim(),
                category: category ? category.id : 'hydraulic',
                unit: unit ? unit.id : 'nos',
                reason: reason ? reason.id : 'delayed_supply_from_vendor',
                required_quantity: parseFloat(reqQty) || 0,
                available_quantity: parseFloat(availQty) || 0,
                shortage_quantity: shortageQty,
                remarks: remarks.trim() || null,
            };

            const response = await fetch(`${BASE_URL}/api/material-shortages/${shortageId}`, {
                method: 'PUT',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
                body: JSON.stringify(body),
            });

            const json = await response.json().catch(() => ({}));

            if (!response.ok || (json.success === false)) {
                const msg = json?.message ||
                    (json?.errors ? Object.values(json.errors).flat().join('\n') : 'Update failed.');
                Alert.alert('Error', msg);
                return;
            }

            // Upload any new attachments if added
            const uploadFailures = attachments.length > 0
                ? await uploadAttachments(shortageId, token, tokenType)
                : [];

            if (uploadFailures.length > 0) {
                // The shortage saved, but say so plainly if its files didn't
                Alert.alert(
                    'Updated, but attachments failed',
                    `The shortage was updated, but these files were not uploaded:\n\n${uploadFailures.join('\n')}\n\nOpen the shortage and add them again.`,
                    [{ text: 'OK', onPress: () => navigation && navigation.goBack() }]
                );
                return;
            }

            Alert.alert(
                'Shortage Updated ✓',
                `Material shortage updated successfully.`,
                [{ text: 'OK', onPress: () => navigation && navigation.goBack() }]
            );
        } catch (err) {
            Alert.alert('Network Error', err.message ?? 'Could not reach the server.');
        } finally {
            setSubmitting(false);
        }
    }, [shortageId, tower, rawShortage, materialName, category, unit, reason, reqQty, availQty, shortageQty, remarks, attachments, uploadAttachments, navigation]);

    const confirmDiscard = () => {
        Alert.alert('Discard changes?', 'Your edits will not be saved.', [
            { text: 'Keep editing', style: 'cancel' },
            { text: 'Discard', style: 'destructive', onPress: () => navigation && navigation.goBack() },
        ]);
    };

    /* -------------------------------------------------- */
    /* Attachment pickers                                 */
    /* -------------------------------------------------- */
    const addPhoto = useCallback(async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            const cam = await ImagePicker.requestCameraPermissionsAsync();
            if (cam.status !== 'granted') {
                Alert.alert('Permission required', 'Please allow camera or photo library access.');
                return;
            }
        }

        Alert.alert('Add Photo', 'Choose source', [
            {
                text: 'Camera',
                onPress: async () => {
                    const result = await ImagePicker.launchCameraAsync({
                        mediaTypes: ['images'],
                        quality: 0.8,
                    });
                    if (!result.canceled && result.assets?.[0]) {
                        const asset = result.assets[0];
                        setAttachments(prev => [...prev, {
                            uri: asset.uri,
                            name: asset.fileName ?? `photo_${Date.now()}.jpg`,
                            mimeType: asset.mimeType ?? 'image/jpeg',
                            kind: 'photo',
                        }]);
                    }
                },
            },
            {
                text: 'Photo Library',
                onPress: async () => {
                    const result = await ImagePicker.launchImageLibraryAsync({
                        mediaTypes: ['images'],
                        quality: 0.8,
                        allowsMultipleSelection: true,
                    });
                    if (!result.canceled && result.assets?.length) {
                        const newFiles = result.assets.map(a => ({
                            uri: a.uri,
                            name: a.fileName ?? `photo_${Date.now()}.jpg`,
                            mimeType: a.mimeType ?? 'image/jpeg',
                            kind: 'photo',
                        }));
                        setAttachments(prev => [...prev, ...newFiles]);
                    }
                },
            },
            { text: 'Cancel', style: 'cancel' },
        ]);
    }, []);

    const addDocument = useCallback(async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'image/*', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
                multiple: true,
            });

            if (!result.canceled && result.assets?.length) {
                const newDocs = result.assets.map(doc => ({
                    uri: doc.uri,
                    name: doc.name ?? `doc_${Date.now()}`,
                    mimeType: doc.mimeType ?? 'application/pdf',
                    kind: 'document',
                    size: doc.size,
                }));
                setAttachments(prev => [...prev, ...newDocs]);
            }
        } catch (err) {
            console.warn('Document picker error:', err);
        }
    }, []);

    const go = screen => navigation && navigation.navigate(screen);

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.card} translucent={false} />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity style={styles.headerBtn} onPress={confirmDiscard}>
                    <Icon name="arrow-left" size={22} color={COLORS.text} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Update Material Shortage</Text>
                <View style={styles.headerBtn} />
            </View>

            <KeyboardAvoidingView
                style={styles.flex1}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}>

                    {/* Summary Header */}
                    <View style={styles.summaryBox}>
                        <Icon name="package" size={24} color={COLORS.primary} />
                        <View style={{ marginLeft: 12, flex: 1 }}>
                            <Text style={styles.summaryTitle}>{materialName || 'Material Shortage'}</Text>
                            <Text style={styles.summarySub}>Ref: {rawShortage.reference || shortageId || '—'}</Text>
                        </View>
                    </View>

                    {/* Tower Selection */}
                    <Label text="Tower" required />
                    <Select
                        value={tower ? tower.label : ''}
                        placeholder={loadingTowers ? 'Loading towers...' : 'Select tower'}
                        error={errors.tower}
                        onPress={() => setPicker('tower')}
                    />
                    {!!errors.tower && <Text style={styles.error}>{errors.tower}</Text>}

                    {/* Material Name */}
                    <Label text="Material Name" required />
                    <View style={[styles.control, !!errors.materialName && styles.controlError]}>
                        <TextInput
                            style={styles.input}
                            placeholder="e.g. Hydraulic Hose Pipe 3/4 inch"
                            placeholderTextColor={COLORS.muted}
                            value={materialName}
                            onChangeText={t => {
                                setMaterialName(t);
                                setErrors(prev => ({ ...prev, materialName: undefined }));
                            }}
                        />
                    </View>
                    {!!errors.materialName && <Text style={styles.error}>{errors.materialName}</Text>}

                    {/* Category */}
                    <Label text="Category" required />
                    <Select
                        value={category ? category.label : ''}
                        placeholder="Select category"
                        error={errors.category}
                        onPress={() => setPicker('category')}
                    />
                    {!!errors.category && <Text style={styles.error}>{errors.category}</Text>}

                    {/* Unit */}
                    <Label text="Unit" required />
                    <Select
                        value={unit ? unit.label : ''}
                        placeholder="Select unit of measurement"
                        error={errors.unit}
                        onPress={() => setPicker('unit')}
                    />
                    {!!errors.unit && <Text style={styles.error}>{errors.unit}</Text>}

                    {/* Reason */}
                    <Label text="Reason for Shortage" required />
                    <Select
                        value={reason ? reason.label : ''}
                        placeholder="Select primary cause"
                        error={errors.reason}
                        onPress={() => setPicker('reason')}
                    />
                    {!!errors.reason && <Text style={styles.error}>{errors.reason}</Text>}

                    {/* Quantities Row */}
                    <View style={styles.qtyRow}>
                        <View style={styles.qtyCol}>
                            <Label text="Required Qty" required />
                            <View style={[styles.control, !!errors.reqQty && styles.controlError]}>
                                <TextInput
                                    style={styles.input}
                                    placeholder="0"
                                    placeholderTextColor={COLORS.muted}
                                    keyboardType="numeric"
                                    value={reqQty}
                                    onChangeText={t => {
                                        setReqQty(t);
                                        setErrors(prev => ({ ...prev, reqQty: undefined, availQty: undefined }));
                                    }}
                                />
                            </View>
                            {!!errors.reqQty && <Text style={styles.error}>{errors.reqQty}</Text>}
                        </View>

                        <View style={styles.qtyCol}>
                            <Label text="Available Qty" required />
                            <View style={[styles.control, !!errors.availQty && styles.controlError]}>
                                <TextInput
                                    style={styles.input}
                                    placeholder="0"
                                    placeholderTextColor={COLORS.muted}
                                    keyboardType="numeric"
                                    value={availQty}
                                    onChangeText={t => {
                                        setAvailQty(t);
                                        setErrors(prev => ({ ...prev, availQty: undefined }));
                                    }}
                                />
                            </View>
                            {!!errors.availQty && <Text style={styles.error}>{errors.availQty}</Text>}
                        </View>
                    </View>

                    {/* Shortage Qty (calculated) */}
                    <View style={styles.shortageBox}>
                        <View style={styles.shortageRow}>
                            <Icon name="alert-triangle" size={18} color={COLORS.danger} />
                            <Text style={styles.shortageLabel}>Calculated Shortage Quantity</Text>
                        </View>
                        <Text style={styles.shortageVal}>
                            {shortageQty} <Text style={styles.unitSuffix}>{unit ? unit.label : ''}</Text>
                        </Text>
                    </View>

                    {/* Remarks / Notes */}
                    <Label text="Update Remarks" hint="Optional" />
                    <View style={[styles.control, styles.textareaWrap]}>
                        <TextInput
                            style={styles.textarea}
                            placeholder="Add details about vendor follow-up or expected delivery date..."
                            placeholderTextColor={COLORS.muted}
                            value={remarks}
                            onChangeText={t => setRemarks(t.slice(0, MAX_REMARKS))}
                            multiline
                            textAlignVertical="top"
                            maxLength={MAX_REMARKS}
                        />
                        <Text style={styles.counter}>
                            {remarks.length}/{MAX_REMARKS}
                        </Text>
                    </View>

                    {/* Attachments */}
                    <Label text="Attachments" hint="Optional" />
                    <View style={styles.attachRow}>
                        <TouchableOpacity style={styles.attachBtn} activeOpacity={0.8} onPress={addPhoto}>
                            <Icon name="camera" size={16} color={COLORS.primary} />
                            <Text style={styles.attachText}>Add Photo</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.attachBtn} activeOpacity={0.8} onPress={addDocument}>
                            <Icon name="file-text" size={16} color={COLORS.primary} />
                            <Text style={styles.attachText}>Add Document</Text>
                        </TouchableOpacity>
                    </View>

                    {attachments.map((a, i) => (
                        <View key={`${a.name}-${i}`} style={styles.attachItem}>
                            <Icon name={a.kind === 'photo' ? 'image' : 'file'} size={15} color={COLORS.muted} />
                            <Text style={styles.attachItemText} numberOfLines={1}>
                                {a.name}
                            </Text>
                            <TouchableOpacity
                                onPress={() => setAttachments(prev => prev.filter((_, idx) => idx !== i))}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                <Icon name="x" size={15} color={COLORS.muted} />
                            </TouchableOpacity>
                        </View>
                    ))}
                </ScrollView>

                {/* Footer actions */}
                <View style={styles.footer}>
                    <TouchableOpacity
                        style={styles.cancelBtn}
                        activeOpacity={0.8}
                        onPress={confirmDiscard}
                        disabled={submitting}>
                        <Text style={styles.cancelText}>Cancel</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.submitBtn, submitting && { opacity: 0.7 }]}
                        activeOpacity={0.85}
                        onPress={handleUpdate}
                        disabled={submitting}>
                        {submitting ? (
                            <ActivityIndicator color="#FFF" size="small" />
                        ) : (
                            <Text style={styles.submitText}>Save & Update</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </KeyboardAvoidingView>

            <BottomTabBar active="Projects" onNavigate={screen => go(screen)} />

            {/* Pickers */}
            <PickerModal
                visible={picker === 'tower'}
                title="Select Tower"
                options={towers}
                selectedId={tower?.id}
                onSelect={s => {
                    setTower(s);
                    setErrors(prev => ({ ...prev, tower: undefined }));
                }}
                onClose={() => setPicker(null)}
            />
            <PickerModal
                visible={picker === 'category'}
                title="Select Category"
                options={CATEGORIES}
                selectedId={category?.id}
                onSelect={s => {
                    setCategory(s);
                    setErrors(prev => ({ ...prev, category: undefined }));
                }}
                onClose={() => setPicker(null)}
            />
            <PickerModal
                visible={picker === 'unit'}
                title="Select Unit"
                options={UNITS}
                selectedId={unit?.id}
                onSelect={s => {
                    setUnit(s);
                    setErrors(prev => ({ ...prev, unit: undefined }));
                }}
                onClose={() => setPicker(null)}
            />
            <PickerModal
                visible={picker === 'reason'}
                title="Select Reason for Shortage"
                options={REASONS}
                selectedId={reason?.id}
                onSelect={s => {
                    setReason(s);
                    setErrors(prev => ({ ...prev, reason: undefined }));
                }}
                onClose={() => setPicker(null)}
            />
        </SafeAreaView>
    );
};

export default UpdateMaterialShortageDetails;

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: COLORS.screen },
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
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { flex: 1, fontSize: 16.5, fontWeight: '700', color: COLORS.text, textAlign: 'center' },

    /* Body */
    content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 },

    summaryBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.primarySoft,
        borderRadius: 10,
        padding: 12,
        marginBottom: 8,
    },
    summaryTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    summarySub: { fontSize: 12.5, color: COLORS.body, marginTop: 2 },

    label: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 16, marginBottom: 7 },
    req: { color: COLORS.danger, fontWeight: '700' },
    hint: { color: COLORS.muted, fontWeight: '400' },
    error: { fontSize: 11.5, color: COLORS.danger, marginTop: 4 },

    control: {
        minHeight: 48,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 8,
        paddingHorizontal: 13,
        justifyContent: 'center',
        backgroundColor: COLORS.card,
    },
    controlRow: { flexDirection: 'row', alignItems: 'center' },
    controlError: { borderColor: COLORS.danger },
    controlText: { flex: 1, fontSize: 14, color: COLORS.text, marginRight: 8 },
    placeholder: { color: COLORS.muted },
    input: { flex: 1, fontSize: 14, color: COLORS.text, paddingVertical: 8 },

    qtyRow: { flexDirection: 'row', marginHorizontal: -6, marginTop: 4 },
    qtyCol: { flex: 1, marginHorizontal: 6 },

    shortageBox: {
        backgroundColor: '#FEF2F2',
        borderWidth: 1,
        borderColor: '#FCA5A5',
        borderRadius: 8,
        padding: 12,
        marginTop: 16,
    },
    shortageRow: { flexDirection: 'row', alignItems: 'center' },
    shortageLabel: { fontSize: 12.5, fontWeight: '600', color: COLORS.danger, marginLeft: 6 },
    shortageVal: { fontSize: 18, fontWeight: '800', color: COLORS.danger, marginTop: 4 },
    unitSuffix: { fontSize: 13, fontWeight: '600' },

    textareaWrap: { minHeight: 100, paddingTop: 6, paddingBottom: 8, justifyContent: 'flex-start' },
    textarea: { flex: 1, minHeight: 64, fontSize: 14, color: COLORS.text, paddingTop: 6, padding: 0 },
    counter: { alignSelf: 'flex-end', fontSize: 11, color: COLORS.muted },

    /* Attachments */
    attachRow: { flexDirection: 'row', marginHorizontal: -6 },
    attachBtn: {
        flex: 1,
        height: 46,
        marginHorizontal: 6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 8,
        backgroundColor: COLORS.card,
    },
    attachText: { marginLeft: 7, fontSize: 13.5, fontWeight: '600', color: COLORS.primary },
    attachItem: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8,
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 8,
        backgroundColor: COLORS.chip,
    },
    attachItemText: { flex: 1, marginHorizontal: 9, fontSize: 12.5, color: COLORS.text },

    /* Footer */
    footer: {
        flexDirection: 'row',
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: COLORS.card,
        borderTopWidth: 1,
        borderTopColor: COLORS.border,
    },
    cancelBtn: {
        flex: 1,
        height: 46,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: COLORS.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
        backgroundColor: COLORS.card,
    },
    cancelText: { fontSize: 14.5, fontWeight: '600', color: COLORS.primary },
    submitBtn: {
        flex: 1.5,
        height: 46,
        borderRadius: 8,
        backgroundColor: COLORS.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitText: { fontSize: 14.5, fontWeight: '700', color: '#FFF' },

    /* Picker sheet */
    backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
    sheet: {
        maxHeight: '60%',
        backgroundColor: COLORS.card,
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    sheetTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    option: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingVertical: 14,
    },
    optionText: { flex: 1, fontSize: 14, color: COLORS.text, marginRight: 10 },
    optionTextActive: { color: COLORS.primary, fontWeight: '700' },
});