import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    StatusBar,
    RefreshControl,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import {
    Ionicons,
    MaterialCommunityIcons,
    Feather,
} from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';

// =====================================================
// CONFIG
// =====================================================
import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';
const HEADER_COLOR = '#1450C8';
const TABS = ['All', 'Unread'];

// =====================================================
// TYPE → ICON / COLOUR MAP
// Maps API notification `type` to a visual style.
// Add new types here as the API evolves.
// =====================================================
const TYPE_CONFIG = {
    task_approved: {
        icon: 'clipboard-check-outline',
        lib: 'mci',
        iconColor: colors.green ?? '#22C55E',
        iconBg: '#E7F6EC',
        route: 'TaskDetails',
    },
    task_assigned: {
        icon: 'clipboard-check-outline',
        lib: 'mci',
        iconColor: colors.blue ?? '#1450C8',
        iconBg: '#E8EFFC',
        route: 'TaskDetails',
    },
    task_seen: {
        icon: 'eye-check-outline',
        lib: 'mci',
        iconColor: colors.green ?? '#22C55E',
        iconBg: '#E7F6EC',
        route: 'TaskDetails',
    },
    task_rejected: {
        icon: 'clipboard-remove-outline',
        lib: 'mci',
        iconColor: colors.red ?? '#EF4444',
        iconBg: '#FDECEC',
        route: 'TaskDetails',
    },
    customer_feedback_corrective_action: {
        icon: 'account-group-outline',
        lib: 'mci',
        iconColor: '#7B5CF0',
        iconBg: '#EFEAFD',
        route: null,
    },
    delay_catch_up_plan: {
        icon: 'clock-alert-outline',
        lib: 'mci',
        iconColor: colors.orange ?? '#F97316',
        iconBg: '#FFF1E4',
        route: null,
    },
    material_shortage: {
        icon: 'cube-outline',
        lib: 'mci',
        iconColor: colors.green ?? '#22C55E',
        iconBg: '#E7F6EC',
        route: 'MaterialShortageReport',
    },
    wir_submitted: {
        icon: 'file-document-outline',
        lib: 'mci',
        iconColor: '#12A594',
        iconBg: '#E3F5F2',
        route: null,
    },
    dpr_returned: {
        icon: 'file-send-outline',
        lib: 'mci',
        iconColor: colors.orange ?? '#F97316',
        iconBg: '#FFF1E4',
        route: 'DailyProgressReport',
    },
    safety_checklist: {
        icon: 'alert-circle-outline',
        lib: 'ion',
        iconColor: colors.red ?? '#EF4444',
        iconBg: '#FDECEC',
        route: 'DailySaftyChecklist',
    },
    // Default fallback for unknown types
    default: {
        icon: 'bell-outline',
        lib: 'mci',
        iconColor: colors.blue ?? '#1450C8',
        iconBg: '#E8EFFC',
        route: null,
    },
};

// =====================================================
// HELPERS
// =====================================================

/** Returns a human-friendly relative time string (e.g. "2m ago"). */
function timeAgo(isoString) {
    if (!isoString) return '';
    const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
}

/** Transforms a raw API notification into the shape the UI uses. */
function mapNotification(raw) {
    const cfg = TYPE_CONFIG[raw.type] ?? TYPE_CONFIG.default;
    return {
        id: raw.id,
        type: raw.type,
        icon: cfg.icon,
        lib: cfg.lib,
        iconColor: cfg.iconColor,
        iconBg: cfg.iconBg,
        title: raw.title,
        description: raw.body,
        time: timeAgo(raw.created_at),
        unread: !raw.is_read,
        route: cfg.route,
        payload: raw.payload ?? {},
    };
}

// =====================================================
// SUB-COMPONENTS
// =====================================================

function NotificationIcon({ item }) {
    return (
        <View style={[styles.iconWrap, { backgroundColor: item.iconBg }]}>
            {item.lib === 'ion' ? (
                <Ionicons name={item.icon} size={24} color={item.iconColor} />
            ) : (
                <MaterialCommunityIcons
                    name={item.icon}
                    size={24}
                    color={item.iconColor}
                />
            )}
        </View>
    );
}

function SkeletonCard() {
    return (
        <View style={[styles.card, styles.skeletonCard]}>
            <View style={[styles.iconWrap, styles.skeletonBox]} />
            <View style={styles.cardContent}>
                <View style={[styles.skeletonLine, { width: '60%', marginBottom: 8 }]} />
                <View style={[styles.skeletonLine, { width: '90%' }]} />
            </View>
        </View>
    );
}

/** Shapes the stored user for the SideMenu header. */
function toMenuUser(user) {
    if (!user) return {};
    const firstRole = Array.isArray(user.roles) ? user.roles[0] : user.role;
    const roleName = typeof firstRole === 'string' ? firstRole : firstRole?.name || '';
    return {
        name: user.name || '',
        designation:
            user.designation ||
            roleName.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    };
}

