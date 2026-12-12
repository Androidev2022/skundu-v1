import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    KeyboardAvoidingView,
    Modal,
    Platform,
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
/* Theme — move to a shared theme.js and import in both screens        */
/* ------------------------------------------------------------------ */

const COLORS = {
    primary: '#1D4ED8',
    primarySoft: '#EEF3FF',
    screen: '#FFFFFF',
    card: '#FFFFFF',
    border: '#DFE3E8',
    disabled: '#F1F2F4',
    text: '#111827',
    muted: '#8A94A6',
    danger: '#E23B3B',
};

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;

const MAX_REMARKS = 250;

/* ------------------------------------------------------------------ */
/* Options — IDs must match API accepted values                        */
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
        uri: uri,
        name: name,
        type: type,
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
            } catch (_) {}

            if (xhr.status >= 200 && xhr.status < 300) {
                resolve(json);
            } else {
                reject(new Error(json.message || `XHR failed with status ${xhr.status}`));
            }
        };

        xhr.onerror = () => reject(new Error('Network error during XHR request'));
        xhr.send(formData);
    });
};

/* ------------------------------------------------------------------ */
/* Reusable pieces                                                     */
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

const PickerModal = ({ visible, title, options, selectedId, searchable, onSelect, onClose }) => {
    const [query, setQuery] = useState('');

    const data = useMemo(() => {
        const q = query.trim().toLowerCase();
        return q ? options.filter(o => o.label.toLowerCase().includes(q)) : options;
    }, [query, options]);

    const close = () => {
        setQuery('');
        onClose();
    };

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
            <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={close} />
            <View style={styles.sheet}>
                <View style={styles.sheetHeader}>
                    <Text style={styles.sheetTitle}>{title}</Text>
                    <TouchableOpacity onPress={close} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Icon name="x" size={20} color={COLORS.muted} />
                    </TouchableOpacity>
                </View>

                {searchable && (
                    <View style={styles.sheetSearch}>
                        <Icon name="search" size={16} color={COLORS.muted} />
                        <TextInput
                            style={styles.sheetSearchInput}
                            placeholder="Search"
                            placeholderTextColor={COLORS.muted}
                            value={query}
                            onChangeText={setQuery}
                            autoCorrect={false}
                        />
                    </View>
                )}

                <FlatList
                    data={data}
                    keyExtractor={item => item.id}
                    keyboardShouldPersistTaps="handled"
                    style={styles.sheetList}
                    ListEmptyComponent={<Text style={styles.sheetEmpty}>No matches</Text>}
                    renderItem={({ item }) => {
                        const selected = item.id === selectedId;
                        return (
                            <TouchableOpacity
                                style={styles.option}
                                activeOpacity={0.7}
                                onPress={() => {
                                    onSelect(item);
                                    close();
                                }}>
                                <Text style={[styles.optionText, selected && styles.optionTextActive]}>
                                    {item.label}
                                </Text>
                                {selected && <Icon name="check" size={17} color={COLORS.primary} />}
                            </TouchableOpacity>
                        );
                    }}
                />
            </View>
        </Modal>
    );
};

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

