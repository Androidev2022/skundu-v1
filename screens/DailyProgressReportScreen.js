import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

const summaryStats = [
    { icon: 'account-group', value: 48, label: 'Workers Deployed', color: colors.green },
    { icon: 'clipboard-check-outline', value: 12, label: 'Tasks in Progress', color: colors.blue },
    { icon: 'check-circle-outline', value: 3, label: 'Tasks Completed', color: colors.purple },
    { icon: 'clock-outline', value: 2, label: 'Delays / Issues', color: colors.orange },
];

const initialActivities = [
    { id: 'a1', task: 'Brick Work – Level 8', planned: 120, actual: '95', uom: 'Sq.ft' },
    { id: 'a2', task: 'Steel Fixing – Level 8', planned: 600, actual: '520', uom: 'Kg' },
    { id: 'a3', task: 'Plastering – Level 7', planned: 150, actual: '130', uom: 'Sq.ft' },
    { id: 'a4', task: 'Electrical Conduit Laying', planned: 80, actual: '65', uom: 'Rft' },
    { id: 'a5', task: 'Floor Cleaning – Common Areas', planned: 1, actual: '1', uom: 'Lot' },
];

const initialPhotos = [
    'https://picsum.photos/seed/dpr1/200/200',
    'https://picsum.photos/seed/dpr2/200/200',
    'https://picsum.photos/seed/dpr3/200/200',
    'https://picsum.photos/seed/dpr4/200/200',
];

