import React from 'react';
import {
    View,
    Text,
    Image,
    ScrollView,
    TouchableOpacity,
    StyleSheet,
    StatusBar,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { colors, shadow } from '../theme';

// ---------------------------------------------------------------------------
// ProjectsFIrstTime.js
//
// First-time project selection screen.
// Tapping a project opens DashboardScreen and passes the project along.
//
// Register it in your navigator:
//   <Stack.Screen name="ProjectsFIrstTime" component={ProjectsFIrstTime} />
//
// Replace PROJECTS below with your API response once the endpoint is ready.
// ---------------------------------------------------------------------------

const PROJECTS = [
    {
        name: 'Coastal Crown Residences',
        location: 'Mumbai, Maharashtra',
        id: 'UFS-MUM-002',
        status: 'In Progress',
        statusColor: colors.blue,
        statusBg: colors.blueLight,
        percent: 62,
        accent: colors.blue,
        lastDpr: 'Today, 08:30 AM',
        lastDprBg: colors.blueLight,
        lastDprColor: colors.blue,
        image: 'https://picsum.photos/seed/site0/160/160',
    },
    {
        name: 'Marina Bay Towers',
        location: 'Navi Mumbai, Maharashtra',
        id: 'UFS-NVM-015',
        status: 'In Progress',
        statusColor: colors.blue,
        statusBg: colors.blueLight,
        percent: 41,
        accent: colors.orange,
        lastDpr: 'Yesterday, 06:15 PM',
        lastDprBg: colors.amberBg,
        lastDprColor: colors.amber,
        image: 'https://picsum.photos/seed/site1/160/160',
    },
    {
        name: 'Greenfield Business Park',
        location: 'Thane, Maharashtra',
        id: 'UFS-THN-009',
        status: 'On Track',
        statusColor: colors.green,
        statusBg: colors.greenBg,
        percent: 78,
        accent: colors.green,
        lastDpr: 'Today, 07:45 AM',
        lastDprBg: colors.greenBg,
        lastDprColor: colors.green,
        image: 'https://picsum.photos/seed/site2/160/160',
    },
];

// =====================================================
// SINGLE PROJECT CARD
// =====================================================

function ProjectCard({ project, onPress }) {
    return (
        <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.siteCard, shadow]}
            onPress={onPress}
        >
            {/* Left colour accent strip */}
            <View
                style={[
                    styles.siteAccent,
                    {
                        backgroundColor: project.accent,
                    },
                ]}
            />

            <View style={styles.siteContent}>
                {/* Thumbnail + title block */}
                <View style={styles.siteTopRow}>
                    <Image
                        source={{ uri: project.image }}
                        style={styles.siteImage}
                    />

                    <View style={styles.siteInfo}>
                        <View style={styles.siteNameRow}>
                            <Text
                                style={styles.siteName}
                                numberOfLines={1}
                            >
                                {project.name}
                            </Text>

                            <View
                                style={[
                                    styles.statusPill,
                                    {
                                        backgroundColor: project.statusBg,
                                    },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.statusPillText,
                                        {
                                            color: project.statusColor,
                                        },
                                    ]}
                                >
                                    {project.status}
                                </Text>
                            </View>
                        </View>

                        <View style={styles.siteMetaRow}>
                            <Ionicons
                                name="location-outline"
                                size={13}
                                color={colors.textMuted}
                            />

                            <Text
                                style={styles.siteMetaText}
                                numberOfLines={1}
                            >
                                {project.location}
                            </Text>
                        </View>

                        <View style={styles.siteMetaRow}>
                            <Ionicons
                                name="calendar-outline"
                                size={13}
                                color={colors.textMuted}
                            />

                            <Text
                                style={styles.siteMetaText}
                                numberOfLines={1}
                            >
                                Project ID: {project.id}
                            </Text>
                        </View>
                    </View>
                </View>

                {/* Progress */}
                <View style={styles.progressRow}>
                    <View style={styles.progressBarBg}>
                        <View
                            style={[
                                styles.progressBarFill,
                                {
                                    width: `${project.percent}%`,
                                    backgroundColor: project.accent,
                                },
                            ]}
                        />
                    </View>

                    <Text style={styles.progressPercent}>
                        {project.percent}%
                    </Text>
                </View>

                <Text style={styles.completeLabel}>
                    Complete
                </Text>

                {/* Last DPR */}
                <View
                    style={[
                        styles.lastDprRow,
                        {
                            backgroundColor: project.lastDprBg,
                        },
                    ]}
                >
                    <Ionicons
                        name="time-outline"
                        size={14}
                        color={project.lastDprColor}
                    />

                    <Text
                        style={[
                            styles.lastDprText,
                            {
                                color: project.lastDprColor,
                            },
                        ]}
                    >
                        Last DPR: {project.lastDpr}
                    </Text>
                </View>
            </View>
        </TouchableOpacity>
    );
}

