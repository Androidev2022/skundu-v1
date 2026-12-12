import React, { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import { BASE_URL } from '../config';

const MAX_PHOTOS = 2;

const formatFileSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const normalizePhotoInput = (input) => {
    if (!input) return [];
    if (Array.isArray(input)) {
        return input.map((item, index) => {
            if (typeof item === 'string' && item.trim() !== '') {
                return { id: `init-${index}-${Date.now()}`, uri: item.trim(), name: `photo_${index}.jpg`, type: 'image/jpeg' };
            }
            if (item && typeof item === 'object' && typeof item.uri === 'string' && item.uri.trim() !== '') {
                return {
                    id: item.id || `init-${index}-${Date.now()}`,
                    uri: item.uri.trim(),
                    name: item.name || item.fileName || `photo_${index}.jpg`,
                    type: item.type || item.mimeType || 'image/jpeg',
                };
            }
            return null;
        }).filter(Boolean);
    }
    if (typeof input === 'string' && input.trim() !== '') {
        return [{ id: `init-${Date.now()}`, uri: input.trim(), name: 'photo.jpg', type: 'image/jpeg' }];
    }
    if (typeof input === 'object' && typeof input.uri === 'string' && input.uri.trim() !== '') {
        return [{
            id: input.id || `init-${Date.now()}`,
            uri: input.uri.trim(),
            name: input.name || input.fileName || 'photo.jpg',
            type: input.type || input.mimeType || 'image/jpeg',
        }];
    }
    return [];
};

const safeAppendFormData = (formData, key, val) => {
    if (val === null || val === undefined) return;

    if (key === 'before_photo' || key === 'after_photo') {
        let uri = '';
        let name = '';
        let type = 'image/jpeg';

        if (typeof val === 'string' && val.trim() !== '') {
            uri = val.trim();
        } else if (typeof val === 'object' && val !== null) {
            uri = typeof val.uri === 'string' ? val.uri.trim() : '';
            name = val.name || val.fileName || '';
            type = val.type || val.mimeType || 'image/jpeg';
        }

        if (!uri) return;

        if (!name) {
            const parts = uri.split('/');
            const last = parts[parts.length - 1];
            name = last && last.includes('.') ? last.split('?')[0] : `${key}_${Date.now()}.jpg`;
        }

        formData.append(key, {
            uri: String(uri),
            name: String(name),
            type: String(type),
        });
        return;
    }

    formData.append(key, String(val));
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

        xhr.onerror = (err) => reject(new Error('Network request failed'));
        xhr.ontimeout = () => reject(new Error('Network request timed out'));

        xhr.send(formData);
    });
};

function PhotoCard({ photo, onRemove }) {
    const uri = typeof photo === 'string' ? photo : photo?.uri;
    return (
        <View style={styles.photoCard}>
            {uri ? <Image source={{ uri }} style={styles.photo} /> : null}
            <TouchableOpacity style={styles.removePhoto} onPress={onRemove} hitSlop={8}>
                <Ionicons name="close" size={13} color={colors.white} />
            </TouchableOpacity>
        </View>
    );
}

function AddPhotoCard({ onPress }) {
    return (
        <TouchableOpacity style={styles.addPhotoCard} activeOpacity={0.75} onPress={onPress}>
            <Ionicons name="camera-outline" size={20} color={colors.blue} />
            <Text style={styles.addPhotoText}>Add{`\n`}Photo</Text>
        </TouchableOpacity>
    );
}