const AddNewMaterialShortageScreen = ({ navigation, route }) => {
    useEffect(() => {
        (async () => {
            try {
                const raw = await SecureStore.getItemAsync('auth_user');
                if (raw) {
                    const user = JSON.parse(raw);
                    const role = getPrimaryRole(user);
                    if (role === ROLES.PC || role === ROLES.PMO) {
                        Alert.alert(
                            'Access Restricted',
                            'Project Coordinators and PMO members are not authorized to add new material shortages.',
                            [{ text: 'OK', onPress: () => navigation?.goBack?.() }]
                        );
                    }
                }
            } catch (_) {}
        })();
    }, [navigation]);

    const [tower, setTower] = useState(null);
    const [towers, setTowers] = useState([]);
    const [loadingTowers, setLoadingTowers] = useState(false);

    const initialTower = route?.params?.selectedTower ?? route?.params?.tower;

    // material_name is a free-text string (API does not require a material ID)
    const [materialName, setMaterialName] = useState('');
    const [category, setCategory] = useState(null);
    const [unit, setUnit] = useState(null);
    const [reason, setReason] = useState(null);
    const [reqQty, setReqQty] = useState('');
    const [availQty, setAvailQty] = useState('');
    const [remarks, setRemarks] = useState('');
    const [errors, setErrors] = useState({});
    const [picker, setPicker] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [attachments, setAttachments] = useState([]); // [{ uri, name, mimeType, kind }]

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
                label: t.name,
            }));
            setTowers(mapped);
        } catch (err) {
            console.warn('Failed to fetch towers:', err);
        } finally {
            setLoadingTowers(false);
        }
    }, [route?.params]);

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    // Pre-select tower from listing screen route params
    useEffect(() => {
        if (!initialTower) return;

        const targetId = String(initialTower.id);
        const targetName = (initialTower.name ?? initialTower.label ?? '').toLowerCase();

        if (targetId === 'ALL') {
            if (towers.length > 0 && !tower) {
                setTower(towers[0]);
            }
            return;
        }

        if (towers.length > 0) {
            const matched = towers.find(
                t => String(t.id) === targetId || t.label.toLowerCase() === targetName
            );
            if (matched) {
                setTower(matched);
                setErrors(prev => ({ ...prev, tower: undefined }));
            } else {
                setTower({ id: targetId, label: initialTower.name ?? initialTower.label ?? '' });
                setErrors(prev => ({ ...prev, tower: undefined }));
            }
        } else {
            setTower({ id: targetId, label: initialTower.name ?? initialTower.label ?? '' });
            setErrors(prev => ({ ...prev, tower: undefined }));
        }
    }, [initialTower, towers]);

    const shortageQty = useMemo(() => {
        const r = parseFloat(reqQty);
        const a = parseFloat(availQty) || 0;
        if (isNaN(r)) return 0;
        return Math.max(r - a, 0);
    }, [reqQty, availQty]);

    const clearError = key => setErrors(prev => ({ ...prev, [key]: undefined }));

    const validate = () => {
        const next = {};
        if (!tower) next.tower = 'Select a tower';
        if (!materialName.trim()) next.material = 'Enter the material name';
        if (!reqQty.trim()) next.reqQty = 'Enter the required quantity';
        else if (isNaN(parseFloat(reqQty)) || parseFloat(reqQty) <= 0)
            next.reqQty = 'Enter a number greater than 0';
        if (!unit) next.unit = 'Select a unit';
        if (!reason) next.reason = 'Select a reason';
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    // --------------------------------------------------
    // UPLOAD ATTACHMENTS  POST /api/material-shortages/{id}/attachments
    // --------------------------------------------------
    // Returns the error messages for any group that failed; empty when all saved.
    const uploadAttachments = useCallback(async (shortageId, token, tokenType) => {
        if (!attachments || attachments.length === 0) return [];
        const failures = [];
        const label = (kind) => (kind === 'photo' ? 'Photos' : 'Documents');

        // Group attachments by kind ('photo', 'document')
        const photos = attachments.filter(a => a.kind === 'photo');
        const documents = attachments.filter(a => a.kind === 'document');

        const uploadGroup = async (kind, files) => {
            if (!files || files.length === 0) return;

            const formData = new FormData();
            formData.append('kind', kind);

            for (const file of files) {
                await safeAppendFileToFormData(formData, 'files[]', file);
            }

            const url = `${BASE_URL}/api/material-shortages/${shortageId}/attachments`;

            try {
                const res = await fetch(url, {
                    method: 'POST',
                    headers: {
                        Accept: 'application/json',
                        Authorization: `${tokenType} ${token}`,
                    },
                    body: formData,
                });
                const json = await res.json().catch(() => ({}));
                if (!res.ok) {
                    console.warn(`Fetch upload failed for ${kind} attachments:`, json);
                    await sendFormDataViaXHR(url, formData, token, tokenType).catch(xhrErr => {
                        console.warn(`XHR fallback failed for ${kind} attachments:`, xhrErr);
                        const detail = json?.errors ? Object.values(json.errors).flat().join(' ') : json?.message;
                        failures.push(`${label(kind)}: ${detail || xhrErr?.message || `status ${res.status}`}`);
                    });
                }
            } catch (fetchErr) {
                console.warn(`Fetch error for ${kind} attachments, attempting XHR fallback:`, fetchErr);
                await sendFormDataViaXHR(url, formData, token, tokenType).catch(xhrErr => {
                    console.warn(`XHR fallback failed for ${kind} attachments:`, xhrErr);
                    failures.push(`${label(kind)}: ${xhrErr?.message || 'network error'}`);
                });
            }
        };

        if (photos.length > 0) {
            await uploadGroup('photo', photos);
        }
        if (documents.length > 0) {
            await uploadGroup('document', documents);
        }
        return failures;
    }, [attachments]);

    // --------------------------------------------------
    // API SUBMIT  POST /api/material-shortages
    // --------------------------------------------------
    const handleSubmit = useCallback(async () => {
        if (!validate()) return;
        setSubmitting(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const body = {
                tower_id: tower ? Number(tower.id) : null,
                material_name: materialName.trim(),
                category: category ? category.id : null,
                unit: unit ? unit.id : null,
                reason: reason ? reason.id : null,
                required_quantity: parseFloat(reqQty) || 0,
                available_quantity: parseFloat(availQty) || 0,
                shortage_quantity: shortageQty,
                remarks: remarks.trim() || null,
            };

            const response = await fetch(`${BASE_URL}/api/material-shortages`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
                body: JSON.stringify(body),
            });

            const json = await response.json();

            if (!response.ok || !json?.success) {
                const msg = json?.message ||
                    (json?.errors ? Object.values(json.errors).flat().join('\n') : 'Submission failed.');
                Alert.alert('Error', msg);
                return;
            }

            // Upload any attachments to the newly-created shortage
            const uploadFailures = attachments.length > 0 && json.data?.id
                ? await uploadAttachments(json.data.id, token, tokenType)
                : [];

            if (uploadFailures.length > 0) {
                // The shortage saved, but say so plainly if its files didn't
                Alert.alert(
                    'Shortage reported, but attachments failed',
                    `Ref: ${json.data?.reference ?? ''}\nThe shortage was saved, but these files were not uploaded:\n\n${uploadFailures.join('\n')}\n\nOpen the shortage and add them again.`,
                    [{ text: 'OK', onPress: () => navigation && navigation.goBack() }]
                );
                return;
            }

            Alert.alert(
                'Shortage Reported \u2713',
                `Ref: ${json.data?.reference ?? ''}\nMaterial shortage submitted successfully.`,
                [{ text: 'OK', onPress: () => navigation && navigation.goBack() }]
            );
        } catch (err) {
            Alert.alert('Network Error', err.message ?? 'Could not reach the server.');
        } finally {
            setSubmitting(false);
        }
    }, [tower, materialName, category, unit, reason, reqQty, availQty, shortageQty, remarks, attachments, uploadAttachments, navigation]);


    const confirmDiscard = () => {
        const dirty = materialName || reqQty || remarks;
        if (!dirty) return navigation && navigation.goBack();
        Alert.alert('Discard this shortage?', 'Your entries will not be saved.', [
            { text: 'Keep editing', style: 'cancel' },
            { text: 'Discard', style: 'destructive', onPress: () => navigation && navigation.goBack() },
        ]);
    };


    // --------------------------------------------------
    // PICKERS
    // --------------------------------------------------
    const addPhoto = useCallback(async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            // Try camera if gallery denied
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
                type: '*/*',
                multiple: true,
                copyToCacheDirectory: true,
            });
            if (!result.canceled && result.assets?.length) {
                const newFiles = result.assets.map(a => ({
                    uri: a.uri,
                    name: a.name ?? `document_${Date.now()}`,
                    mimeType: a.mimeType ?? 'application/octet-stream',
                    kind: 'document',
                }));
                setAttachments(prev => [...prev, ...newFiles]);
            }
        } catch (err) {
            Alert.alert('Error', 'Could not open document picker.');
        }
    }, []);

    const removeAttachment = useCallback((index) => {
        setAttachments(prev => prev.filter((_, i) => i !== index));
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

                <Text style={styles.headerTitle}>New Material Shortage</Text>

                <View style={styles.headerBtn} />
            </View>

            <KeyboardAvoidingView
                style={styles.flex1}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView
                    contentContainerStyle={styles.content}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}>


                    {/* Tower */}
                    <Label text="Tower / Building" required />
                    <Select
                        value={tower ? tower.label : ''}
                        placeholder={loadingTowers ? 'Loading towers...' : towers.length === 0 ? 'No towers' : 'Select Tower'}
                        error={errors.tower}
                        onPress={() => {
                            if (!loadingTowers && towers.length === 0) return;
                            setPicker('tower');
                        }}
                    />
                    {!!errors.tower && <Text style={styles.error}>{errors.tower}</Text>}

                    {/* Material */}
                    <Label text="Material / Item" required />
                    <TextInput
                        style={[styles.control, styles.input, !!errors.material && styles.controlError]}
                        placeholder="Enter material name"
                        placeholderTextColor={COLORS.muted}
                        value={materialName}
                        onChangeText={t => { setMaterialName(t); clearError('material'); }}
                    />
                    {!!errors.material && <Text style={styles.error}>{errors.material}</Text>}


                    {/* Category */}
                    <Label text="Category" hint="Optional" />
                    <Select
                        value={category ? category.label : ''}
                        placeholder="Select Category"
                        onPress={() => setPicker('category')}
                    />

                    {/* Required qty + Unit */}
                    <View style={styles.row}>
                        <View style={styles.colLeft}>
                            <Label text="Required Quantity" required />
                            <TextInput
                                style={[styles.control, styles.input, !!errors.reqQty && styles.controlError]}
                                placeholder="Enter quantity"
                                placeholderTextColor={COLORS.muted}
                                keyboardType="numeric"
                                value={reqQty}
                                onChangeText={t => {
                                    setReqQty(t);
                                    clearError('reqQty');
                                }}
                            />
                        </View>

                        <View style={styles.colRight}>
                            <Label text="Unit" required />
                            <Select
                                value={unit ? unit.label : ''}
                                placeholder="Select Unit"
                                error={errors.unit}
                                onPress={() => setPicker('unit')}
                            />
                        </View>
                    </View>
                    {!!errors.reqQty && <Text style={styles.error}>{errors.reqQty}</Text>}
                    {!!errors.unit && !errors.reqQty && <Text style={styles.error}>{errors.unit}</Text>}

                    {/* Available qty (editable) */}
                    <Label text="Available Quantity" hint="On-site" />
                    <TextInput
                        style={[styles.control, styles.input]}
                        placeholder="Enter available quantity"
                        placeholderTextColor={COLORS.muted}
                        keyboardType="numeric"
                        value={availQty}
                        onChangeText={setAvailQty}
                    />


                    {/* Shortage qty (computed) */}
                    <Label text="Shortage Quantity" required />
                    <View style={styles.control}>
                        <Text style={styles.shortageText}>{shortageQty}</Text>
                    </View>

                    {/* Reason */}
                    <Label text="Shortage Reason" required />
                    <Select
                        value={reason ? reason.label : ''}
                        placeholder="Select reason"
                        error={errors.reason}
                        onPress={() => setPicker('reason')}
                    />
                    {!!errors.reason && <Text style={styles.error}>{errors.reason}</Text>}

                    {/* Remarks */}
                    <Label text="Remarks" hint="Optional" />
                    <View style={[styles.control, styles.textareaWrap]}>
                        <TextInput
                            style={styles.textarea}
                            placeholder="Enter remarks..."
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
                    <Label text="Attach Photos / Documents" hint="Optional" />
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

                    {/* Attachment list */}
                    {attachments.map((a, i) => (
                        <View key={`${a.name}-${i}`} style={styles.attachItem}>
                            <Icon
                                name={a.kind === 'photo' ? 'image' : 'file'}
                                size={15}
                                color={COLORS.primary}
                            />
                            <Text style={styles.attachItemText} numberOfLines={1}>
                                {a.name}
                            </Text>
                            <TouchableOpacity
                                onPress={() => removeAttachment(i)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                <Icon name="x" size={15} color={COLORS.muted} />
                            </TouchableOpacity>
                        </View>
                    ))}


                    {/* Actions */}
                    <View style={styles.actions}>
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
                            onPress={handleSubmit}
                            disabled={submitting}>
                            {submitting
                                ? <ActivityIndicator size="small" color="#FFF" />
                                : <Text style={styles.submitText}>Submit Shortage</Text>
                            }
                        </TouchableOpacity>
                    </View>

                </ScrollView>
            </KeyboardAvoidingView>

            {/* Bottom Navigation — shared component */}
            <BottomTabBar active="Sites" onNavigate={go} />

            {/* Pickers */}
            <PickerModal
                visible={picker === 'tower'}
                title="Select tower"
                options={towers}
                selectedId={tower ? tower.id : null}
                searchable
                onSelect={t => {
                    setTower(t);
                    clearError('tower');
                }}
                onClose={() => setPicker(null)}
            />

            <PickerModal
                visible={picker === 'category'}
                title="Select category"
                options={CATEGORIES}
                selectedId={category ? category.id : null}
                onSelect={setCategory}
                onClose={() => setPicker(null)}
            />

            <PickerModal
                visible={picker === 'unit'}
                title="Select unit"
                options={UNITS}
                selectedId={unit ? unit.id : null}
                onSelect={u => {
                    setUnit(u);
                    clearError('unit');
                }}
                onClose={() => setPicker(null)}
            />
            <PickerModal
                visible={picker === 'reason'}
                title="Select reason"
                options={REASONS}
                selectedId={reason ? reason.id : null}
                onSelect={r => {
                    setReason(r);
                    clearError('reason');
                }}
                onClose={() => setPicker(null)}
            />
        </SafeAreaView>
    );
};