// =====================================================
// SCREEN
// =====================================================

export default function ProjectsFIrstTime({ navigation }) {
    // Keeps bottom content above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    // =====================================================
    // OPEN DASHBOARD FOR THE TAPPED PROJECT
    // =====================================================

    const openDashboard = (project) => {
        // replace() so the hardware back button doesn't return
        // the user to this first-time selection screen.
        // Swap to navigate() if you do want back navigation.
        navigation?.replace('Dashboard', { project });
    };

    return (
        <SafeAreaView
            style={styles.safe}
            edges={['top', 'left', 'right']}
        >
            <StatusBar
                barStyle="dark-content"
                backgroundColor={colors.bg}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.scrollContent, { paddingBottom: 24 + insets.bottom }]}
            >
                {/* Section header */}
                <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionTitle}>
                        My Assigned Projects
                    </Text>

                    <TouchableOpacity
                        style={styles.viewAllRow}
                        activeOpacity={0.7}
                        onPress={() =>
                            navigation?.navigate('MySites')
                        }
                    >
                        {/* <Text style={styles.viewAllText}>
                            View all
                        </Text> */}

                        {/* <Ionicons
                            name="chevron-forward"
                            size={14}
                            color={colors.blue}
                        /> */}
                    </TouchableOpacity>
                </View>

                {/* Project cards */}
                {PROJECTS.map((project, i) => (
                    <ProjectCard
                        key={project.id ?? i}
                        project={project}
                        onPress={() => openDashboard(project)}
                    />
                ))}

                {PROJECTS.length === 0 && (
                    <View style={styles.emptyState}>
                        <Ionicons
                            name="business-outline"
                            size={34}
                            color={colors.textMuted}
                        />

                        <Text style={styles.emptyStateText}>
                            No projects assigned to you yet.
                        </Text>
                    </View>
                )}
            </ScrollView>
        </SafeAreaView>
    );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    scrollContent: {
        paddingBottom: 24,
    },

    /* Section header */
    sectionHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginHorizontal: 20,
        marginTop: 18,
        marginBottom: 8,
    },

    sectionTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    viewAllRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },

    viewAllText: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.blue,
        marginRight: 2,
    },

    /* Card */
    siteCard: {
        flexDirection: 'row',
        backgroundColor: colors.white,
        borderRadius: 16,
        marginHorizontal: 20,
        marginTop: 12,
        overflow: 'hidden',
    },

    siteAccent: {
        width: 4,
    },

    siteContent: {
        flex: 1,
        padding: 14,
    },

    siteTopRow: {
        flexDirection: 'row',
    },

    siteImage: {
        width: 64,
        height: 64,
        borderRadius: 12,
        backgroundColor: colors.border,
    },

    siteInfo: {
        flex: 1,
        marginLeft: 12,
    },

    siteNameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    siteName: {
        fontSize: 14.5,
        fontWeight: '700',
        color: colors.textPrimary,
        flexShrink: 1,
        marginRight: 6,
    },

    statusPill: {
        borderRadius: 20,
        paddingHorizontal: 8,
        paddingVertical: 3,
    },

    statusPillText: {
        fontSize: 10.5,
        fontWeight: '700',
    },

    siteMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
    },

    siteMetaText: {
        fontSize: 12,
        color: colors.textSecondary,
        marginLeft: 4,
        flexShrink: 1,
    },

    /* Progress */
    progressRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
    },

    progressBarBg: {
        flex: 1,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.border,
        overflow: 'hidden',
        marginRight: 8,
    },

    progressBarFill: {
        height: 6,
        borderRadius: 3,
    },

    progressPercent: {
        fontSize: 13,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    completeLabel: {
        fontSize: 11,
        color: colors.textMuted,
        marginTop: 2,
        textAlign: 'right',
    },

    /* Last DPR */
    lastDprRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 10,
        paddingVertical: 6,
        paddingHorizontal: 10,
        borderRadius: 8,
    },

    lastDprText: {
        fontSize: 11.5,
        fontWeight: '600',
        marginLeft: 6,
    },

    /* Empty state */
    emptyState: {
        alignItems: 'center',
        paddingVertical: 60,
        paddingHorizontal: 30,
    },

    emptyStateText: {
        fontSize: 13,
        color: colors.textSecondary,
        marginTop: 10,
        textAlign: 'center',
    },
});