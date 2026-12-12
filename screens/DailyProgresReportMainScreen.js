import React, { useEffect, useState } from 'react';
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
import * as ImagePicker from 'expo-image-picker';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import * as SecureStore from 'expo-secure-store';
import { useProjects } from '../hooks/useProjects';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

import { BASE_URL } from '../config';

/* -------------------------------------------------------------------------- */
/*  Layout constants                                                           */
/* -------------------------------------------------------------------------- */

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;

/** Send FormData via native XMLHttpRequest (required by React Native for multipart file objects) */
const sendFormDataViaXHR = (url, formData, token, tokenType = 'Bearer') => {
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
            } catch (_) {
                json = { message: xhr.responseText || `Server error (Status ${xhr.status})` };
            }
            resolve({
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                data: json,
            });
        };

        xhr.onerror = () => reject(new Error('Network error during photo upload'));
        xhr.ontimeout = () => reject(new Error('Photo upload request timed out'));

        xhr.send(formData);
    });
};

/* -------------------------------------------------------------------------- */
/*  Theme                                                                      */
/* -------------------------------------------------------------------------- */

// Navy app bar + status bar, same as My Tasks and the Dashboard.
const HEADER_BG = colors?.navy ?? '#16296B';

const COLORS = {
    primary: '#1A56DB',
    screen: '#FFFFFF',
    card: '#FFFFFF',
    border: '#E5E7EB',
    title: '#111827',
    body: '#374151',
    muted: '#9CA3AF',
    disabled: '#9CB6E8',
    required: '#DC2626',
    readOnlyBg: '#F9FAFB',
    greenTint: '#ECFDF5',
    green: '#16A34A',
    purpleTint: '#F5F0FF',
    purple: '#8B5CF6',
    red: '#DC2626',
};

const MAX_NOTE = 500;
const MAX_IMAGES = 6;

/* -------------------------------------------------------------------------- */
/*  Options — replace with your master data                                    */
/* -------------------------------------------------------------------------- */

const PROJECTS = [
    'Greenfield Business Park (ST-012)',
    'Riverside Tech Campus (ST-018)',
    'Northgate Residency (ST-004)',
];

/* -------------------------------------------------------------------------- */
/*  Icons (pure View based, no extra packages)                                 */
/* -------------------------------------------------------------------------- */

const BackChevron = ({ color = COLORS.title }) => (
    <View style={styles.iconTouch}>
        <View style={[styles.chevronLeft, { borderColor: color }]} />
    </View>
);

const ChevronDown = ({ color = COLORS.body }) => (
    <View style={[styles.chevronDown, { borderColor: color }]} />
);

const LockIcon = ({ color = COLORS.muted }) => (
    <View style={styles.lockBox}>
        <View style={[styles.lockShackle, { borderColor: color }]} />
        <View style={[styles.lockBody, { backgroundColor: color }]} />
    </View>
);

const CameraIcon = ({ color = COLORS.green }) => (
    <View style={styles.tileIconBox}>
        <View style={[styles.cameraBump, { backgroundColor: color }]} />
        <View style={[styles.cameraBody, { borderColor: color }]}>
            <View style={[styles.cameraLens, { borderColor: color }]} />
        </View>
    </View>
);

const GalleryIcon = ({ color = COLORS.purple }) => (
    <View style={styles.tileIconBox}>
        <View style={[styles.galleryFrame, { borderColor: color }]}>
            <View style={[styles.gallerySun, { backgroundColor: color }]} />
            <View style={[styles.galleryHill, { borderBottomColor: color }]} />
        </View>
    </View>
);

const CloseIcon = ({ color = '#FFFFFF', size = 10, thickness = 1.6 }) => (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <View
            style={{
                position: 'absolute',
                width: size,
                height: thickness,
                backgroundColor: color,
                borderRadius: thickness,
                transform: [{ rotate: '45deg' }],
            }}
        />
        <View
            style={{
                position: 'absolute',
                width: size,
                height: thickness,
                backgroundColor: color,
                borderRadius: thickness,
                transform: [{ rotate: '-45deg' }],
            }}
        />
    </View>
);

/* -------------------------------------------------------------------------- */
/*  Small building blocks                                                      */
/* -------------------------------------------------------------------------- */

