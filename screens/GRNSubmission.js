import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Alert,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as DocumentPicker from 'expo-document-picker';

import { colors } from '../theme';

// NOTE: Requires these packages.
// npx expo install @react-native-community/datetimepicker expo-document-picker

const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const formatDate = (date) =>
    `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

export default function GRNSubmission({ navigation }) {
    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    const [receivedDate, setReceivedDate] = useState(null);
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [tempDate, setTempDate] = useState(new Date());

    const [supplier, setSupplier] = useState('HydroTech Services');
    const [invoiceNumber, setInvoiceNumber] = useState('INV-4587/2025');
    const [grnSignedBy, setGrnSignedBy] = useState(
        'Rohit Singh (SI), Client Store Incharge'
    );

    const [invoiceFile, setInvoiceFile] = useState({
        name: 'Invoice_INV-4587.pdf',
    });

    const [grnFile, setGrnFile] = useState({
        name: 'GRN_Signed_12082025.pdf',
    });

    const [remarks, setRemarks] = useState('');

    /* ----------------------------------------------
       DATE PICKER
    ---------------------------------------------- */

    const openDatePicker = () => {
        setTempDate(receivedDate ?? new Date());
        setShowDatePicker(true);
    };

    // Android shows its own dialog and fires once.
    // iOS keeps the calendar mounted until we confirm.
    const onDateChange = (event, selectedDate) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);

            if (event.type === 'set' && selectedDate) {
                setReceivedDate(selectedDate);
            }
            return;
        }

        if (selectedDate) {
            setTempDate(selectedDate);
        }
    };

    const confirmDate = () => {
        setReceivedDate(tempDate);
        setShowDatePicker(false);
    };

    /* ----------------------------------------------
       FILE UPLOADS
    ---------------------------------------------- */

    const pickFile = async (setFile) => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['application/pdf', 'image/*'],
                copyToCacheDirectory: true,
            });

            if (result.canceled) return;

            const asset = result.assets?.[0];

            if (asset) {
                setFile({
                    name: asset.name,
                    uri: asset.uri,
                    mimeType: asset.mimeType,
                    size: asset.size,
                });
            }
        } catch (error) {
            Alert.alert(
                'Upload Failed',
                'The file could not be attached. Please try again.'
            );
        }
    };

    /* ----------------------------------------------
       SUBMIT
    ---------------------------------------------- */

    const handleSubmit = () => {
        if (!receivedDate) {
            Alert.alert('Required', 'Please select the material received date.');
            return;
        }

        if (!supplier.trim()) {
            Alert.alert('Required', 'Please enter the supplier or contractor.');
            return;
        }

        if (!invoiceNumber.trim()) {
            Alert.alert('Required', 'Please enter the invoice number.');
            return;
        }

        if (!invoiceFile) {
            Alert.alert('Required', 'Please upload the invoice.');
            return;
        }

        if (!grnSignedBy.trim()) {
            Alert.alert('Required', 'Please enter who signed the GRN.');
            return;
        }

        if (!grnFile) {
            Alert.alert('Required', 'Please upload the signed GRN.');
            return;
        }

        // =============================================
        // TODO: CONNECT YOUR BACKEND API HERE
        // =============================================
        // Files are local URIs, so send them as multipart
        // form data rather than JSON.
        /*
        const form = new FormData();
        form.append('receivedDate', receivedDate.toISOString());
        form.append('supplier', supplier.trim());
        form.append('invoiceNumber', invoiceNumber.trim());
        form.append('grnSignedBy', grnSignedBy.trim());
        form.append('remarks', remarks.trim());
        form.append('invoice', {
          uri: invoiceFile.uri,
          name: invoiceFile.name,
          type: invoiceFile.mimeType,
        });
        form.append('grn', {
          uri: grnFile.uri,
          name: grnFile.name,
          type: grnFile.mimeType,
        });

        await fetch('https://your-api.com/api/grn', {
          method: 'POST',
          body: form,
        });
        */

        Alert.alert(
            'Submitted',
            'Invoice and GRN have been submitted.',
            [
                {
                    text: 'OK',
                    onPress: () =>
                        // Clear the checklist / GRN screens from the
                        // stack so back doesn't return to a submitted form.
                        navigation.reset({
                            index: 0,
                            routes: [{ name: 'Dashboard' }],
                        }),
                },
            ]
        );
    };

    /* ----------------------------------------------
       UI
    ---------------------------------------------- */

    return (
        <SafeAreaView
            style={styles.safe}
            edges={['top', 'left', 'right']}
        >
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
                        size={24}
                        color={colors.textPrimary}
                    />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>
                    Invoice / GRN Submission
                </Text>

                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={openDatePicker}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons
                        name="calendar-outline"
                        size={21}
                        color={colors.blue}
                    />
                </TouchableOpacity>
            </View>

            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={[styles.scrollContent, { paddingBottom: 36 + insets.bottom }]}
                    keyboardShouldPersistTaps="handled"
                >
                    {/* Material Received Date */}
                    <View style={styles.field}>
                        <Text style={styles.label}>
                            Material Received Date{' '}
                            <Text style={styles.required}>*</Text>
                        </Text>

                        <TouchableOpacity
                            style={styles.dateBox}
                            activeOpacity={0.7}
                            onPress={openDatePicker}
                        >
                            <Text
                                style={[
                                    styles.dateText,
                                    !receivedDate && styles.placeholder,
                                ]}
                            >
                                {receivedDate
                                    ? formatDate(receivedDate)
                                    : 'Select date'}
                            </Text>

                            <Ionicons
                                name="calendar-outline"
                                size={18}
                                color={colors.blue}
                            />
                        </TouchableOpacity>
                    </View>

                    {/* Supplier / Contractor */}
                    <View style={styles.field}>
                        <Text style={styles.label}>
                            Supplier / Contractor{' '}
                            <Text style={styles.required}>*</Text>
                        </Text>

                        <TextInput
                            style={styles.input}
                            value={supplier}
                            onChangeText={setSupplier}
                            placeholder="Enter supplier or contractor"
                            placeholderTextColor={colors.textMuted}
                            returnKeyType="next"
                        />
                    </View>

                    {/* Invoice Number */}
                    <View style={styles.field}>
                        <Text style={styles.label}>
                            Invoice Number{' '}
                            <Text style={styles.required}>*</Text>
                        </Text>

                        <TextInput
                            style={styles.input}
                            value={invoiceNumber}
                            onChangeText={setInvoiceNumber}
                            placeholder="Enter invoice number"
                            placeholderTextColor={colors.textMuted}
                            autoCapitalize="characters"
                            returnKeyType="next"
                        />
                    </View>

                    {/* Upload Invoice */}
                    <UploadField
                        label="Upload Invoice (PDF/Image)"
                        file={invoiceFile}
                        onPick={() => pickFile(setInvoiceFile)}
                        onClear={() => setInvoiceFile(null)}
                    />

                    {/* GRN Signed By */}
                    <View style={styles.field}>
                        <Text style={styles.label}>
                            GRN Signed By{' '}
                            <Text style={styles.required}>*</Text>
                        </Text>

                        <TextInput
                            style={styles.input}
                            value={grnSignedBy}
                            onChangeText={setGrnSignedBy}
                            placeholder="Name and designation"
                            placeholderTextColor={colors.textMuted}
                            returnKeyType="next"
                        />
                    </View>

                    {/* Upload GRN */}
                    <UploadField
                        label="Upload GRN (PDF/Image)"
                        file={grnFile}
                        onPick={() => pickFile(setGrnFile)}
                        onClear={() => setGrnFile(null)}
                    />

                    {/* Remarks */}
                    <View style={styles.field}>
                        <Text style={styles.label}>
                            Remarks (Optional)
                        </Text>

                        <View style={styles.remarksContainer}>
                            <TextInput
                                style={styles.remarksInput}
                                value={remarks}
                                onChangeText={setRemarks}
                                placeholder="Enter remarks..."
                                placeholderTextColor={colors.textMuted}
                                multiline
                                maxLength={200}
                                textAlignVertical="top"
                            />

                            <Text style={styles.characterCount}>
                                {remarks.length}/200
                            </Text>
                        </View>
                    </View>

                    {/* Submit */}
                    <TouchableOpacity
                        style={styles.submitButton}
                        activeOpacity={0.85}
                        onPress={handleSubmit}
                    >
                        <Text style={styles.submitText}>
                            Submit
                        </Text>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>

            {/* ----------------------------------------------
                DATE PICKER
                Android renders its own dialog, so it is
                mounted bare. iOS gets a bottom sheet.
            ---------------------------------------------- */}

            {showDatePicker && Platform.OS === 'android' && (
                <DateTimePicker
                    value={receivedDate ?? new Date()}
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
                                    Material Received Date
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

function UploadField({ label, file, onPick, onClear }) {
    return (
        <View style={styles.field}>
            <Text style={styles.label}>
                {label}{' '}
                <Text style={styles.required}>*</Text>
            </Text>

            <TouchableOpacity
                style={styles.uploadBox}
                activeOpacity={0.7}
                onPress={onPick}
            >
                <Ionicons
                    name={
                        file
                            ? 'document-text-outline'
                            : 'cloud-upload-outline'
                    }
                    size={18}
                    color={file ? colors.blue : colors.textMuted}
                />

                <Text
                    style={[
                        styles.uploadText,
                        !file && styles.placeholder,
                    ]}
                    numberOfLines={1}
                >
                    {file ? file.name : 'Tap to attach a PDF or image'}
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

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: colors.white,
    },

    flex: {
        flex: 1,
    },

    scrollContent: {
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 36,
    },

    /* Header */
    header: {
        height: 54,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        backgroundColor: colors.white,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    headerButton: {
        width: 32,
        height: 32,
        alignItems: 'center',
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    /* Fields */
    field: {
        marginBottom: 16,
    },

    label: {
        fontSize: 12.5,
        fontWeight: '700',
        color: colors.textSecondary,
        marginBottom: 7,
    },

    required: {
        color: colors.red,
        fontWeight: '700',
    },

    input: {
        height: 44,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        fontSize: 13.5,
        fontWeight: '600',
        color: colors.textPrimary,
        paddingVertical: 0,
    },

    dateBox: {
        height: 44,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    dateText: {
        fontSize: 13.5,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    placeholder: {
        fontWeight: '500',
        color: colors.textMuted,
    },

    /* Uploads */
    uploadBox: {
        minHeight: 44,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 11,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
    },

    uploadText: {
        flex: 1,
        fontSize: 13,
        fontWeight: '600',
        color: colors.textPrimary,
    },

    /* Remarks */
    remarksContainer: {
        height: 86,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        position: 'relative',
    },

    remarksInput: {
        flex: 1,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: 22,
        fontSize: 13,
        lineHeight: 18,
        color: colors.textPrimary,
    },

    characterCount: {
        position: 'absolute',
        right: 10,
        bottom: 6,
        fontSize: 10.5,
        color: colors.textMuted,
    },

    /* Submit */
    submitButton: {
        height: 50,
        borderRadius: 8,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 6,
    },

    submitText: {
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