// route.params.site is passed in from SiteDetailScreen when the
// "Daily Progress Report" row is tapped.
export default function DailyProgressReportScreen({ route, navigation }) {
    const site = route?.params?.site ?? {
        name: 'Skyline Heights – Tower A',
        location: 'Kolkata, West Bengal',
    };

    const [activities, setActivities] = useState(initialActivities);
    const [notes, setNotes] = useState('');
    const [photos, setPhotos] = useState(initialPhotos);

    const today = new Date();
    const dateLabel = today.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        weekday: 'short',
    });

    const updateActual = (id, value) => {
        setActivities((prev) =>
            prev.map((a) => (a.id === id ? { ...a, actual: value } : a))
        );
    };

    const removePhoto = (uri) => {
        setPhotos((prev) => prev.filter((p) => p !== uri));
    };

    const handleSubmit = () => {
        // Hook up real submit / API call here
        navigation.goBack();
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Daily Progress Report</Text>
                <View style={{ width: 24 }} />
            </View>

            {/* Date */}
            <View style={styles.dateRow}>
                <TouchableOpacity style={styles.datePill}>
                    <Ionicons name="calendar-outline" size={15} color={colors.textPrimary} />
                    <Text style={styles.dateText}>{dateLabel}</Text>
                    <Ionicons name="chevron-down" size={15} color={colors.textMuted} />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
                {/* Site selector */}
                <TouchableOpacity style={[styles.siteCard, shadow]}>
                    <View style={styles.siteIconWrap}>
                        <MaterialCommunityIcons name="office-building" size={20} color={colors.blue} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={styles.siteName}>{site.name}</Text>
                        <Text style={styles.siteLocation}>{site.location}</Text>
                    </View>
                    <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {/* Overview Summary */}
                <Text style={styles.sectionTitle}>Overview Summary</Text>
                <View style={styles.summaryGrid}>
                    {summaryStats.map((s) => (
                        <View key={s.label} style={[styles.summaryCard, shadow]}>
                            <MaterialCommunityIcons name={s.icon} size={22} color={s.color} />
                            <Text style={styles.summaryValue}>{s.value}</Text>
                            <Text style={styles.summaryLabel}>{s.label}</Text>
                        </View>
                    ))}
                </View>

                {/* Work Progress */}
                <Text style={styles.sectionTitle}>Work Progress</Text>
                <View style={[styles.tableCard, shadow]}>
                    <View style={styles.tableHeaderRow}>
                        <Text style={[styles.tableHeaderText, styles.colTask]}>Work Activity / Task</Text>
                        <Text style={[styles.tableHeaderText, styles.colPlanned]}>Planned</Text>
                        <Text style={[styles.tableHeaderText, styles.colActual]}>Actual</Text>
                        <Text style={[styles.tableHeaderText, styles.colUom]}>UOM</Text>
                    </View>

                    {activities.map((a, i) => (
                        <View
                            key={a.id}
                            style={[styles.tableRow, i !== activities.length - 1 && styles.tableRowDivider]}
                        >
                            <Text style={[styles.taskText, styles.colTask]} numberOfLines={2}>
                                {a.task}
                            </Text>
                            <Text style={[styles.plannedText, styles.colPlanned]}>{a.planned}</Text>
                            <View style={styles.colActual}>
                                <TextInput
                                    style={styles.actualInput}
                                    value={a.actual}
                                    onChangeText={(v) => updateActual(a.id, v)}
                                    keyboardType="number-pad"
                                />
                            </View>
                            <Text style={[styles.uomText, styles.colUom]}>{a.uom}</Text>
                        </View>
                    ))}

                    <TouchableOpacity style={styles.addActivityRow}>
                        <Ionicons name="add" size={16} color={colors.blue} />
                        <Text style={styles.addActivityText}>Add Work Activity</Text>
                    </TouchableOpacity>
                </View>

                {/* Notes & Observations */}
                <Text style={styles.sectionTitle}>Notes &amp; Observations</Text>
                <View style={styles.notesWrap}>
                    <TextInput
                        style={styles.notesInput}
                        placeholder="Enter notes, observations or important updates..."
                        placeholderTextColor={colors.textMuted}
                        value={notes}
                        onChangeText={(v) => v.length <= 500 && setNotes(v)}
                        multiline
                        numberOfLines={5}
                    />
                    <Text style={styles.charCount}>{notes.length} / 500</Text>
                </View>

                {/* Photos / Attachments */}
                <Text style={styles.sectionTitle}>Photos / Attachments</Text>
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.photosRow}
                >
                    {photos.map((uri) => (
                        <View key={uri} style={styles.photoWrap}>
                            <Image source={{ uri }} style={styles.photoThumb} />
                            <TouchableOpacity style={styles.photoRemove} onPress={() => removePhoto(uri)}>
                                <Ionicons name="close" size={13} color={colors.textPrimary} />
                            </TouchableOpacity>
                        </View>
                    ))}
                    {photos.length < 6 && (
                        <TouchableOpacity style={styles.addPhotoBox}>
                            <Ionicons name="camera-outline" size={22} color={colors.blue} />
                            <Text style={styles.addPhotoText}>Add Photo</Text>
                        </TouchableOpacity>
                    )}
                </ScrollView>
                <Text style={styles.photoHint}>You can upload up to 6 photos</Text>

                {/* Actions */}
                <View style={styles.actionsRow}>
                    <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
                        <Text style={styles.cancelText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
                        <Feather name="save" size={16} color={colors.white} />
                        <Text style={styles.submitText}>Submit Report</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>

            <BottomTabBar active="Home" onNavigate={(route) => navigation.navigate(route)} />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: colors.bg,
    },
    headerTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
    saveDraft: { fontSize: 13.5, fontWeight: '700', color: colors.blue },

    dateRow: { alignItems: 'center', marginBottom: 12 },
    datePill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 20,
        paddingHorizontal: 14,
        paddingVertical: 7,
    },
    dateText: { fontSize: 12.5, fontWeight: '600', color: colors.textPrimary, marginHorizontal: 6 },

    siteCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        padding: 14,
    },
    siteIconWrap: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
    },
    siteName: { fontSize: 14.5, fontWeight: '700', color: colors.textPrimary },
    siteLocation: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },

    sectionTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
        marginHorizontal: 20,
        marginTop: 22,
        marginBottom: 10,
    },

    summaryGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: 14,
    },
    summaryCard: {
        width: '46%',
        backgroundColor: colors.white,
        borderRadius: 14,
        paddingVertical: 16,
        alignItems: 'center',
        marginHorizontal: 6,
        marginBottom: 12,
    },
    summaryValue: { fontSize: 22, fontWeight: '800', color: colors.textPrimary, marginTop: 8 },
    summaryLabel: { fontSize: 11.5, color: colors.textSecondary, marginTop: 2, textAlign: 'center' },

    tableCard: {
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        overflow: 'hidden',
    },
    tableHeaderRow: {
        flexDirection: 'row',
        backgroundColor: colors.bg,
        paddingVertical: 10,
        paddingHorizontal: 12,
    },
    tableHeaderText: { fontSize: 10.5, fontWeight: '700', color: colors.textSecondary },
    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 12,
    },
    tableRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
    colTask: { flex: 2.4, paddingRight: 6 },
    colPlanned: { flex: 1, textAlign: 'center' },
    colActual: { flex: 1.1, alignItems: 'center' },
    colUom: { flex: 0.8, textAlign: 'center' },

    taskText: { fontSize: 12.5, fontWeight: '700', color: colors.textPrimary },
    plannedText: { fontSize: 12.5, color: colors.textSecondary },
    uomText: { fontSize: 11.5, color: colors.textSecondary },
    actualInput: {
        width: '100%',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingVertical: 6,
        paddingHorizontal: 8,
        fontSize: 12.5,
        fontWeight: '700',
        color: colors.textPrimary,
        textAlign: 'center',
        backgroundColor: colors.bg,
    },

    addActivityRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 14,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },
    addActivityText: { fontSize: 13, fontWeight: '700', color: colors.blue, marginLeft: 4 },

    notesWrap: {
        marginHorizontal: 20,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 14,
        padding: 12,
    },
    notesInput: {
        fontSize: 13.5,
        color: colors.textPrimary,
        minHeight: 90,
        textAlignVertical: 'top',
    },
    charCount: { fontSize: 11, color: colors.textMuted, textAlign: 'right', marginTop: 6 },

    photosRow: { paddingHorizontal: 20 },
    photoWrap: { marginRight: 10, position: 'relative' },
    photoThumb: { width: 82, height: 82, borderRadius: 12, backgroundColor: colors.border },
    photoRemove: {
        position: 'absolute',
        top: -6,
        right: -6,
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: colors.white,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 2,
        elevation: 2,
    },
    addPhotoBox: {
        width: 82,
        height: 82,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: colors.blue,
        borderStyle: 'dashed',
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
    },
    addPhotoText: { fontSize: 10, fontWeight: '700', color: colors.blue, marginTop: 4 },
    photoHint: { fontSize: 11.5, color: colors.textMuted, marginHorizontal: 20, marginTop: 8 },

    actionsRow: {
        flexDirection: 'row',
        marginHorizontal: 20,
        marginTop: 22,
    },
    cancelButton: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingVertical: 14,
        marginRight: 10,
    },
    cancelText: { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
    submitButton: {
        flex: 1.6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.blue,
        borderRadius: 12,
        paddingVertical: 14,
    },
    submitText: { fontSize: 14, fontWeight: '700', color: colors.white, marginLeft: 8 },
});