export default AddNewMaterialShortageScreen;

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
    },
    headerBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    headerTitle: { flex: 1, fontSize: 16.5, fontWeight: '700', color: COLORS.text, textAlign: 'center' },
    draftBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, minWidth: 40 },
    draftText: { marginLeft: 5, fontSize: 13, fontWeight: '600', color: COLORS.primary },

    /* Form */
    content: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 },
    label: { fontSize: 13, fontWeight: '700', color: COLORS.text, marginTop: 16, marginBottom: 7 },
    req: { color: COLORS.danger, fontWeight: '700' },
    hint: { color: COLORS.muted, fontWeight: '400' },
    error: { fontSize: 11.5, color: COLORS.danger, marginTop: 5 },

    control: {
        minHeight: 46,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 8,
        paddingHorizontal: 13,
        justifyContent: 'center',
        backgroundColor: COLORS.card,
    },
    controlRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    controlDisabled: { backgroundColor: COLORS.disabled },
    controlError: { borderColor: COLORS.danger },
    controlText: { flex: 1, fontSize: 14, color: COLORS.text, marginRight: 8 },
    placeholder: { color: COLORS.muted },
    input: { paddingVertical: Platform.OS === 'ios' ? 13 : 9, fontSize: 14, color: COLORS.text },
    shortageText: { fontSize: 14, fontWeight: '600', color: COLORS.danger },

    row: { flexDirection: 'row' },
    colLeft: { flex: 1.15, marginRight: 12 },
    colRight: { flex: 1 },

    /* Remarks */
    textareaWrap: { minHeight: 92, paddingTop: 4, paddingBottom: 6, justifyContent: 'flex-start' },
    textarea: {
        flex: 1,
        minHeight: 60,
        fontSize: 14,
        color: COLORS.text,
        paddingTop: 8,
        padding: 0,
    },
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
        backgroundColor: COLORS.disabled,
    },
    attachItemText: { flex: 1, marginHorizontal: 9, fontSize: 12.5, color: COLORS.text },

    /* Actions */
    actions: { flexDirection: 'row', marginTop: 22 },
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
        flex: 1.6,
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
        maxHeight: '62%',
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
    sheetSearch: {
        flexDirection: 'row',
        alignItems: 'center',
        margin: 14,
        marginBottom: 4,
        paddingHorizontal: 12,
        height: 42,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 8,
    },
    sheetSearchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: COLORS.text, padding: 0 },
    sheetList: { paddingHorizontal: 6 },
    sheetEmpty: { textAlign: 'center', color: COLORS.muted, fontSize: 13, paddingVertical: 24 },
    option: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 14,
    },
    optionText: { flex: 1, fontSize: 14, color: COLORS.text, marginRight: 10 },
    optionTextActive: { color: COLORS.primary, fontWeight: '700' },
});