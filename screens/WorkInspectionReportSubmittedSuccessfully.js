import React from 'react';
import {
    Platform,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import BottomTabBar from '../components/BottomTabBar';

/* -------------------------------------------------------------------------- */
/*  Layout constants                                                           */
/* -------------------------------------------------------------------------- */

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;

/* -------------------------------------------------------------------------- */
/*  Theme                                                                      */
/* -------------------------------------------------------------------------- */

const COLORS = {
    primary: '#1A56DB',
    screen: '#FFFFFF',
    card: '#FFFFFF',
    border: '#E5E7EB',
    title: '#111827',
    body: '#374151',
    muted: '#9CA3AF',
    green: '#16A34A',
    greenTint: '#EAF7EE',
    pendingBg: '#FEF3C7',
    pendingText: '#B45309',
    infoBg: '#F9FAFB',
    red: '#DC2626',
};

/** Route name of the WIR list screen (WorkInspectionReports.js). */
const WIR_LIST_SCREEN = 'WorkInspectionReports';

/* Confetti pieces: percentage offsets around the success badge. */
const CONFETTI = [
    { top: 6, left: 14, color: '#EF4444', rotate: '25deg' },
    { top: 2, left: 34, color: '#22C55E', rotate: '-15deg' },
    { top: 0, left: 62, color: '#1A56DB', rotate: '40deg' },
    { top: 8, left: 82, color: '#F59E0B', rotate: '-30deg' },
    { top: 30, left: 4, color: '#F59E0B', rotate: '15deg' },
    { top: 26, left: 92, color: '#38BDF8', rotate: '-40deg' },
    { top: 58, left: 2, color: '#22C55E', rotate: '35deg' },
    { top: 62, left: 90, color: '#EF4444', rotate: '20deg' },
    { top: 78, left: 16, color: '#22C55E', rotate: '-25deg' },
    { top: 84, left: 76, color: '#1A56DB', rotate: '45deg' },
    { top: 44, left: 10, color: '#8B5CF6', rotate: '10deg' },
    { top: 40, left: 88, color: '#F59E0B', rotate: '-10deg' },
];

/* -------------------------------------------------------------------------- */
/*  Icons (pure View based, no extra packages)                                 */
/* -------------------------------------------------------------------------- */

const BackChevron = ({ color = COLORS.title }) => (
    <View style={styles.iconTouch}>
        <View style={[styles.chevronLeft, { borderColor: color }]} />
    </View>
);

const HomeOutline = ({ color = COLORS.title }) => (
    <View style={styles.iconTouch}>
        <View style={[styles.homeRoof, { borderBottomColor: color }]} />
        <View style={[styles.homeBase, { borderColor: color }]} />
    </View>
);

const SuccessBadge = () => (
    <View style={styles.badgeArea}>
        {CONFETTI.map((piece, index) => (
            <View
                key={index}
                style={[
                    styles.confetti,
                    {
                        top: `${piece.top}%`,
                        left: `${piece.left}%`,
                        backgroundColor: piece.color,
                        transform: [{ rotate: piece.rotate }],
                    },
                ]}
            />
        ))}
        <View style={styles.badgeCircle}>
            <View style={styles.bigTick} />
        </View>
    </View>
);

/* -------------------------------------------------------------------------- */
/*  Screen                                                                     */
/* -------------------------------------------------------------------------- */

const WorkInspectionReportSubmittedSuccessfully = ({ navigation, route }) => {
    const wir = {
        id: 'WIR-ST012-0021',
        submittedOn: '12 Aug 2026, 10:30 AM',
        status: 'PENDING REVIEW',
        reviewer: 'Project Coordinator',
        ...(route?.params || {}),
    };

    // navigate() pops back to the list if it's already in the stack, so the user
    // never ends up with a second copy of it.
    const goToList = () => navigation?.navigate?.(WIR_LIST_SCREEN);

    const goToDetails = () => {
        const params = { ...wir, status: 'pending', inspectionDate: wir.submittedOn };
        if (navigation?.replace) {
            navigation.replace('WorkInspectionReportDetails', params);
        } else {
            navigation?.navigate?.('WorkInspectionReportDetails', params);
        }
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar
                barStyle="dark-content"
                backgroundColor="transparent"
                translucent={Platform.OS === 'android'}
            />

            {/* App bar */}
            <View style={styles.appBar}>
                <TouchableOpacity hitSlop={hit} onPress={goToList}>
                    <BackChevron />
                </TouchableOpacity>
                <Text style={styles.appTitle}>WIR Submitted</Text>
                <TouchableOpacity hitSlop={hit} onPress={goToList}>
                    <HomeOutline />
                </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <SuccessBadge />

                <Text style={styles.heading}>Work Inspection Report Submitted!</Text>
                <Text style={styles.wirId}>{wir.id}</Text>
                <Text style={styles.timestamp}>{wir.submittedOn}</Text>

                <View style={styles.statusPill}>
                    <Text style={styles.statusText}>{wir.status}</Text>
                </View>

                <View style={styles.infoBox}>
                    <Text style={styles.infoText}>
                        Your WIR has been submitted successfully and is pending review by the{' '}
                        <Text style={styles.infoStrong}>{wir.reviewer}.</Text>
                    </Text>
                </View>
            </ScrollView>

            {/* Footer actions */}
            <View style={styles.footer}>
                <TouchableOpacity activeOpacity={0.9} style={styles.primaryButton} onPress={goToDetails}>
                    <Text style={styles.primaryText}>Go to WIR Details</Text>
                </TouchableOpacity>
                <TouchableOpacity activeOpacity={0.85} style={styles.secondaryButton} onPress={goToList}>
                    <Text style={styles.secondaryText}>Back to WIR List</Text>
                </TouchableOpacity>
            </View>

            {/* Bottom navigation (shared tab bar, same as every other screen) */}
            <BottomTabBar active="Projects" onNavigate={(r) => navigation?.navigate?.(r)} />
        </SafeAreaView>
    );
};

const hit = { top: 10, bottom: 10, left: 10, right: 10 };

/* -------------------------------------------------------------------------- */
/*  Styles                                                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: COLORS.screen },

    appBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: STATUS_BAR_HEIGHT + 14,
        paddingBottom: 14,
        backgroundColor: COLORS.card,
    },
    appTitle: { fontSize: 17, fontWeight: '700', color: COLORS.title },

    content: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 20, alignItems: 'center' },

    /* Success badge */
    badgeArea: {
        width: '100%',
        height: 190,
        alignItems: 'center',
        justifyContent: 'center',
    },
    badgeCircle: {
        width: 118,
        height: 118,
        borderRadius: 59,
        backgroundColor: COLORS.greenTint,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bigTick: {
        width: 46,
        height: 22,
        borderLeftWidth: 7,
        borderBottomWidth: 7,
        borderColor: COLORS.green,
        borderBottomLeftRadius: 3,
        transform: [{ rotate: '-45deg' }],
        marginTop: -10,
    },
    confetti: { position: 'absolute', width: 7, height: 7, borderRadius: 1.5 },

    /* Copy */
    heading: {
        fontSize: 16.5,
        fontWeight: '700',
        color: COLORS.title,
        textAlign: 'center',
        marginTop: 6,
    },
    wirId: { fontSize: 14, fontWeight: '600', color: COLORS.body, marginTop: 14 },
    timestamp: { fontSize: 13, color: COLORS.body, marginTop: 10 },

    statusPill: {
        marginTop: 16,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 6,
        backgroundColor: COLORS.pendingBg,
    },
    statusText: { fontSize: 11.5, fontWeight: '700', color: COLORS.pendingText, letterSpacing: 0.3 },

    infoBox: {
        marginTop: 26,
        width: '100%',
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        backgroundColor: COLORS.infoBg,
        paddingHorizontal: 18,
        paddingVertical: 18,
    },
    infoText: { fontSize: 13.5, color: COLORS.body, textAlign: 'center', lineHeight: 22 },
    infoStrong: { fontWeight: '700', color: COLORS.title },

    /* Footer */
    footer: { paddingHorizontal: 16, paddingBottom: 10, backgroundColor: COLORS.card },
    primaryButton: {
        height: 48,
        borderRadius: 8,
        backgroundColor: COLORS.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    primaryText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },
    secondaryButton: {
        height: 48,
        borderRadius: 8,
        borderWidth: 1.5,
        borderColor: COLORS.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 12,
    },
    secondaryText: { fontSize: 15, fontWeight: '700', color: COLORS.primary },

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

    homeRoof: {
        width: 0,
        height: 0,
        borderLeftWidth: 9,
        borderRightWidth: 9,
        borderBottomWidth: 8,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
    },
    homeBase: {
        width: 13,
        height: 9,
        borderWidth: 1.6,
        borderTopWidth: 0,
        borderBottomLeftRadius: 2,
        borderBottomRightRadius: 2,
    },
});

export default WorkInspectionReportSubmittedSuccessfully;