const FieldLabel = ({ children, required, optional }) => (
    <Text style={styles.label}>
        {children}
        {required ? <Text style={styles.asterisk}> *</Text> : null}
        {optional ? <Text style={styles.optional}> (Optional)</Text> : null}
    </Text>
);

const SelectField = ({ value, placeholder, onPress, error }) => (
    <TouchableOpacity
        activeOpacity={0.75}
        onPress={onPress}
        style={[styles.field, error && styles.fieldError]}
    >
        <Text style={[styles.fieldText, !value && styles.fieldPlaceholder]} numberOfLines={1}>
            {value || placeholder}
        </Text>
        <ChevronDown />
    </TouchableOpacity>
);

const OptionSheet = ({ visible, title, options, selected, onSelect, onClose }) => (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.backdrop} onPress={onClose}>
            <Pressable style={styles.sheet}>
                <Text style={styles.sheetTitle}>{title}</Text>
                <ScrollView bounces={false}>
                    {options.map((option) => {
                        const active = option === selected;
                        return (
                            <TouchableOpacity
                                key={option}
                                activeOpacity={0.7}
                                style={styles.sheetRow}
                                onPress={() => {
                                    onSelect(option);
                                    onClose();
                                }}
                            >
                                <Text style={[styles.sheetText, active && styles.sheetTextActive]}>{option}</Text>
                                {active ? <View style={styles.sheetCheck} /> : null}
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </Pressable>
        </Pressable>
    </Modal>
);

/* -------------------------------------------------------------------------- */
/*  Screen                                                                     */
/* -------------------------------------------------------------------------- */

const DailyProgresReportMainScreen = ({ navigation, route }) => {
    const incomingProject =
        route?.params?.project ??
        route?.params?.selectedProject ??
        route?.params?.site;

    const initialProjectName =
        typeof incomingProject === 'string'
            ? incomingProject
            : incomingProject?.name ?? incomingProject?.title ?? '';

    const incomingTower = route?.params?.tower ?? route?.params?.selectedTower;
    const initialTowerName = typeof incomingTower === 'string' ? incomingTower : incomingTower?.name ?? '';

    const [project, setProject] = useState(initialProjectName);
    const [tower, setTower] = useState(initialTowerName);
    const [note, setNote] = useState('');
    const [images, setImages] = useState([]);
    const [safetyData, setSafetyData] = useState(null);
    const [unitsSnapshot, setUnitsSnapshot] = useState('');
    const [loadingSafety, setLoadingSafety] = useState(false);
    const [sheet, setSheet] = useState(null); // 'project' | 'tower'
    const [showErrors, setShowErrors] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [submitStep, setSubmitStep] = useState('Creating DPR...');
    const [submitProgress, setSubmitProgress] = useState(0.2);
    const [towersList, setTowersList] = useState([]);
    const [loadingTowers, setLoadingTowers] = useState(true);
    const [rawTowers, setRawTowers] = useState([]);

    // Live projects from API hook
    const { projects: apiProjects } = useProjects();

    const projectOptions = React.useMemo(() => {
        const liveNames = (apiProjects ?? []).map((p) => p.name).filter(Boolean);
        const merged = liveNames.length > 0 ? liveNames : PROJECTS;
        if (project && !merged.includes(project)) {
            return [project, ...merged];
        }
        return merged;
    }, [apiProjects, project]);

    // Fallback: If no project came via route params, auto-populate from saved SecureStore project
    useEffect(() => {
        if (project) return;
        let mounted = true;
        SecureStore.getItemAsync('selected_project').then((raw) => {
            if (!raw || !mounted) return;
            try {
                const parsed = JSON.parse(raw);
                if (parsed?.name) {
                    setProject(parsed.name);
                }
            } catch (_) { }
        });
        return () => { mounted = false; };
    }, [project]);

    // Update if route params change
    useEffect(() => {
        const p =
            route?.params?.project ??
            route?.params?.selectedProject ??
            route?.params?.site;
        const name =
            typeof p === 'string'
                ? p
                : p?.name ?? p?.title ?? '';
        if (name) {
            setProject(name);
        }
        const t = route?.params?.tower ?? route?.params?.selectedTower;
        const tName = typeof t === 'string' ? t : t?.name ?? '';
        if (tName) {
            setTower(tName);
        }
    }, [route?.params]);

    // Load towers dynamically from API
    useEffect(() => {
        let mounted = true;
        (async () => {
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
                const fetchedTowers = Array.isArray(json.data?.items)
                    ? json.data.items
                    : Array.isArray(json.data)
                        ? json.data
                        : Array.isArray(json.data?.data)
                            ? json.data.data
                            : [];

                const filteredTowers = filterTowersByProject(fetchedTowers, projId);

                if (mounted) {
                    setRawTowers(filteredTowers);
                    const towerNames = filteredTowers.map((t) => t.name).filter(Boolean);
                    setTowersList(towerNames);
                    if (!tower && towerNames.length > 0) {
                        setTower(towerNames[0]);
                    }
                }
            } catch (_) {
                // leave the list empty; the field shows "No towers"
            } finally {
                if (mounted) setLoadingTowers(false);
            }
        })();
        return () => { mounted = false; };
    }, [route?.params]);

    /* Fetch Safety Screen Units Snapshot from API: GET /api/dprs/units-snapshot?tower_id={id}&date={date} */
    useEffect(() => {
        let cancelled = false;
        if (!tower) {
            setSafetyData(null);
            setUnitsSnapshot('');
            return undefined;
        }

        const selectedTowerObj = rawTowers.find(
            (t) => t.name === tower || String(t.id) === String(tower?.id)
        );
        const towerId = selectedTowerObj ? selectedTowerObj.id : (tower?.id || 1);
        const todayDate = new Date().toISOString().split('T')[0];

        setLoadingSafety(true);

        (async () => {
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
                const res = await fetch(`${BASE_URL}/api/dprs/units-snapshot?tower_id=${towerId}&date=${todayDate}`, {
                    headers: {
                        Accept: 'application/json',
                        Authorization: `${tokenType} ${token}`,
                    },
                });
                const json = await res.json();
                if (cancelled) return;

                let snapshotVal = json?.data?.units_snapshot ?? json?.units_snapshot ?? json?.data ?? json;
                let rawText = '';
                if (typeof snapshotVal === 'string') {
                    rawText = snapshotVal;
                } else if (typeof snapshotVal === 'object' && snapshotVal !== null) {
                    rawText = snapshotVal.units_snapshot ?? JSON.stringify(snapshotVal, null, 2);
                }

                setUnitsSnapshot(rawText);

                // Format into display rows for UI
                if (rawText) {
                    const lines = rawText.split('\n').filter((l) => l.trim().length > 0);
                    const rows = lines.map((line) => {
                        const colonIdx = line.indexOf(':');
                        if (colonIdx !== -1) {
                            return {
                                label: line.substring(0, colonIdx).trim(),
                                value: line.substring(colonIdx + 1).trim(),
                            };
                        }
                        return { label: line.trim(), value: '' };
                    });
                    setSafetyData(rows);
                } else {
                    setSafetyData(null);
                }
            } catch (err) {
                console.warn('Failed to fetch units snapshot:', err);
                if (!cancelled) {
                    setSafetyData(null);
                    setUnitsSnapshot('');
                }
            } finally {
                if (!cancelled) setLoadingSafety(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [tower, rawTowers]);

    const parsedSnapshot = React.useMemo(() => {
        if (!unitsSnapshot) return [];
        const lines = unitsSnapshot.split('\n');
        const result = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line) {
                result.push({ type: 'spacer', id: `spacer-${i}` });
                continue;
            }
            if (i === 0 && !line.includes(':')) {
                result.push({ type: 'header', text: line, id: `header-${i}` });
                continue;
            }
            if (line.toLowerCase().startsWith('fetched ')) {
                result.push({ type: 'footer', text: line, id: `footer-${i}` });
                continue;
            }
            const colonIdx = line.indexOf(':');
            if (colonIdx !== -1) {
                result.push({
                    type: 'row',
                    label: line.substring(0, colonIdx).trim(),
                    value: line.substring(colonIdx + 1).trim(),
                    id: `row-${i}`,
                });
            } else {
                result.push({ type: 'text', text: line, id: `text-${i}` });
            }
        }
        return result;
    }, [unitsSnapshot]);

    const isValid = Boolean(project && tower);

    const handleTakePhoto = async () => {
        if (images.length >= MAX_IMAGES) {
            Alert.alert('Limit Reached', `You can attach up to ${MAX_IMAGES} photos.`);
            return;
        }
        try {
            const permission = await ImagePicker.requestCameraPermissionsAsync();
            if (!permission.granted) {
                Alert.alert('Camera Access Needed', 'Please enable camera permission in your settings to take photos.');
                return;
            }
            const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ['images'],
                quality: 0.8,
            });
            if (!result.canceled && result.assets?.[0]) {
                const asset = result.assets[0];
                setImages((prev) => [
                    ...prev,
                    {
                        id: `${Date.now()}-${Math.random()}`,
                        name: asset.fileName || `DPR_${prev.length + 1}.jpg`,
                        uri: asset.uri,
                        type: asset.mimeType || 'image/jpeg',
                    },
                ]);
            }
        } catch (e) {
            console.warn('Camera launch error:', e);
            Alert.alert('Error', 'Could not open camera.');
        }
    };

    const handleChooseGallery = async () => {
        if (images.length >= MAX_IMAGES) {
            Alert.alert('Limit Reached', `You can attach up to ${MAX_IMAGES} photos.`);
            return;
        }
        try {
            const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!permission.granted) {
                Alert.alert('Photo Access Needed', 'Please enable photo library access in your settings.');
                return;
            }
            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                quality: 0.8,
                allowsMultipleSelection: true,
                selectionLimit: MAX_IMAGES - images.length,
            });
            if (!result.canceled && result.assets?.length) {
                const newPhotos = result.assets.map((asset, idx) => ({
                    id: `${Date.now()}-${idx}-${Math.random()}`,
                    name: asset.fileName || `DPR_${images.length + idx + 1}.jpg`,
                    uri: asset.uri,
                    type: asset.mimeType || 'image/jpeg',
                }));
                setImages((prev) => [...prev, ...newPhotos].slice(0, MAX_IMAGES));
            }
        } catch (e) {
            console.warn('Gallery launch error:', e);
            Alert.alert('Error', 'Could not open photo library.');
        }
    };

    const removeImage = (id) => setImages((prev) => prev.filter((item) => item.id !== id));

    const handleSubmit = async () => {
        if (!isValid || submitting) return;
        setSubmitting(true);
        setSubmitStep('Creating Daily Progress Report...');
        setSubmitProgress(0.25);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            const todayDate = new Date().toISOString().split('T')[0];

            const selectedTowerObj = rawTowers.find(
                (t) => t.name === tower || String(t.id) === String(tower?.id)
            );
            const towerId = selectedTowerObj ? Number(selectedTowerObj.id) : Number(tower?.id || 1);

            const body = {
                tower_id: towerId,
                date: todayDate,
                issues: note.trim() || null,
                units_snapshot: unitsSnapshot || null,
            };

            const res = await fetch(`${BASE_URL}/api/dprs`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
                body: JSON.stringify(body),
            });

            const json = await res.json();

            if (res.ok && json?.success !== false) {
                const createdDprId = json?.data?.id || json?.id;

                // If images are attached, upload to POST /api/dprs/:dpr/photos
                if (createdDprId && images.length > 0) {
                    setSubmitStep('Uploading Site Photos...');
                    setSubmitProgress(0.5);
                    try {
                        const formData = new FormData();
                        images.forEach((img, idx) => {
                            const uri = img.uri.startsWith('file://') ? img.uri : `file://${img.uri}`;
                            const filename = img.name || `dpr_photo_${idx + 1}.jpg`;
                            const ext = filename.split('.').pop().toLowerCase();
                            const mimeType = img.type || (ext === 'png' ? 'image/png' : 'image/jpeg');

                            formData.append('photos[]', {
                                uri: Platform.OS === 'android' ? uri : uri.replace('file://', ''),
                                name: filename,
                                type: mimeType,
                            });
                        });

                        const uploadRes = await sendFormDataViaXHR(
                            `${BASE_URL}/api/dprs/${createdDprId}/photos`,
                            formData,
                            token,
                            tokenType
                        );

                        if (!uploadRes.ok) {
                            console.warn('[DPR] Photo upload warning:', uploadRes.data);
                        }
                    } catch (photoErr) {
                        console.warn('[DPR] Photo upload failed:', photoErr);
                    }
                }

                // Show progress and wait 2 seconds before automatically submitting
                setSubmitStep('Finalizing DPR creation...');
                setSubmitProgress(0.75);
                await new Promise((resolve) => setTimeout(resolve, 2000));

                // Automatically call Submit DPR API: POST /api/dprs/:dpr/submit
                setSubmitStep('Submitting DPR...');
                setSubmitProgress(0.9);
                if (createdDprId) {
                    try {
                        const submitRes = await fetch(`${BASE_URL}/api/dprs/${createdDprId}/submit`, {
                            method: 'POST',
                            headers: {
                                Accept: 'application/json',
                                'Content-Type': 'application/json',
                                Authorization: `${tokenType} ${token}`,
                            },
                        });
                        const submitJson = await submitRes.json().catch(() => ({}));
                        console.log('[DPR] Submit API response:', submitJson);
                    } catch (submitErr) {
                        console.warn('[DPR] Submit API call failed:', submitErr);
                    }
                }

                setSubmitStep('DPR Submitted Successfully!');
                setSubmitProgress(1.0);
                await new Promise((resolve) => setTimeout(resolve, 500));

                Alert.alert('DPR Submitted \u2713', 'Daily Progress Report created and submitted successfully.', [
                    {
                        text: 'OK',
                        onPress: () => {
                            navigation?.navigate?.('Dashboard');
                        },
                    },
                ]);
            } else {
                const msg = json?.message || (json?.errors ? Object.values(json.errors).flat().join('\n') : 'Submission failed.');
                Alert.alert('Error', msg);
            }
        } catch (err) {
            Alert.alert('Network Error', err.message || 'Could not reach server.');
        } finally {
            setSubmitting(false);
            setSubmitStep('');
            setSubmitProgress(0);
        }
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Light icons on the navy bar. On Android the bar is drawn under
                the translucent status bar, so the navy fills it too. */}
            <StatusBar
                barStyle="light-content"
                backgroundColor="transparent"
                translucent={Platform.OS === 'android'}
            />

            {/* App bar */}
            <View style={styles.appBar}>
                <TouchableOpacity hitSlop={hit} onPress={() => navigation?.goBack?.()}>
                    <BackChevron color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={styles.appTitle}>Daily Progress Report</Text>
                <View style={styles.appBarSpacer} />
            </View>

            <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.content}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                <FieldLabel required>Project</FieldLabel>
                <SelectField
                    value={project}
                    placeholder="Select Project"
                    onPress={() => setSheet('project')}
                    error={showErrors && !project}
                />

                <FieldLabel required>Tower / Unit</FieldLabel>
                <SelectField
                    value={tower}
                    placeholder={loadingTowers ? 'Loading towers...' : towersList.length === 0 ? 'No towers' : 'Select Tower'}
                    onPress={() => {
                        if (!loadingTowers && towersList.length === 0) return;
                        setSheet('tower');
                    }}
                    error={showErrors && !tower}
                />

                {/* Safety module data — read only */}
                <View style={styles.safetyHeader}>
                    <FieldLabel>Safety Module Data</FieldLabel>
                    <View style={styles.lockPill}>
                        <LockIcon />
                        <Text style={styles.lockText}>Non-editable</Text>
                    </View>
                </View>

                <View style={styles.readOnlyCard}>
                    {loadingSafety ? (
                        <View style={styles.safetyLoading}>
                            <ActivityIndicator color={COLORS.primary} />
                            <Text style={styles.safetyLoadingText}>Fetching safety data...</Text>
                        </View>
                    ) : parsedSnapshot && parsedSnapshot.length > 0 ? (
                        <View style={{ paddingVertical: 4 }}>
                            {parsedSnapshot.map((item) => {
                                if (item.type === 'header') {
                                    return (
                                        <Text key={item.id} style={styles.snapshotHeader}>
                                            {item.text}
                                        </Text>
                                    );
                                }
                                if (item.type === 'footer') {
                                    return (
                                        <Text key={item.id} style={styles.snapshotFooter}>
                                            {item.text}
                                        </Text>
                                    );
                                }
                                if (item.type === 'spacer') {
                                    return <View key={item.id} style={styles.snapshotSpacer} />;
                                }
                                if (item.type === 'row') {
                                    return (
                                        <View key={item.id} style={styles.safetyRow}>
                                            <Text style={styles.safetyLabel}>{item.label}</Text>
                                            <Text style={styles.safetyValue}>{item.value}</Text>
                                        </View>
                                    );
                                }
                                return (
                                    <Text key={item.id} style={styles.snapshotRawLine}>
                                        {item.text}
                                    </Text>
                                );
                            })}
                        </View>
                    ) : (
                        <Text style={styles.safetyEmpty}>
                            Select a project and tower to load the safety screen data.
                        </Text>
                    )}
                </View>

                {/* Note */}
                <FieldLabel optional>Note</FieldLabel>
                <View style={styles.textAreaWrap}>
                    <TextInput
                        style={styles.textArea}
                        placeholder="Add today's progress notes..."
                        placeholderTextColor={COLORS.muted}
                        value={note}
                        onChangeText={setNote}
                        maxLength={MAX_NOTE}
                        multiline
                        textAlignVertical="top"
                    />
                    <Text style={styles.counter}>
                        {note.length}/{MAX_NOTE}
                    </Text>
                </View>

                {/* Image attachments */}
                <FieldLabel optional>Image Attachments</FieldLabel>
                <Text style={styles.helper}>Add up to {MAX_IMAGES} site photos for today.</Text>

                <View style={styles.tileRow}>
                    <TouchableOpacity activeOpacity={0.8} style={styles.tile} onPress={handleTakePhoto}>
                        <View style={[styles.tileIcon, { backgroundColor: COLORS.greenTint }]}>
                            <CameraIcon />
                        </View>
                        <Text style={styles.tileLabel}>{'Take\nPhoto'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity activeOpacity={0.8} style={styles.tile} onPress={handleChooseGallery}>
                        <View style={[styles.tileIcon, { backgroundColor: COLORS.purpleTint }]}>
                            <GalleryIcon />
                        </View>
                        <Text style={styles.tileLabel}>{'Choose\nfrom Gallery'}</Text>
                    </TouchableOpacity>
                </View>

                {images.length > 0 && (
                    <View style={styles.thumbGrid}>
                        {images.map((image) => (
                            <View key={image.id} style={styles.thumbWrap}>
                                {image.uri ? (
                                    <Image source={{ uri: image.uri }} style={styles.thumb} />
                                ) : (
                                    <View style={styles.thumb}>
                                        <GalleryIcon color={COLORS.muted} />
                                    </View>
                                )}
                                <TouchableOpacity
                                    style={styles.thumbRemove}
                                    hitSlop={hit}
                                    onPress={() => removeImage(image.id)}
                                >
                                    <CloseIcon />
                                </TouchableOpacity>
                                <Text style={styles.thumbName} numberOfLines={1}>
                                    {image.name}
                                </Text>
                            </View>
                        ))}
                    </View>
                )}
            </ScrollView>

            {/* Footer action */}
            <View style={styles.footer}>
                <TouchableOpacity
                    activeOpacity={0.9}
                    style={[styles.submitButton, !isValid && styles.submitDisabled]}
                    onPress={() => {
                        if (!isValid) {
                            setShowErrors(true);
                            return;
                        }
                        handleSubmit();
                    }}
                >
                    <Text style={styles.submitText}>{submitting ? 'Submitting...' : 'Submit DPR'}</Text>
                </TouchableOpacity>
            </View>

            {/* Bottom navigation — shared component */}
            <BottomTabBar
                active="Sites"
                onNavigate={(route) => navigation?.navigate?.(route)}
            />

            <OptionSheet
                visible={sheet === 'project'}
                title="Select Project"
                options={projectOptions}
                selected={project}
                onSelect={(val) => {
                    setProject(val);
                    SecureStore.setItemAsync('selected_project', JSON.stringify({ name: val })).catch(() => { });
                }}
                onClose={() => setSheet(null)}
            />
            <OptionSheet
                visible={sheet === 'tower'}
                title="Select Tower"
                options={towersList}
                selected={tower}
                onSelect={setTower}
                onClose={() => setSheet(null)}
            />

            {/* Progress overlay modal */}
            <Modal visible={submitting} transparent animationType="fade">
                <View style={styles.progressBackdrop}>
                    <View style={styles.progressCard}>
                        <ActivityIndicator size="large" color={COLORS.primary} style={{ marginBottom: 16 }} />
                        <Text style={styles.progressTitle}>Processing DPR</Text>
                        <Text style={styles.progressStepText}>{submitStep}</Text>
                        <View style={styles.progressBarBg}>
                            <View style={[styles.progressBarFill, { width: `${Math.round(submitProgress * 100)}%` }]} />
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const hit = { top: 10, bottom: 10, left: 10, right: 10 };

/* -------------------------------------------------------------------------- */
/*  Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
    // Navy, so the iOS notch area above the bar matches it.
    safe: { flex: 1, backgroundColor: HEADER_BG },

    // Everything below the bar stays white.
    scroll: { flex: 1, backgroundColor: COLORS.screen },

    appBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: STATUS_BAR_HEIGHT + 14,
        paddingBottom: 16,
        backgroundColor: HEADER_BG,
    },
    appTitle: { fontSize: 18, fontWeight: '800', color: '#FFFFFF' },
    appBarSpacer: { width: 22 },

    content: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 24 },

    /* Fields */
    label: { fontSize: 13, fontWeight: '700', color: COLORS.title, marginTop: 18, marginBottom: 7 },
    asterisk: { color: COLORS.required, fontWeight: '700' },
    optional: { color: COLORS.body, fontWeight: '400' },
    helper: { fontSize: 12.5, color: COLORS.body, marginTop: -3, marginBottom: 10 },

    field: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 46,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        backgroundColor: COLORS.card,
    },
    fieldError: { borderColor: COLORS.required },
    fieldText: { flex: 1, fontSize: 14, color: COLORS.title },
    fieldPlaceholder: { color: COLORS.muted },

    /* Safety block */
    safetyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    lockPill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 5,
        backgroundColor: COLORS.readOnlyBg,
        borderWidth: 1,
        borderColor: COLORS.border,
        marginTop: 11,
    },
    lockText: { fontSize: 10.5, fontWeight: '600', color: COLORS.muted, marginLeft: 5 },
    readOnlyCard: {
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        backgroundColor: COLORS.readOnlyBg,
        paddingHorizontal: 14,
        paddingVertical: 4,
    },
    safetyRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingVertical: 11,
    },
    safetyRowDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
    safetyLabel: { fontSize: 13, color: COLORS.body, marginRight: 14 },
    safetyValue: { flex: 1, fontSize: 13, fontWeight: '600', color: COLORS.title, textAlign: 'right' },
    safetyLoading: { flexDirection: 'row', alignItems: 'center', paddingVertical: 24 },
    safetyLoadingText: { fontSize: 13, color: COLORS.body, marginLeft: 10 },
    safetyEmpty: { fontSize: 13, color: COLORS.muted, paddingVertical: 22, textAlign: 'center' },
    snapshotText: { fontSize: 13, color: COLORS.title, lineHeight: 20, fontWeight: '500' },
    snapshotHeader: {
        fontSize: 13.5,
        fontWeight: '700',
        color: COLORS.primary,
        paddingTop: 8,
        paddingBottom: 8,
        marginBottom: 4,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    snapshotFooter: {
        fontSize: 11,
        fontWeight: '500',
        color: COLORS.muted,
        paddingTop: 10,
        paddingBottom: 6,
        textAlign: 'right',
        fontStyle: 'italic',
    },
    snapshotSpacer: { height: 6 },
    snapshotRawLine: { fontSize: 13, color: COLORS.title, paddingVertical: 4 },

    /* Note */
    textAreaWrap: {
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 8,
        padding: 12,
        backgroundColor: COLORS.card,
    },
    textArea: { height: 84, fontSize: 14, color: COLORS.title, padding: 0 },
    counter: { alignSelf: 'flex-end', fontSize: 11.5, color: COLORS.muted, marginTop: 6 },

    /* Attachments */
    tileRow: { flexDirection: 'row' },
    tile: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 14,
        marginHorizontal: 4,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        backgroundColor: COLORS.card,
    },
    tileIcon: { width: 42, height: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
    tileLabel: {
        marginTop: 9,
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.title,
        textAlign: 'center',
        lineHeight: 16,
    },
    thumbGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 },
    thumbWrap: { width: '33.33%', paddingHorizontal: 4, marginBottom: 12 },
    thumb: {
        height: 74,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: COLORS.border,
        backgroundColor: COLORS.readOnlyBg,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    thumbRemove: {
        position: 'absolute',
        top: -6,
        right: -2,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: COLORS.red,
        alignItems: 'center',
        justifyContent: 'center',
    },
    thumbName: { fontSize: 10.5, color: COLORS.body, marginTop: 5, textAlign: 'center' },

    /* Option sheet */
    backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)', justifyContent: 'center', padding: 28 },
    sheet: { backgroundColor: COLORS.card, borderRadius: 14, paddingVertical: 8, maxHeight: '65%' },
    sheetTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: COLORS.title,
        paddingHorizontal: 18,
        paddingVertical: 12,
    },
    sheetRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingVertical: 13,
        borderTopWidth: 1,
        borderTopColor: COLORS.border,
    },
    sheetText: { fontSize: 14, color: COLORS.body, flex: 1 },
    sheetTextActive: { color: COLORS.primary, fontWeight: '700' },
    sheetCheck: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary, marginLeft: 12 },

    /* Footer */
    footer: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: COLORS.card },
    submitButton: {
        height: 48,
        borderRadius: 8,
        backgroundColor: COLORS.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitDisabled: { backgroundColor: COLORS.disabled },
    submitText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },

    /* Icon primitives */
    iconTouch: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
    chevronLeft: {
        width: 10,
        height: 10,
        borderLeftWidth: 2,
        borderBottomWidth: 2,
        transform: [{ rotate: '45deg' }],
        marginLeft: 4,
    },
    chevronDown: {
        width: 9,
        height: 9,
        borderRightWidth: 1.8,
        borderBottomWidth: 1.8,
        transform: [{ rotate: '45deg' }],
        marginBottom: 4,
    },

    lockBox: { width: 11, height: 13, alignItems: 'center', justifyContent: 'flex-end' },
    lockShackle: {
        width: 7,
        height: 6,
        borderWidth: 1.4,
        borderBottomWidth: 0,
        borderTopLeftRadius: 4,
        borderTopRightRadius: 4,
    },
    lockBody: { width: 11, height: 7, borderRadius: 1.5, marginTop: -0.5 },

    tileIconBox: { width: 22, height: 20, alignItems: 'center', justifyContent: 'center' },
    cameraBump: { position: 'absolute', top: 1, width: 7, height: 3, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
    cameraBody: {
        width: 19,
        height: 14,
        borderWidth: 1.6,
        borderRadius: 3,
        marginTop: 4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cameraLens: { width: 7, height: 7, borderRadius: 4, borderWidth: 1.5 },
    galleryFrame: {
        width: 19,
        height: 16,
        borderWidth: 1.6,
        borderRadius: 3,
        overflow: 'hidden',
        justifyContent: 'flex-end',
    },
    gallerySun: { position: 'absolute', top: 2.5, left: 3, width: 3.5, height: 3.5, borderRadius: 2 },
    galleryHill: {
        width: 0,
        height: 0,
        alignSelf: 'center',
        borderLeftWidth: 6,
        borderRightWidth: 6,
        borderBottomWidth: 7,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
    },

    /* Progress modal */
    progressBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(17,24,39,0.6)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    progressCard: {
        width: '100%',
        backgroundColor: COLORS.card,
        borderRadius: 16,
        padding: 24,
        alignItems: 'center',
        elevation: 8,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 10,
    },
    progressTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.title,
        marginBottom: 6,
    },
    progressStepText: {
        fontSize: 13.5,
        color: COLORS.body,
        marginBottom: 16,
        textAlign: 'center',
    },
    progressBarBg: {
        width: '100%',
        height: 6,
        backgroundColor: COLORS.border,
        borderRadius: 3,
        overflow: 'hidden',
    },
    progressBarFill: {
        height: '100%',
        backgroundColor: COLORS.primary,
        borderRadius: 3,
    },
});

export default DailyProgresReportMainScreen;