export default function AddIssueEvidence({ navigation, route }) {
    const issue = route?.params?.issue;
    const [beforePhotos, setBeforePhotos] = useState(() => {
        return normalizePhotoInput(issue?.beforePhotos || issue?.before_photo || issue?.beforePhoto);
    });
    const [afterPhotos, setAfterPhotos] = useState(() => {
        return normalizePhotoInput(issue?.afterPhotos || issue?.after_photo || issue?.afterPhoto);
    });
    const [documents, setDocuments] = useState([]);
    const [remarks, setRemarks] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const pickPhoto = async (kind) => {
        const photos = kind === 'before' ? beforePhotos : afterPhotos;
        if (photos.length >= MAX_PHOTOS) {
            Alert.alert('Photo limit', `You can attach up to ${MAX_PHOTOS} ${kind} photos.`);
            return;
        }

        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert('Permission needed', 'Allow photo-library access to add evidence photos.');
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: false,
            quality: 0.8,
            copyToCacheDirectory: true,
        });

        if (result.canceled || !result.assets?.[0]) return;
        const photo = result.assets[0];
        if (!photo || !photo.uri) return;

        const item = {
            id: `${Date.now()}-${Math.random()}`,
            uri: photo.uri,
            name: photo.fileName || photo.name || `${kind}_${Date.now()}.jpg`,
            type: photo.mimeType || photo.type || 'image/jpeg',
        };
        if (kind === 'before') setBeforePhotos((current) => [...current, item]);
        else setAfterPhotos((current) => [...current, item]);
    };

    const pickDocuments = async () => {
        const result = await DocumentPicker.getDocumentAsync({
            type: '*/*',
            multiple: true,
            copyToCacheDirectory: true,
        });
        if (result.canceled || !result.assets?.length) return;
        setDocuments((current) => [
            ...current,
            ...result.assets.map((file) => ({
                id: `${Date.now()}-${Math.random()}`,
                uri: file.uri,
                name: file.name,
                size: file.size,
                mimeType: file.mimeType,
            })),
        ]);
    };

    const handleSubmit = async () => {
        if (submitting) return;

        try {
            setSubmitting(true);
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

            const formData = new FormData();

            safeAppendFormData(formData, 'tower_id', issue?.tower_id || issue?.towerId || issue?.siteId || '1');
            safeAppendFormData(formData, 'category', issue?.category || issue?.categoryId || 'safety');
            safeAppendFormData(formData, 'title', issue?.title || '');
            safeAppendFormData(formData, 'reason', issue?.reason || issue?.description || '');

            const locationArea = issue?.location_area || issue?.location;
            if (locationArea) {
                safeAppendFormData(formData, 'location_area', locationArea);
            }
            if (issue?.reported_date) {
                safeAppendFormData(formData, 'reported_date', issue.reported_date);
            }
            if (remarks && remarks.trim()) {
                safeAppendFormData(formData, 'notes', remarks.trim());
            }

            if (beforePhotos && beforePhotos.length > 0) {
                safeAppendFormData(formData, 'before_photo', beforePhotos[0]);
            }

            if (afterPhotos && afterPhotos.length > 0) {
                safeAppendFormData(formData, 'after_photo', afterPhotos[0]);
            }

            console.log('Submitting site issue FormData parts:', formData._parts);
            const apiUrl = `${BASE_URL}/api/site-issues`;
            const response = await sendFormDataViaXHR(apiUrl, formData, token, tokenType);
            const json = await response.json();
            console.log('Create site issue API response:', json);

            if (response.ok && (json.success || json.id || json.data)) {
                Alert.alert('Issue Submitted', json.message || 'Your issue has been submitted successfully.', [
                    {
                        text: 'OK',
                        onPress: () => {
                            if (navigation?.canGoBack?.()) {
                                navigation.navigate('IssueListScreen');
                            } else {
                                navigation?.navigate?.('Dashboard');
                            }
                        },
                    },
                ]);
            } else {
                const msg = json?.message || (json?.errors ? Object.values(json.errors).flat().join('\n') : 'Failed to submit site issue.');
                Alert.alert('Submission Failed', msg);
            }
        } catch (err) {
            console.error('Error submitting site issue:', err);
            Alert.alert('Network Error', err.message || 'Unable to connect to server.');
        } finally {
            setSubmitting(false);
        }
    };

    const photoSection = (title, kind, photos, setPhotos, required = true) => (
        <>
            <Text style={styles.label}>{title} {required && <Text style={styles.required}>*</Text>}</Text>
            <View style={styles.photoRow}>
                {photos.map((photo) => (
                    <PhotoCard
                        key={photo.id}
                        photo={photo}
                        onRemove={() => setPhotos((current) => current.filter((item) => item.id !== photo.id))}
                    />
                ))}
                {photos.length < MAX_PHOTOS && <AddPhotoCard onPress={() => pickPhoto(kind)} />}
            </View>
        </>
    );

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity style={styles.headerSide} onPress={() => navigation?.goBack?.()} hitSlop={10}>
                    <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Add Evidence</Text>
                <View style={styles.headerSide} />
            </View>

            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                    {photoSection('Before Photo', 'before', beforePhotos, setBeforePhotos)}
                    {photoSection('After Photo', 'after', afterPhotos, setAfterPhotos, false)}

                    {/* <Text style={styles.label}>Additional Documents <Text style={styles.optional}>(Optional)</Text></Text>
                    {documents.map((document) => (
                        <View style={styles.documentRow} key={document.id}>
                            <Ionicons name="document-text-outline" size={21} color={colors.red} />
                            <View style={styles.documentDetails}>
                                <Text style={styles.documentName} numberOfLines={1}>{document.name}</Text>
                                {!!formatFileSize(document.size) && <Text style={styles.documentSize}>{formatFileSize(document.size)}</Text>}
                            </View>
                            <TouchableOpacity onPress={() => setDocuments((current) => current.filter((item) => item.id !== document.id))} hitSlop={10}>
                                <Ionicons name="close" size={20} color={colors.textSecondary} />
                            </TouchableOpacity>
                        </View>
                    ))} */}
                    {/* <TouchableOpacity style={styles.addDocumentButton} activeOpacity={0.75} onPress={pickDocuments}>
                        <Ionicons name="document-text-outline" size={18} color={colors.blue} />
                        <Text style={styles.addDocumentText}>Add Document</Text>
                    </TouchableOpacity> */}

                    <Text style={styles.label}>Remarks <Text style={styles.optional}>(Optional)</Text></Text>
                    <View style={styles.remarksBox}>
                        <TextInput
                            style={styles.remarksInput}
                            value={remarks}
                            onChangeText={setRemarks}
                            placeholder="Enter any additional remarks..."
                            placeholderTextColor={colors.textMuted}
                            multiline
                            maxLength={250}
                            textAlignVertical="top"
                        />
                        <Text style={styles.counter}>{remarks.length}/250</Text>
                    </View>

                    <View style={styles.footer}>
                        <TouchableOpacity style={styles.backButton} activeOpacity={0.8} onPress={() => navigation?.goBack?.()}>
                            <Text style={styles.backText}>Back</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.submitButton, submitting && { opacity: 0.7 }]} activeOpacity={0.85} onPress={handleSubmit} disabled={submitting}>
                            {submitting ? (
                                <ActivityIndicator size="small" color={colors.white} />
                            ) : (
                                <Text style={styles.submitText}>Submit Issue</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>

            <BottomTabBar active="Sites" onNavigate={(routeName) => navigation?.navigate?.(routeName)} />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.white },
    flex: { flex: 1 },
    header: { height: 54, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border },
    headerSide: { width: 92, height: 34, justifyContent: 'center' },
    headerTitle: { fontSize: 16.5, fontWeight: '800', color: colors.textPrimary },
    draftButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
    draftText: { fontSize: 13, fontWeight: '700', color: colors.blue },
    content: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 104 },
    label: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 15, marginBottom: 8 },
    required: { color: colors.red },
    optional: { fontWeight: '500', color: colors.textSecondary },
    photoRow: { flexDirection: 'row', gap: 10 },
    photoCard: { width: 70, height: 70, borderRadius: 6, overflow: 'visible' },
    photo: { width: '100%', height: '100%', borderRadius: 6, backgroundColor: colors.border },
    removePhoto: { position: 'absolute', right: -5, top: -5, height: 18, width: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.textPrimary, borderWidth: 1.5, borderColor: colors.white },
    addPhotoCard: { width: 92, height: 70, borderRadius: 6, borderWidth: 1, borderColor: '#BBD0FF', alignItems: 'center', justifyContent: 'center' },
    addPhotoText: { marginTop: 1, fontSize: 11, lineHeight: 13, fontWeight: '700', textAlign: 'center', color: colors.blue },
    documentRow: { minHeight: 42, marginBottom: 7, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
    documentDetails: { flex: 1, paddingVertical: 6 },
    documentName: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
    documentSize: { marginTop: 1, fontSize: 10.5, color: colors.textSecondary },
    addDocumentButton: { height: 38, borderWidth: 1, borderColor: '#BBD0FF', borderRadius: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
    addDocumentText: { fontSize: 12, fontWeight: '700', color: colors.blue },
    remarksBox: { height: 76, borderWidth: 1, borderColor: colors.border, borderRadius: 6, position: 'relative' },
    remarksInput: { flex: 1, paddingHorizontal: 11, paddingTop: 9, paddingBottom: 20, fontSize: 12, color: colors.textPrimary },
    counter: { position: 'absolute', right: 9, bottom: 7, fontSize: 10.5, color: colors.textMuted },
    footer: { flexDirection: 'row', gap: 8, marginTop: 24 },
    backButton: { flex: 1, height: 42, borderWidth: 1.5, borderColor: '#8DAFFF', borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    backText: { fontSize: 12.5, fontWeight: '800', color: colors.blue },
    submitButton: { flex: 1.35, height: 42, backgroundColor: colors.blue, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
    submitText: { fontSize: 12.5, fontWeight: '800', color: colors.white },
});