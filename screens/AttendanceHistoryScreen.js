import React, { useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { colors, shadow } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

const summaryStats = [
    { icon: 'account-group', value: 48, label: 'Total Workforce', color: colors.blue },
    { icon: 'check-circle', value: 42, label: 'Present', color: colors.green },
    { icon: 'close-circle-outline', value: 4, label: 'Absent', color: colors.orange },
    { icon: 'calendar-remove-outline', value: 2, label: 'On Leave', color: colors.purple },
];

const records = [
    { date: '11 Aug 2026', day: 'Monday', status: 'Submitted', present: 42, absent: 4, onLeave: 2 },
    { date: '10 Aug 2026', day: 'Sunday', status: 'Submitted', present: 41, absent: 5, onLeave: 2 },
    { date: '09 Aug 2026', day: 'Saturday', status: 'Submitted', present: 40, absent: 6, onLeave: 2 },
    { date: '08 Aug 2026', day: 'Friday', status: 'Submitted', present: 43, absent: 3, onLeave: 2 },
    { date: '07 Aug 2026', day: 'Thursday', status: 'Edited', present: 39, absent: 7, onLeave: 2 },
    { date: '06 Aug 2026', day: 'Wednesday', status: 'Pending Sync', present: 41, absent: 5, onLeave: 2 },
    { date: '05 Aug 2026', day: 'Tuesday', status: 'Submitted', present: 42, absent: 4, onLeave: 2 },
];

function statusStyle(status) {
    if (status === 'Submitted') return { bg: colors.greenBg, color: colors.green, icon: null };
    if (status === 'Edited') return { bg: colors.blueLight, color: colors.blue, icon: null };
    return { bg: colors.amberBg, color: colors.amber, icon: 'sync' };
}

// route.params.site is optionally passed in (e.g. from SiteDetailScreen).
export default function AttendanceHistoryScreen({ route, navigation }) {
    const site = route?.params?.site ?? { name: 'Skyline Heights – Tower A' };
    const [selectedDate] = useState('11 Aug 2026');

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <Ionicons name="chevron-back" size={24} color={colors.white} />
                </TouchableOpacity>
                <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.headerTitle}>Attendance History</Text>
                    <View style={styles.headerSiteRow}>
                        <Text style={styles.headerSubtitle} numberOfLines={1}>
                            {site.name}
                        </Text>
                        <Ionicons name="chevron-down" size={13} color={colors.white} style={{ marginLeft: 4 }} />
                    </View>
                </View>
                <TouchableOpacity>
                    <Ionicons name="calendar-outline" size={22} color={colors.white} />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
                {/* Summary cards */}
                <View style={styles.summaryRow}>
                    {summaryStats.map((s) => (
                        <View key={s.label} style={[styles.summaryCard, shadow]}>
                            <MaterialCommunityIcons name={s.icon} size={20} color={s.color} />
                            <Text style={styles.summaryValue}>{s.value}</Text>
                            <Text style={styles.summaryLabel}>{s.label}</Text>
                        </View>
                    ))}
                </View>

                {/* Mark Attendance button */}
                <TouchableOpacity
                    style={[styles.markAttendanceButton, shadow]}
                    onPress={() => navigation.navigate('MarkAttendance', { site })}
                >
                    <Ionicons name="checkmark-done-circle-outline" size={18} color={colors.white} />
                    <Text style={styles.markAttendanceText}>Mark Attendance</Text>
                </TouchableOpacity>

                {/* Date & Filter */}
                <View style={styles.dateFilterRow}>
                    <TouchableOpacity style={[styles.datePill, shadow]}>
                        <Ionicons name="calendar-outline" size={15} color={colors.textMuted} />
                        <View style={{ marginLeft: 8 }}>
                            <Text style={styles.dateLabel}>Date</Text>
                            <Text style={styles.dateValue}>{selectedDate}</Text>
                        </View>
                        <Ionicons name="chevron-down" size={15} color={colors.textMuted} style={{ marginLeft: 10 }} />
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.filterButton, shadow]}>
                        <Feather name="filter" size={15} color={colors.textPrimary} />
                        <Text style={styles.filterText}>Filter</Text>
                    </TouchableOpacity>
                </View>

                {/* Attendance Records */}
                <Text style={styles.sectionTitle}>Attendance Records</Text>

                <View style={[styles.recordsCard, shadow]}>
                    {records.map((r, i) => {
                        const s = statusStyle(r.status);
                        return (
                            <TouchableOpacity
                                key={r.date}
                                style={[styles.recordRow, i !== records.length - 1 && styles.recordDivider]}
                            >
                                <View style={styles.recordIconWrap}>
                                    <Ionicons name="calendar-outline" size={18} color={colors.blue} />
                                </View>
                                <View style={{ flex: 1, marginLeft: 12 }}>
                                    <View style={styles.recordTopRow}>
                                        <Text style={styles.recordDate}>{r.date}</Text>
                                        <View style={[styles.statusPill, { backgroundColor: s.bg }]}>
                                            {s.icon && (
                                                <MaterialCommunityIcons
                                                    name={s.icon}
                                                    size={11}
                                                    color={s.color}
                                                    style={{ marginRight: 3 }}
                                                />
                                            )}
                                            <Text style={[styles.statusPillText, { color: s.color }]}>{r.status}</Text>
                                        </View>
                                    </View>
                                    <Text style={styles.recordDay}>{r.day}</Text>
                                    <Text style={styles.recordMeta}>
                                        Present: {r.present} &nbsp;|&nbsp; Absent: {r.absent} &nbsp;|&nbsp; On Leave: {r.onLeave}
                                    </Text>
                                </View>
                                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                            </TouchableOpacity>
                        );
                    })}

                    <View style={styles.footerRow}>
                        <View style={styles.footerLeft}>
                            <Ionicons name="information-circle-outline" size={14} color={colors.textMuted} />
                            <Text style={styles.footerText}>Showing last 30 days</Text>
                        </View>
                        <TouchableOpacity>
                            <Text style={styles.loadMoreText}>Load More</Text>
                        </TouchableOpacity>
                    </View>
                </View>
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
        paddingVertical: 14,
        backgroundColor: colors.navy,
    },
    headerTitle: { fontSize: 16.5, fontWeight: '800', color: colors.white },
    headerSiteRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
    headerSubtitle: { fontSize: 12, color: '#C9D3F0', fontWeight: '600' },

    summaryRow: {
        flexDirection: 'row',
        paddingHorizontal: 14,
        marginTop: 16,
    },
    summaryCard: {
        flex: 1,
        backgroundColor: colors.white,
        borderRadius: 14,
        alignItems: 'center',
        paddingVertical: 14,
        marginHorizontal: 6,
    },
    summaryValue: { fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginTop: 6 },
    summaryLabel: { fontSize: 9.5, color: colors.textSecondary, marginTop: 2, textAlign: 'center' },

    markAttendanceButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.blue,
        borderRadius: 12,
        marginHorizontal: 20,
        marginTop: 16,
        paddingVertical: 13,
    },
    markAttendanceText: { fontSize: 14, fontWeight: '700', color: colors.white, marginLeft: 8 },

    dateFilterRow: {
        flexDirection: 'row',
        marginHorizontal: 20,
        marginTop: 16,
    },
    datePill: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginRight: 10,
    },
    dateLabel: { fontSize: 10, color: colors.textMuted, fontWeight: '600' },
    dateValue: { fontSize: 13, color: colors.textPrimary, fontWeight: '700', marginTop: 1 },
    filterButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 16,
    },
    filterText: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginLeft: 6 },

    sectionTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
        marginHorizontal: 20,
        marginTop: 20,
        marginBottom: 10,
    },

    recordsCard: {
        backgroundColor: colors.white,
        borderRadius: 16,
        marginHorizontal: 20,
        paddingHorizontal: 14,
    },
    recordRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
    recordDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
    recordIconWrap: {
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: colors.blueLight,
        alignItems: 'center',
        justifyContent: 'center',
    },
    recordTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    recordDate: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
    recordDay: { fontSize: 11.5, color: colors.textSecondary, marginTop: 1 },
    recordMeta: { fontSize: 11, color: colors.textMuted, marginTop: 4 },

    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 20,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },
    statusPillText: { fontSize: 10, fontWeight: '700' },

    footerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 14,
    },
    footerLeft: { flexDirection: 'row', alignItems: 'center' },
    footerText: { fontSize: 11.5, color: colors.textMuted, marginLeft: 5 },
    loadMoreText: { fontSize: 12.5, fontWeight: '700', color: colors.blue },
});