import React, { useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import { apiFetch } from '../utils/api';
import { useIsReviewer } from '../utils/roles';

const STATUS_OPTIONS = ['Open', 'In Progress', 'Completed'];
const PHOTO_SLOTS = [
    { key: 'before_photo', label: 'Before' },
    { key: 'after_photo', label: 'After' },
];

export default function IssueDetailsUpdate({ navigation, route }) {
    const issue = route?.params?.issue ?? { id: 'ISS-00023', title: 'Excavation area not barricaded', status: 'Pending' };
    const [status, setStatus] = useState('In Progress');
    const [showStatusPicker, setShowStatusPicker] = useState(false);
    const [remarks, setRemarks] = useState('');
    // { before_photo: asset | null, after_photo: asset | null }
    const [photos, setPhotos] = useState({ before_photo: null, after_photo: null });
    const [submitting, setSubmitting] = useState(false);

    // PC / PMO can only add a general remark: no status change, no photos.
    // IssueDetails passes isPcOrPmo; the stored user's role is checked too.
    const { isReviewer, roleChecked } = useIsReviewer();
    const passedPcOrPmo = route?.params?.isPcOrPmo;
    const generalOnly = passedPcOrPmo === true || isReviewer;
    // A passed `false` may just mean IssueDetails hadn't loaded the role yet, so
    // only a passed `true` skips waiting for this screen's own role check.
    const roleKnown = roleChecked || passedPcOrPmo === true;

    // The complete endpoint only accepts an after photo.
    const isCompleting = status === 'Completed';
    const visibleSlots = isCompleting ? PHOTO_SLOTS.filter(({ key }) => key === 'after_photo') : PHOTO_SLOTS;

    const pickPhoto = async (slot) => {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) return Alert.alert('Permission needed', 'Allow photo-library access to add issue evidence.');
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5 });
        if (result.canceled || !result.assets?.[0]) return;
        setPhotos((current) => ({ ...current, [slot]: result.assets[0] }));
    };

    const submit = async () => {
        if (submitting) return;
        const targetId = issue?.id;
        if (!targetId) {
            Alert.alert('Error', 'Missing issue ID.');
            return;
        }
        if (!remarks.trim()) {
            Alert.alert('Required', 'Please enter update remarks.');
            return;
        }

        // PC / PMO -> POST /api/site-issues/{siteIssue}/updates (update_type: general, description) only
        if (generalOnly) {
            const generalForm = new FormData();
            generalForm.append('update_type', 'general');
            generalForm.append('description', remarks.trim());
            try {
                setSubmitting(true);
                const json = await apiFetch(`/api/site-issues/${targetId}/updates`, {
                    method: 'POST',
                    body: generalForm,
                });

                // A PC / PMO remark on an Open issue moves it to In Progress.
                // Already In Progress (or later) → no change.
                // TODO: move this rule to the backend so it happens in the same save.
                let statusNote = '';
                try {
                    const current = await apiFetch(`/api/site-issues/${targetId}`);
                    const currentStatus = String(current?.data?.status ?? '').toLowerCase().trim();
                    if (currentStatus === 'open') {
                        const statusForm = new FormData();
                        statusForm.append('update_type', 'status_update');
                        statusForm.append('status', 'in_progress');
                        statusForm.append('description', 'Status changed to In Progress after review remark.');
                        await apiFetch(`/api/site-issues/${targetId}/updates`, {
                            method: 'POST',
                            body: statusForm,
                        });
                        statusNote = '\n\nThe issue is now In Progress.';
                    }
                } catch (statusErr) {
                    if (statusErr?.status === 401) return;
                    console.warn('[IssueDetailsUpdate] status change after remark failed:', statusErr?.message);
                    statusNote = '\n\nThe remark was saved, but the status could not be changed to In Progress.';
                }

                Alert.alert('Update Added', (json?.message || 'Your update has been added to the issue.') + statusNote, [
                    { text: 'OK', onPress: () => navigation?.goBack?.() },
                ]);
            } catch (err) {
                if (err?.status === 401) return;
                const details = err?.data?.errors ? Object.values(err.data.errors).flat().join('\n') : '';
                const message = err?.message || 'Failed to add update.';
                Alert.alert('Error', details && details !== message ? `${message}\n\n${details}` : message);
            } finally {
                setSubmitting(false);
            }
            return;
        }

        // Completed  -> POST /api/site-issues/{siteIssue}/complete  (description, after_photo)
        // Otherwise  -> POST /api/site-issues/{siteIssue}/updates   (update_type, status, description, remarks, before_photo, after_photo)
        const formData = new FormData();
        formData.append('description', remarks.trim());
        if (!isCompleting) {
            formData.append('update_type', 'status_update');
            formData.append('status', status.toLowerCase().replace(/ /g, '_'));
            formData.append('remarks', remarks.trim());
        }

        visibleSlots.forEach(({ key }) => {
            const asset = photos[key];
            if (!asset?.uri) return;
            formData.append(key, {
                uri: asset.uri,
                name: asset.fileName || `${key}_${Date.now()}.jpg`,
                type: asset.mimeType || 'image/jpeg',
            });
        });

        const endpoint = `/api/site-issues/${targetId}/${isCompleting ? 'complete' : 'updates'}`;

        // TODO: remove debug logs once the completed-with-photo issue is resolved
        console.log('[IssueDetailsUpdate] POST', endpoint, '| status:', status);
        console.log('[IssueDetailsUpdate] fields:', JSON.stringify(
            formData.getParts?.().map((part) => ({
                field: part.fieldName,
                value: part.string ?? undefined,
                file: part.uri ? { name: part.name, type: part.type } : undefined,
            }))
        ));
        visibleSlots.forEach(({ key }) => {
            const asset = photos[key];
            if (!asset) return;
            console.log(`[IssueDetailsUpdate] ${key}:`, JSON.stringify({
                uri: asset.uri,
                fileName: asset.fileName,
                mimeType: asset.mimeType,
                sizeKB: asset.fileSize ? Math.round(asset.fileSize / 1024) : 'unknown',
                dimensions: `${asset.width}x${asset.height}`,
            }));
        });

        try {
            setSubmitting(true);
            // apiFetch adds the token and redirects to Login on 401
            const json = await apiFetch(endpoint, {
                method: 'POST',
                body: formData,
            });
            console.log('[IssueDetailsUpdate] success response:', JSON.stringify(json));
            Alert.alert('Status Updated', json?.message || 'The issue status and update have been saved.', [
                { text: 'OK', onPress: () => navigation?.goBack?.() },
            ]);
        } catch (err) {
            if (err?.status === 401) return;
            console.warn('[IssueDetailsUpdate] submit error:', 'status =', err?.status, '| message =', err?.message, '| body =', JSON.stringify(err?.data));
            // Laravel validation errors: { errors: { after_photo: ['...'] } }
            const details = err?.data?.errors ? Object.values(err.data.errors).flat().join('\n') : '';
            const message = err?.message || 'Failed to update issue status.';
            Alert.alert('Error', details && details !== message ? `${message}\n\n${details}` : message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity style={styles.headerSide} onPress={() => navigation?.goBack?.()} hitSlop={10}><Ionicons name="chevron-back" size={24} color={colors.textPrimary} /></TouchableOpacity>
                <Text style={styles.headerTitle}>{generalOnly ? 'Add Update' : 'Update Issue'}</Text>
                <View style={styles.headerSide} />
            </View>
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Text style={styles.issueId}>ID: {issue.id}</Text>
                <View style={styles.issueRow}><Text style={styles.issueTitle}>{issue.title}</Text><View style={styles.pendingPill}><Text style={styles.pendingText}>{issue.status?.toUpperCase() ?? 'PENDING'}</Text></View></View>

                {/* Status change is for site users only; PC / PMO add a general remark */}
                {roleKnown && !generalOnly && (
                    <>
                        <Text style={styles.label}>Current Status <Text style={styles.required}>*</Text></Text>
                        <TouchableOpacity style={styles.selectBox} activeOpacity={0.75} onPress={() => setShowStatusPicker(true)}><Text style={styles.selectText}>{status}</Text><Ionicons name="chevron-down" size={16} color={colors.textPrimary} /></TouchableOpacity>
                    </>
                )}

                <Text style={styles.label}>Update Remarks <Text style={styles.required}>*</Text></Text>
                <View style={styles.remarksBox}><TextInput style={styles.remarks} value={remarks} onChangeText={setRemarks} placeholder="Enter update remarks..." placeholderTextColor={colors.textMuted} multiline maxLength={250} textAlignVertical="top" /><Text style={styles.counter}>{remarks.length}/250</Text></View>

                {/* Photos are for site users only */}
                {roleKnown && !generalOnly && (<>
                <Text style={styles.label}>Add Evidence <Text style={styles.optional}>(Optional)</Text></Text>
                <View style={styles.photoRow}>
                    {visibleSlots.map(({ key, label }) => {
                        const asset = photos[key];
                        return (
                            <View style={styles.photoSlot} key={key}>
                                {asset ? (
                                    <View style={styles.photoCard}>
                                        <Image source={{ uri: asset.uri }} style={styles.photo} />
                                        <TouchableOpacity style={styles.removePhoto} onPress={() => setPhotos((current) => ({ ...current, [key]: null }))}><Ionicons name="close" size={12} color={colors.white} /></TouchableOpacity>
                                    </View>
                                ) : (
                                    <TouchableOpacity style={styles.addPhoto} onPress={() => pickPhoto(key)}><Ionicons name="camera-outline" size={19} color={colors.blue} /><Text style={styles.addPhotoText}>Add{`\n`}Photo</Text></TouchableOpacity>
                                )}
                                <Text style={styles.photoLabel}>{label}</Text>
                            </View>
                        );
                    })}
                </View>
                </>)}

                <View style={styles.footer}><TouchableOpacity style={styles.cancel} onPress={() => navigation?.goBack?.()}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity><TouchableOpacity style={[styles.submit, (submitting || !roleKnown) && styles.submitDisabled]} onPress={submit} disabled={submitting || !roleKnown}>{submitting ? <ActivityIndicator size="small" color={colors.white} /> : <Text style={styles.submitText}>{generalOnly ? 'Add Update' : 'Update Status'}</Text>}</TouchableOpacity></View>
            </ScrollView>
            <BottomTabBar active="Sites" onNavigate={(routeName) => navigation?.navigate?.(routeName)} />

            <Modal visible={showStatusPicker} transparent animationType="fade" onRequestClose={() => setShowStatusPicker(false)}>
                <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setShowStatusPicker(false)}><View style={styles.statusModal}>{STATUS_OPTIONS.map((option) => <TouchableOpacity key={option} style={styles.statusOption} onPress={() => { setStatus(option); setShowStatusPicker(false); }}><Text style={[styles.statusOptionText, option === status && styles.statusOptionActive]}>{option}</Text>{option === status && <Ionicons name="checkmark" size={19} color={colors.blue} />}</TouchableOpacity>)}</View></TouchableOpacity>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.white }, header: { height: 54, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: colors.border }, headerSide: { width: 38, height: 34, justifyContent: 'center' }, headerTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary }, content: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 102 },
    issueId: { fontSize: 11, fontWeight: '700', color: colors.textSecondary }, issueRow: { marginTop: 7, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }, issueTitle: { flex: 1, fontSize: 13, fontWeight: '800', color: colors.textPrimary }, pendingPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 5, backgroundColor: colors.amberBg }, pendingText: { fontSize: 10, fontWeight: '800', color: colors.amber },
    label: { marginTop: 17, marginBottom: 7, fontSize: 12, fontWeight: '800', color: colors.textPrimary }, required: { color: colors.red }, optional: { fontWeight: '500', color: colors.textSecondary }, selectBox: { height: 40, paddingHorizontal: 11, borderWidth: 1, borderColor: colors.border, borderRadius: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, selectText: { fontSize: 12.5, fontWeight: '600', color: colors.textPrimary },
    remarksBox: { height: 68, position: 'relative', borderWidth: 1, borderColor: colors.border, borderRadius: 6 }, remarks: { flex: 1, paddingHorizontal: 11, paddingTop: 8, paddingBottom: 20, fontSize: 12, lineHeight: 17, color: colors.textPrimary }, counter: { position: 'absolute', right: 9, bottom: 6, fontSize: 10, color: colors.textMuted }, photoRow: { flexDirection: 'row', gap: 8 }, photoSlot: { alignItems: 'center' }, photoCard: { width: 68, height: 54 }, photoLabel: { marginTop: 4, fontSize: 10, fontWeight: '700', color: colors.textSecondary }, photo: { width: '100%', height: '100%', borderRadius: 5, backgroundColor: colors.border }, removePhoto: { position: 'absolute', top: -5, right: -5, height: 17, width: 17, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.textPrimary, borderWidth: 1, borderColor: colors.white }, addPhoto: { width: 68, height: 54, borderWidth: 1, borderColor: '#BBD0FF', borderRadius: 5, alignItems: 'center', justifyContent: 'center' }, addPhotoText: { marginTop: 1, fontSize: 10, lineHeight: 11, fontWeight: '700', textAlign: 'center', color: colors.blue },
    footer: { flexDirection: 'row', gap: 7, marginTop: 18 }, cancel: { flex: 1, height: 38, borderRadius: 5, borderWidth: 1.5, borderColor: '#8DAFFF', alignItems: 'center', justifyContent: 'center' }, cancelText: { fontSize: 11.5, fontWeight: '800', color: colors.blue }, submit: { flex: 1.35, height: 38, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blue }, submitDisabled: { opacity: 0.7 }, submitText: { fontSize: 11.5, fontWeight: '800', color: colors.white },
    overlay: { flex: 1, justifyContent: 'center', padding: 28, backgroundColor: 'rgba(0,0,0,0.4)' }, statusModal: { backgroundColor: colors.white, borderRadius: 10, overflow: 'hidden' }, statusOption: { minHeight: 48, paddingHorizontal: 15, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, statusOptionText: { fontSize: 14, color: colors.textPrimary }, statusOptionActive: { fontWeight: '800', color: colors.blue },
});
