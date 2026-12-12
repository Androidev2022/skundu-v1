import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

const weatherOptions = [
    { key: 'sunny', label: 'Sunny', icon: 'weather-sunny' },
    { key: 'cloudy', label: 'Cloudy', icon: 'weather-cloudy' },
    { key: 'rainy', label: 'Rainy', icon: 'weather-rainy' },
];

// route.params.site is passed in from SiteDetailScreen when the
// "Daily Progress Report" row is tapped.
export default function DailyProgressReportScreen({ route, navigation }) {
    const site = route?.params?.site ?? { name: 'Skyline Heights – Tower A' };

    const [workSummary, setWorkSummary] = useState('');
    const [manpower, setManpower] = useState('');
    const [materialsUsed, setMaterialsUsed] = useState('');
    const [remarks, setRemarks] = useState('');
    const [weather, setWeather] = useState('sunny');

    const today = new Date();
    const dateLabel = today.toLocaleDateString('en-US', {
        weekday: 'long',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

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
                <View style={{ marginLeft: 14, flex: 1 }}>
                    <Text style={styles.headerTitle}>Daily Progress Report</Text>
                    <Text style={styles.headerSubtitle} numberOfLines={1}>
                        {site.name}
                    </Text>
                </View>
                <TouchableOpacity>
                    <Feather name="more-vertical" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
                {/* Date */}
                <View style={styles.dateRow}>
                    <Ionicons name="calendar-outline" size={16} color={colors.blue} />
                    <Text style={styles.dateText}>{dateLabel}</Text>
                </View>

                {/* Work Summary */}
                <View style={[styles.card, shadow]}>
                    <Text style={styles.fieldLabel}>Work Summary</Text>
                    <TextInput
                        style={styles.textArea}
                        placeholder="Describe today's work progress..."
                        placeholderTextColor={colors.textMuted}
                        value={workSummary}
                        onChangeText={setWorkSummary}
                        multiline
                        numberOfLines={4}
                    />
                </View>

                {/* Manpower & Weather */}
                <View style={[styles.card, shadow]}>
                    <Text style={styles.fieldLabel}>Manpower on Site</Text>
                    <View style={styles.inputWrapper}>
                        <MaterialCommunityIcons name="account-group-outline" size={18} color={colors.textMuted} />
                        <TextInput
                            style={styles.input}
                            placeholder="Number of workers"
                            placeholderTextColor={colors.textMuted}
                            value={manpower}
                            onChangeText={setManpower}
                            keyboardType="number-pad"
                        />
                    </View>

                    <Text style={[styles.fieldLabel, { marginTop: 18 }]}>Weather Conditions</Text>
                    <View style={styles.weatherRow}>
                        {weatherOptions.map((w) => {
                            const active = w.key === weather;
                            return (
                                <TouchableOpacity
                                    key={w.key}
                                    style={[styles.weatherPill, active && styles.weatherPillActive]}
                                    onPress={() => setWeather(w.key)}
                                >
                                    <MaterialCommunityIcons
                                        name={w.icon}
                                        size={18}
                                        color={active ? colors.blue : colors.textMuted}
                                    />
                                    <Text style={[styles.weatherPillText, active && styles.weatherPillTextActive]}>
                                        {w.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                </View>

                {/* Materials Used */}
                <View style={[styles.card, shadow]}>
                    <Text style={styles.fieldLabel}>Materials Used</Text>
                    <TextInput
                        style={styles.textArea}
                        placeholder="e.g. Cement – 40 bags, Steel – 2 tons"
                        placeholderTextColor={colors.textMuted}
                        value={materialsUsed}
                        onChangeText={setMaterialsUsed}
                        multiline
                        numberOfLines={3}
                    />
                </View>

                {/* Photos */}
                <View style={[styles.card, shadow]}>
                    <Text style={styles.fieldLabel}>Site Photos</Text>
                    <TouchableOpacity style={styles.photoUpload}>
                        <Ionicons name="camera-outline" size={22} color={colors.blue} />
                        <Text style={styles.photoUploadText}>Add photos</Text>
                    </TouchableOpacity>
                </View>

                {/* Remarks / Issues */}
                <View style={[styles.card, shadow]}>
                    <Text style={styles.fieldLabel}>Issues / Remarks</Text>
                    <TextInput
                        style={styles.textArea}
                        placeholder="Any delays, safety concerns, or notes..."
                        placeholderTextColor={colors.textMuted}
                        value={remarks}
                        onChangeText={setRemarks}
                        multiline
                        numberOfLines={3}
                    />
                </View>

                <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
                    <Ionicons name="checkmark-circle-outline" size={18} color={colors.white} />
                    <Text style={styles.submitText}>Submit Report</Text>
                </TouchableOpacity>
            </ScrollView>

            <BottomTabBar active="MySites" onNavigate={(route) => navigation.navigate(route)} />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: colors.white,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    headerTitle: { fontSize: 15.5, fontWeight: '800', color: colors.textPrimary },
    headerSubtitle: { fontSize: 12, color: colors.blue, marginTop: 2, fontWeight: '600' },

    dateRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 20,
        marginTop: 16,
    },
    dateText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginLeft: 6 },

    card: {
        backgroundColor: colors.white,
        borderRadius: 16,
        marginHorizontal: 20,
        marginTop: 14,
        padding: 16,
    },
    fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginBottom: 10 },

    textArea: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
        padding: 12,
        fontSize: 14,
        color: colors.textPrimary,
        textAlignVertical: 'top',
        minHeight: 90,
        backgroundColor: colors.bg,
    },

    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 48,
        backgroundColor: colors.bg,
    },
    input: { flex: 1, fontSize: 14, color: colors.textPrimary, marginLeft: 8 },

    weatherRow: { flexDirection: 'row' },
    weatherPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 20,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginRight: 8,
        backgroundColor: colors.bg,
    },
    weatherPillActive: { borderColor: colors.blue, backgroundColor: colors.blueLight },
    weatherPillText: { fontSize: 12.5, fontWeight: '600', color: colors.textMuted, marginLeft: 6 },
    weatherPillTextActive: { color: colors.blue },

    photoUpload: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: colors.blue,
        borderStyle: 'dashed',
        borderRadius: 12,
        paddingVertical: 18,
        backgroundColor: colors.blueLight,
    },
    photoUploadText: { fontSize: 13.5, fontWeight: '700', color: colors.blue, marginLeft: 8 },

    submitButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.blue,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 20,
        paddingVertical: 15,
    },
    submitText: { color: colors.white, fontSize: 14.5, fontWeight: '700', marginLeft: 8 },
});