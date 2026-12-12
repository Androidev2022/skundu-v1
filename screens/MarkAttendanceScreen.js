import React, { useState, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { colors, shadow } from '../theme';

const initialWorkers = [
    { id: 'WKR-1001', name: 'Ramesh Yadav', role: 'Mason', status: 'Present', selected: true, avatar: 'https://picsum.photos/seed/ramesh/120/120' },
    { id: 'WKR-1002', name: 'Suresh Paswan', role: 'Helper', status: 'Present', selected: true, avatar: 'https://picsum.photos/seed/suresh/120/120' },
    { id: 'WKR-1003', name: 'Dinesh Kumar', role: 'Bar Bender', status: 'Absent', selected: false, avatar: 'https://picsum.photos/seed/dinesh/120/120' },
    { id: 'WKR-1004', name: 'Mohan Lal', role: 'Carpenter', status: 'Absent', selected: false, avatar: 'https://picsum.photos/seed/mohan/120/120' },
    { id: 'WKR-1005', name: 'Arun Singh', role: 'Electrician', status: 'On Leave', selected: false, avatar: 'https://picsum.photos/seed/arun/120/120' },
    { id: 'WKR-1006', name: 'Imran Khan', role: 'Labour', status: 'Present', selected: true, avatar: 'https://picsum.photos/seed/imran/120/120' },
];

const FILTERS = ['All', 'Present', 'Absent', 'On Leave'];

function statusStyle(status) {
    if (status === 'Present') return { bg: colors.greenBg, color: colors.green };
    if (status === 'Absent') return { bg: colors.amberBg, color: colors.amber };
    return { bg: colors.purpleBg, color: colors.purple };
}

// route.params.site is optionally passed in (e.g. from SiteDetailScreen).
export default function MarkAttendanceScreen({ route, navigation }) {
    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    const site = route?.params?.site ?? {
        name: 'Skyline Heights – Tower A',
        location: 'Kolkata, West Bengal',
    };

    const [workers, setWorkers] = useState(initialWorkers);
    const [search, setSearch] = useState('');
    const [activeFilter, setActiveFilter] = useState('All');

    const today = new Date();
    const dateLabel = today.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        weekday: 'short',
    });

    const counts = useMemo(() => {
        return {
            All: workers.length,
            Present: workers.filter((w) => w.status === 'Present').length,
            Absent: workers.filter((w) => w.status === 'Absent').length,
            'On Leave': workers.filter((w) => w.status === 'On Leave').length,
        };
    }, [workers]);

    const filteredWorkers = useMemo(() => {
        return workers.filter((w) => {
            const matchesFilter = activeFilter === 'All' || w.status === activeFilter;
            const matchesSearch =
                !search ||
                w.name.toLowerCase().includes(search.toLowerCase()) ||
                w.id.toLowerCase().includes(search.toLowerCase());
            return matchesFilter && matchesSearch;
        });
    }, [workers, activeFilter, search]);

    const selectedCount = workers.filter((w) => w.selected).length;
    const allSelected = filteredWorkers.length > 0 && filteredWorkers.every((w) => w.selected);

    const toggleWorker = (id) => {
        setWorkers((prev) => prev.map((w) => (w.id === id ? { ...w, selected: !w.selected } : w)));
    };

    const toggleSelectAll = () => {
        const filteredIds = filteredWorkers.map((w) => w.id);
        setWorkers((prev) =>
            prev.map((w) => (filteredIds.includes(w.id) ? { ...w, selected: !allSelected } : w))
        );
    };

    const markSelectedAs = (status) => {
        setWorkers((prev) => prev.map((w) => (w.selected ? { ...w, status } : w)));
    };

    const clearSelection = () => {
        setWorkers((prev) => prev.map((w) => ({ ...w, selected: false })));
    };

    const handleSave = () => {
        // Hook up real save / API call here
        navigation.goBack();
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity onPress={() => navigation.goBack()}>
                    <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
                <View style={{ flex: 1, alignItems: 'center' }}>
                    <Text style={styles.headerTitle}>Mark Attendance</Text>
                    <View style={styles.headerDateRow}>
                        <Text style={styles.headerDate}>{dateLabel}</Text>
                        <Ionicons name="calendar-outline" size={13} color={colors.textMuted} style={{ marginLeft: 5 }} />
                    </View>
                </View>
                <View style={styles.headerIcons}>
                    <TouchableOpacity style={{ marginRight: 14 }}>
                        <Feather name="filter" size={19} color={colors.textPrimary} />
                    </TouchableOpacity>
                    <TouchableOpacity>
                        <Feather name="more-vertical" size={19} color={colors.textPrimary} />
                    </TouchableOpacity>
                </View>
            </View>

            <ScrollView contentContainerStyle={{ paddingBottom: 12 }}>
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

                {/* Summary stats */}
                <View style={[styles.summaryCard, shadow]}>
                    <View style={styles.summaryItem}>
                        <MaterialCommunityIcons name="account-group" size={20} color={colors.blue} />
                        <Text style={styles.summaryValue}>{counts.All}</Text>
                        <Text style={styles.summaryLabel}>Total Assigned</Text>
                    </View>
                    <View style={styles.summaryItem}>
                        <Ionicons name="checkmark-circle" size={20} color={colors.green} />
                        <Text style={styles.summaryValue}>{counts.Present}</Text>
                        <Text style={styles.summaryLabel}>Present</Text>
                    </View>
                    <View style={styles.summaryItem}>
                        <Ionicons name="alert-circle" size={20} color={colors.amber} />
                        <Text style={styles.summaryValue}>{counts.Absent}</Text>
                        <Text style={styles.summaryLabel}>Absent</Text>
                    </View>
                    <View style={styles.summaryItem}>
                        <MaterialCommunityIcons name="account-clock" size={20} color={colors.purple} />
                        <Text style={styles.summaryValue}>{counts['On Leave']}</Text>
                        <Text style={styles.summaryLabel}>On Leave</Text>
                    </View>
                </View>

                {/* Search + Scan QR */}
                <View style={styles.searchRow}>
                    <View style={[styles.searchBox, shadow]}>
                        <Ionicons name="search" size={17} color={colors.textMuted} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search worker by name or ID..."
                            placeholderTextColor={colors.textMuted}
                            value={search}
                            onChangeText={setSearch}
                        />
                    </View>
                    <TouchableOpacity style={[styles.scanButton, shadow]}>
                        <MaterialCommunityIcons name="qrcode-scan" size={17} color={colors.blue} />
                        <Text style={styles.scanText}>Scan QR</Text>
                    </TouchableOpacity>
                </View>

                {/* Filter pills */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterRow}
                >
                    {FILTERS.map((f) => {
                        const active = f === activeFilter;
                        return (
                            <TouchableOpacity
                                key={f}
                                style={[styles.filterPill, active && styles.filterPillActive]}
                                onPress={() => setActiveFilter(f)}
                            >
                                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                                    {f} ({counts[f]})
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                {/* Select all + bulk actions */}
                <View style={styles.bulkRow}>
                    <TouchableOpacity style={styles.selectAllRow} onPress={toggleSelectAll}>
                        <Ionicons
                            name={allSelected ? 'checkbox' : 'square-outline'}
                            size={20}
                            color={allSelected ? colors.blue : colors.textMuted}
                        />
                        <Text style={styles.selectAllText}>Select All</Text>
                    </TouchableOpacity>

                    <View style={styles.bulkActions}>
                        <Text style={styles.bulkLabel}>Mark Selected as</Text>
                        <TouchableOpacity
                            style={[styles.bulkButton, { backgroundColor: colors.greenBg }]}
                            onPress={() => markSelectedAs('Present')}
                        >
                            <Ionicons name="checkmark-circle" size={18} color={colors.green} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.bulkButton, { backgroundColor: colors.amberBg }]}
                            onPress={() => markSelectedAs('Absent')}
                        >
                            <Ionicons name="alert-circle-outline" size={18} color={colors.amber} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.bulkButton, { backgroundColor: colors.purpleBg }]}
                            onPress={() => markSelectedAs('On Leave')}
                        >
                            <MaterialCommunityIcons name="account-clock-outline" size={18} color={colors.purple} />
                        </TouchableOpacity>
                    </View>
                </View>

                {/* Worker list */}
                <View style={[styles.listCard, shadow]}>
                    {filteredWorkers.map((w, i) => {
                        const s = statusStyle(w.status);
                        return (
                            <View
                                key={w.id}
                                style={[styles.workerRow, i !== filteredWorkers.length - 1 && styles.workerDivider]}
                            >
                                <TouchableOpacity onPress={() => toggleWorker(w.id)}>
                                    <Ionicons
                                        name={w.selected ? 'checkbox' : 'square-outline'}
                                        size={22}
                                        color={w.selected ? colors.green : colors.textMuted}
                                    />
                                </TouchableOpacity>
                                <Image source={{ uri: w.avatar }} style={styles.workerAvatar} />
                                <View style={{ flex: 1, marginLeft: 10 }}>
                                    <Text style={styles.workerName}>{w.name}</Text>
                                    <Text style={styles.workerMeta}>ID: {w.id} • {w.role}</Text>
                                </View>
                                <View style={[styles.statusPill, { backgroundColor: s.bg }]}>
                                    <Text style={[styles.statusPillText, { color: s.color }]}>{w.status}</Text>
                                </View>
                                <TouchableOpacity style={styles.cameraButton}>
                                    <Ionicons name="camera-outline" size={17} color={colors.textSecondary} />
                                </TouchableOpacity>
                            </View>
                        );
                    })}
                </View>
            </ScrollView>

            {/* Footer */}
            <View style={[styles.footer, { paddingBottom: 10 + insets.bottom }]}>
                <View style={styles.footerTopRow}>
                    <Text style={styles.selectedCountText}>{selectedCount} Selected</Text>
                    <TouchableOpacity style={styles.clearButton} onPress={clearSelection}>
                        <Feather name="trash-2" size={15} color={colors.red} />
                        <Text style={styles.clearText}>Clear Selection</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.saveButton} onPress={handleSave}>
                        <Feather name="save" size={16} color={colors.white} />
                        <Text style={styles.saveText}>Save Attendance</Text>
                    </TouchableOpacity>
                </View>
                <View style={styles.footerBottomRow}>
                    <Text style={styles.lastSavedText}>Last saved: 08 Aug 2026, 08:30 AM</Text>
                    <View style={styles.syncedRow}>
                        <Ionicons name="cloud-done-outline" size={13} color={colors.green} />
                        <Text style={styles.syncedText}>Synced</Text>
                    </View>
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingHorizontal: 20,
        paddingVertical: 12,
        backgroundColor: colors.bg,
    },
    headerTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary },
    headerDateRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
    headerDate: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
    headerIcons: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },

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

    summaryCard: {
        flexDirection: 'row',
        backgroundColor: colors.white,
        borderRadius: 14,
        marginHorizontal: 20,
        marginTop: 14,
        paddingVertical: 16,
    },
    summaryItem: { flex: 1, alignItems: 'center' },
    summaryValue: { fontSize: 20, fontWeight: '800', color: colors.textPrimary, marginTop: 6 },
    summaryLabel: { fontSize: 10.5, color: colors.textSecondary, marginTop: 2, textAlign: 'center' },

    searchRow: {
        flexDirection: 'row',
        marginHorizontal: 20,
        marginTop: 14,
    },
    searchBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 12,
        height: 44,
        marginRight: 10,
    },
    searchInput: { flex: 1, fontSize: 13, color: colors.textPrimary, marginLeft: 8 },
    scanButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 12,
        paddingHorizontal: 14,
    },
    scanText: { fontSize: 12.5, fontWeight: '700', color: colors.blue, marginLeft: 6 },

    filterRow: { paddingHorizontal: 20, paddingVertical: 14 },
    filterPill: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: 20,
        backgroundColor: colors.white,
        marginRight: 8,
        borderWidth: 1,
        borderColor: colors.border,
    },
    filterPillActive: { backgroundColor: colors.greenBg, borderColor: colors.green },
    filterText: { fontSize: 12.5, fontWeight: '600', color: colors.textSecondary },
    filterTextActive: { color: colors.green },

    bulkRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginHorizontal: 20,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },
    selectAllRow: { flexDirection: 'row', alignItems: 'center' },
    selectAllText: { fontSize: 13, fontWeight: '600', color: colors.textPrimary, marginLeft: 8 },
    bulkActions: { flexDirection: 'row', alignItems: 'center' },
    bulkLabel: { fontSize: 11.5, color: colors.textSecondary, marginRight: 8 },
    bulkButton: {
        width: 32,
        height: 32,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 6,
    },

    listCard: {
        backgroundColor: colors.white,
        borderRadius: 16,
        marginHorizontal: 20,
        marginTop: 8,
        paddingHorizontal: 14,
    },
    workerRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
    workerDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
    workerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.border, marginLeft: 12 },
    workerName: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
    workerMeta: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
    statusPill: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4, marginRight: 8 },
    statusPillText: { fontSize: 11, fontWeight: '700' },
    cameraButton: {
        width: 32,
        height: 32,
        borderRadius: 8,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
    },

    footer: {
        backgroundColor: colors.white,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        paddingHorizontal: 20,
        paddingTop: 12,
        paddingBottom: 10,
    },
    footerTopRow: { flexDirection: 'row', alignItems: 'center' },
    selectedCountText: { fontSize: 14, fontWeight: '800', color: colors.textPrimary, marginRight: 10 },
    clearButton: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.redBg,
        backgroundColor: colors.redBg,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginRight: 10,
    },
    clearText: { fontSize: 12.5, fontWeight: '700', color: colors.red, marginLeft: 6 },
    saveButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.blue,
        borderRadius: 10,
        paddingVertical: 12,
    },
    saveText: { fontSize: 13.5, fontWeight: '700', color: colors.white, marginLeft: 8 },

    footerBottomRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 10,
    },
    lastSavedText: { fontSize: 11, color: colors.textMuted },
    syncedRow: { flexDirection: 'row', alignItems: 'center' },
    syncedText: { fontSize: 11, color: colors.green, fontWeight: '600', marginLeft: 4 },
});