export default function NotificationsScreen({ navigation }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => onRefresh());

    // Side drawer + logged-in user shown in it
    const [menuVisible, setMenuVisible] = useState(false);
    const [menuUser, setMenuUser] = useState({});

    useEffect(() => {
        SecureStore.getItemAsync('auth_user').then((raw) => {
            if (!raw) return;
            try {
                setMenuUser(toMenuUser(JSON.parse(raw)));
            } catch (_) {}
        });
    }, []);

    const [activeTab, setActiveTab] = useState('All');
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    // --------------------------------------------------
    // FETCH NOTIFICATIONS FROM API
    // --------------------------------------------------
    const loadNotifications = useCallback(async (silent = false) => {
        if (!silent) setLoading(true);
        setError(null);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const response = await fetch(`${BASE_URL}/api/notifications`, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });

            const json = await response.json();

            if (!response.ok || !json?.success) {
                throw new Error(json?.message ?? 'Failed to load notifications.');
            }

            // API shape: { success, message, data: { items: [...] } }
            const rawItems = json?.data?.items ?? json?.data ?? [];
            setItems(rawItems.map(mapNotification));
        } catch (err) {
            setError(err.message ?? 'Something went wrong.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    useEffect(() => {
        loadNotifications();
    }, [loadNotifications]);

    // --------------------------------------------------
    // PULL-TO-REFRESH
    // --------------------------------------------------
    const onRefresh = useCallback(() => {
        setRefreshing(true);
        loadNotifications(true);
    }, [loadNotifications]);

    // --------------------------------------------------
    // MARK AS READ + NAVIGATE
    // --------------------------------------------------
    const openNotification = useCallback(async (item) => {
        // Optimistically mark read in UI
        setItems((current) =>
            current.map((entry) =>
                entry.id === item.id ? { ...entry, unread: false } : entry
            )
        );

        // Call mark-as-read API in the background
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            await fetch(`${BASE_URL}/api/notifications/${item.id}/read`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
        } catch (_) {
            // Silently ignore — optimistic update is sufficient
        }

        // Anything carrying a task_id opens that task, whatever its type
        if (item.payload.task_id) {
            navigation.navigate('TaskDetails', { id: item.payload.task_id });
        } else if (item.route && item.route !== 'TaskDetails') {
            navigation.navigate(item.route, { payload: item.payload });
        }
    }, [navigation]);

    // --------------------------------------------------
    // DERIVED DATA
    // --------------------------------------------------
    const unreadCount = items.filter((item) => item.unread).length;

    const visibleItems =
        activeTab === 'Unread'
            ? items.filter((item) => item.unread)
            : items;

    return (
        <SafeAreaView
            style={styles.safe}
            edges={['top', 'left', 'right']}
        >
            <StatusBar
                barStyle="light-content"
                backgroundColor={HEADER_COLOR}
            />

            {/* =================================================
                HEADER
            ================================================= */}

            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => setMenuVisible(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Feather name="menu" size={24} color={colors.white} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Notifications</Text>

                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => loadNotifications()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons
                        name="notifications-outline"
                        size={23}
                        color={colors.white}
                    />
                    {unreadCount > 0 && (
                        <View style={styles.headerBadge}>
                            <Text style={styles.headerBadgeText}>
                                {unreadCount}
                            </Text>
                        </View>
                    )}
                </TouchableOpacity>
            </View>

            <View style={styles.body}>
                {/* =================================================
                    TABS
                ================================================= */}

                <View style={styles.tabRow}>
                    {TABS.map((tab) => {
                        const active = tab === activeTab;

                        return (
                            <TouchableOpacity
                                key={tab}
                                style={[
                                    styles.tab,
                                    active && styles.tabActive,
                                ]}
                                activeOpacity={0.7}
                                onPress={() => setActiveTab(tab)}
                            >
                                <Text
                                    style={[
                                        styles.tabText,
                                        active && styles.tabTextActive,
                                    ]}
                                >
                                    {tab}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {/* =================================================
                    LIST
                ================================================= */}

                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.list}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            colors={[HEADER_COLOR]}
                            tintColor={HEADER_COLOR}
                        />
                    }
                >
                    {/* LOADING SKELETON */}
                    {loading && !refreshing && (
                        <>
                            <SkeletonCard />
                            <SkeletonCard />
                            <SkeletonCard />
                            <SkeletonCard />
                        </>
                    )}

                    {/* ERROR STATE */}
                    {!loading && error && (
                        <View style={styles.emptyContainer}>
                            <View style={styles.emptyIcon}>
                                <Ionicons
                                    name="cloud-offline-outline"
                                    size={30}
                                    color={colors.textMuted}
                                />
                            </View>
                            <Text style={styles.emptyTitle}>Could not load</Text>
                            <Text style={styles.emptySubtitle}>{error}</Text>
                            <TouchableOpacity
                                style={styles.retryButton}
                                activeOpacity={0.7}
                                onPress={() => loadNotifications()}
                            >
                                <Text style={styles.retryText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* EMPTY STATE */}
                    {!loading && !error && visibleItems.length === 0 && (
                        <View style={styles.emptyContainer}>
                            <View style={styles.emptyIcon}>
                                <Ionicons
                                    name="notifications-off-outline"
                                    size={30}
                                    color={colors.textMuted}
                                />
                            </View>
                            <Text style={styles.emptyTitle}>Nothing unread</Text>
                            <Text style={styles.emptySubtitle}>
                                You're all caught up.
                            </Text>
                        </View>
                    )}

                    {/* NOTIFICATION CARDS */}
                    {!loading &&
                        !error &&
                        visibleItems.map((item) => (
                            <TouchableOpacity
                                key={item.id}
                                style={[styles.card, item.unread && styles.cardUnread]}
                                activeOpacity={0.7}
                                onPress={() => openNotification(item)}
                            >
                                <NotificationIcon item={item} />

                                <View style={styles.cardContent}>
                                    <Text
                                        style={styles.cardTitle}
                                        numberOfLines={2}
                                    >
                                        {item.title}
                                    </Text>
                                    <Text style={styles.cardDescription}>
                                        {item.description}
                                    </Text>
                                </View>

                                <View style={styles.cardMeta}>
                                    <Text style={styles.cardTime}>
                                        {item.time}
                                    </Text>
                                    <View
                                        style={[
                                            styles.dot,
                                            !item.unread && styles.dotRead,
                                        ]}
                                    />
                                </View>
                            </TouchableOpacity>
                        ))}
                </ScrollView>
            </View>

            {/* =================================================
                BOTTOM NAVIGATION
            ================================================= */}

            <SideMenu
                visible={menuVisible}
                onClose={() => setMenuVisible(false)}
                active="Notifications"
                user={menuUser}
                onNavigate={(screen) => navigation.navigate(screen)}
            />

            <BottomTabBar
                active="Notifications"
                notificationCount={unreadCount}
                onNavigate={(route) => navigation.navigate(route)}
            />
        </SafeAreaView>
    );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        // Fills the notch / status-bar inset with the header colour.
        backgroundColor: HEADER_COLOR,
    },

    body: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    // ===================================================
    // HEADER
    // ===================================================

    header: {
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        backgroundColor: HEADER_COLOR,
    },

    headerButton: {
        width: 34,
        height: 34,
        alignItems: 'center',
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: colors.white,
    },

    headerBadge: {
        position: 'absolute',
        top: -2,
        right: -4,
        minWidth: 17,
        height: 17,
        borderRadius: 9,
        backgroundColor: colors.red,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 4,
    },

    headerBadgeText: {
        fontSize: 10,
        fontWeight: '800',
        color: colors.white,
    },

    // ===================================================
    // TABS
    // ===================================================

    tabRow: {
        flexDirection: 'row',
        backgroundColor: colors.white,
        marginHorizontal: 16,
        marginTop: 14,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
    },

    tab: {
        flex: 1,
        height: 46,
        alignItems: 'center',
        justifyContent: 'center',
        borderBottomWidth: 3,
        borderBottomColor: 'transparent',
    },

    tabActive: {
        borderBottomColor: colors.blue,
    },

    tabText: {
        fontSize: 14.5,
        fontWeight: '700',
        color: colors.textSecondary,
    },

    tabTextActive: {
        color: colors.blue,
    },

    // ===================================================
    // LIST
    // ===================================================

    list: {
        paddingHorizontal: 16,
        paddingTop: 14,
        paddingBottom: 110,
    },

    card: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: colors.white,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 14,
        marginBottom: 12,
    },

    cardUnread: {
        borderLeftWidth: 3,
        borderLeftColor: HEADER_COLOR,
    },

    iconWrap: {
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
    },

    cardContent: {
        flex: 1,
        marginLeft: 13,
        paddingRight: 8,
    },

    cardTitle: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    cardDescription: {
        fontSize: 13,
        lineHeight: 19,
        color: colors.textSecondary,
        marginTop: 4,
    },

    cardMeta: {
        alignItems: 'flex-end',
        minWidth: 58,
    },

    cardTime: {
        fontSize: 11.5,
        fontWeight: '600',
        color: colors.textMuted,
    },

    dot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: colors.blue,
        marginTop: 14,
    },

    dotRead: {
        backgroundColor: '#C4C9D2',
    },

    // ===================================================
    // SKELETON LOADING
    // ===================================================
    skeletonCard: {
        opacity: 0.5,
    },

    skeletonBox: {
        backgroundColor: '#E2E8F0',
    },

    skeletonLine: {
        height: 12,
        borderRadius: 6,
        backgroundColor: '#E2E8F0',
    },

    // ===================================================
    // EMPTY / ERROR STATE
    // ===================================================

    emptyContainer: {
        marginTop: 40,
        backgroundColor: colors.white,
        borderRadius: 16,
        paddingVertical: 40,
        paddingHorizontal: 24,
        alignItems: 'center',
    },

    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: 32,
        backgroundColor: colors.bg,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 14,
    },

    emptyTitle: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    emptySubtitle: {
        fontSize: 13,
        color: colors.textSecondary,
        textAlign: 'center',
        marginTop: 6,
    },

    retryButton: {
        marginTop: 16,
        paddingHorizontal: 24,
        paddingVertical: 10,
        borderRadius: 8,
        backgroundColor: HEADER_COLOR,
    },

    retryText: {
        fontSize: 14,
        fontWeight: '700',
        color: '#FFFFFF',
    },
});