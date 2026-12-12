import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Image,
    Modal,
    Animated,
    Dimensions,
    Pressable,
    Alert,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import { logout } from '../utils/api';
import { fetchUnreadCountApi } from './BottomTabBar';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DRAWER_WIDTH = Math.min(SCREEN_WIDTH * 0.82, 330);

/* =====================================================
      MENU ITEMS
      `route` is the screen name passed back to onNavigate.
      Set route to null for items that aren't wired yet.
      ===================================================== */

const MAIN_ITEMS = [
    { key: 'Home', label: 'Home', lib: 'MCI', icon: 'home', route: 'Dashboard' },
    { key: 'SafetyAudit', label: 'Safety Audit', lib: 'MCI', icon: 'shield-account-outline', route: 'AuditList' },
    { key: 'Notifications', label: 'Notifications', lib: 'Ion', icon: 'notifications-outline', route: 'Notifications' },
];

const FOOTER_ITEMS = [
    { key: 'Logout', label: 'Logout', lib: 'MCI', icon: 'logout', route: null },
];

function MenuIcon({ lib, name, color, size = 21 }) {
    if (lib === 'Ion') return <Ionicons name={name} size={size} color={color} />;
    if (lib === 'Feather') return <Feather name={name} size={size} color={color} />;
    return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

function getInitials(name) {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '';
    const first = parts[0][0] ?? '';
    const last = parts.length > 1 ? parts[parts.length - 1][0] : parts[0][1] ?? '';
    return (first + last).toUpperCase();
}

function MenuRow({ item, isActive, onPress }) {
    const tint = isActive ? colors.orange : colors.textPrimary;

    return (
        <TouchableOpacity
            style={[styles.row, isActive && styles.rowActive]}
            activeOpacity={0.7}
            onPress={onPress}
        >
            <MenuIcon lib={item.lib} name={item.icon} color={isActive ? colors.orange : colors.textSecondary} />

            <Text style={[styles.rowLabel, { color: tint }, isActive && styles.rowLabelActive]}>
                {item.label}
            </Text>

            {!!item.badge && (
                <View style={styles.rowBadge}>
                    <Text style={styles.rowBadgeText}>{item.badge}</Text>
                </View>
            )}
        </TouchableOpacity>
    );
}

/* =====================================================
      DRAWER
      ===================================================== */

export default function SideMenu({
    visible,
    onClose,
    active = 'Home',
    onNavigate,
    onLogout,
    user = {},
    version = '1.0.0',
}) {
    const insets = useSafeAreaInsets();

    // `user` comes from the dashboard API: { name, designation, office? }
    const userName = user.name || '';
    const userDesignation = user.designation || user.role || '';
    const userInitials = user.initials || getInitials(userName);

    const slide = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
    const fade = useRef(new Animated.Value(0)).current;

    // Keeps the Modal mounted while the close animation plays.
    const [mounted, setMounted] = useState(visible);

    // Unread badge on the Notifications item, refreshed each time the menu opens
    const [unreadCount, setUnreadCount] = useState(0);
    useEffect(() => {
        if (!visible) return;
        let cancelled = false;
        fetchUnreadCountApi().then((count) => {
            if (!cancelled) setUnreadCount(count);
        });
        return () => {
            cancelled = true;
        };
    }, [visible]);

    useEffect(() => {
        if (visible) {
            setMounted(true);

            Animated.parallel([
                Animated.timing(slide, { toValue: 0, duration: 240, useNativeDriver: true }),
                Animated.timing(fade, { toValue: 1, duration: 240, useNativeDriver: true }),
            ]).start();

            return;
        }

        Animated.parallel([
            Animated.timing(slide, { toValue: -DRAWER_WIDTH, duration: 200, useNativeDriver: true }),
            Animated.timing(fade, { toValue: 0, duration: 200, useNativeDriver: true }),
        ]).start(({ finished }) => {
            if (finished) setMounted(false);
        });
    }, [visible]);

    const confirmLogout = () => {
        Alert.alert('Log Out', 'Are you sure you want to log out?', [
            { text: 'Cancel', style: 'cancel' },
            {
                text: 'Log Out',
                style: 'destructive',
                onPress: async () => {
                    // Calls /api/auth/logout, clears the session and returns to Login
                    await logout();
                    onLogout?.();
                },
            },
        ]);
    };

    const handlePress = async (item) => {
        onClose?.();

        if (item.key === 'Logout') {
            confirmLogout();
            return;
        }

        if (item.key === 'Home') {
            try {
                const raw = await SecureStore.getItemAsync('auth_user');
                const userObj = raw ? JSON.parse(raw) : null;
                const role = (userObj?.roles?.[0] ?? '').toLowerCase().trim();
                if (role === 'pmo' || role === 'pmo_head' || role === 'pmo-head') {
                    onNavigate?.('DashboardPMO', item.key);
                    return;
                }
                if (role === 'pc' || role === 'project_coordinator') {
                    onNavigate?.('DashboardPC', item.key);
                    return;
                }
            } catch (_) { }
            onNavigate?.('Dashboard', item.key);
            return;
        }

        if (item.route) onNavigate?.(item.route, item.key);
    };

    if (!mounted) return null;

    return (
        <Modal
            visible
            transparent
            statusBarTranslucent
            animationType="none"
            onRequestClose={onClose}
        >
            <View style={styles.wrap}>
                {/* Backdrop */}
                <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: fade }]}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
                </Animated.View>

                {/* Drawer */}
                <Animated.View
                    style={[
                        styles.drawer,
                        {
                            paddingTop: insets.top,
                            paddingBottom: insets.bottom,
                            transform: [{ translateX: slide }],
                        },
                    ]}
                >
                    {/* Close */}
                    <TouchableOpacity
                        style={[styles.close, { top: insets.top + 10 }]}
                        onPress={onClose}
                        activeOpacity={0.7}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                        <Ionicons name="close" size={22} color={colors.textSecondary} />
                    </TouchableOpacity>

                    {/* User */}
                    <View style={styles.userRow}>
                        <View style={styles.avatar}>
                            {userInitials ? (
                                <Text style={styles.avatarText}>{userInitials}</Text>
                            ) : (
                                <Ionicons name="person" size={22} color={colors.white} />
                            )}
                        </View>

                        <View style={styles.userTextWrap}>
                            <Text style={styles.userName} numberOfLines={1}>
                                {userName || 'Loading…'}
                            </Text>

                            {!!userDesignation && (
                                <Text style={styles.userRole} numberOfLines={1}>
                                    {userDesignation}
                                </Text>
                            )}

                            {!!user.office && (
                                <Text style={styles.userOffice} numberOfLines={1}>
                                    {user.office}
                                </Text>
                            )}
                        </View>
                    </View>

                    {/* Items */}
                    <ScrollView
                        style={styles.list}
                        contentContainerStyle={styles.listContent}
                        showsVerticalScrollIndicator={false}
                    >
                        {MAIN_ITEMS.map((item) => (
                            <MenuRow
                                key={item.key}
                                item={
                                    item.key === 'Notifications' && unreadCount > 0
                                        ? { ...item, badge: unreadCount > 99 ? '99+' : unreadCount }
                                        : item
                                }
                                isActive={item.key === active}
                                onPress={() => handlePress(item)}
                            />
                        ))}

                        <View style={styles.divider} />

                        {FOOTER_ITEMS.map((item) => (
                            <MenuRow
                                key={item.key}
                                item={item}
                                isActive={false}
                                onPress={() => handlePress(item)}
                            />
                        ))}
                    </ScrollView>

                    {/* Brand + version */}
                    <View style={styles.footer}>
                        <Image
                            source={require('../assets/logo.png')}
                            style={styles.footerLogo}
                            resizeMode="contain"
                        />

                        <Text style={styles.version}>Version {version}</Text>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
}

/* =====================================================
      STYLES
      ===================================================== */

const styles = StyleSheet.create({
    wrap: {
        flex: 1,
        flexDirection: 'row',
    },

    backdrop: {
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
    },

    drawer: {
        width: DRAWER_WIDTH,
        height: '100%',
        backgroundColor: colors.white,
    },

    /* Close */
    close: {
        position: 'absolute',
        right: 18,
        zIndex: 2,
    },

    /* User */
    userRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 16,
    },

    avatar: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.orange,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },

    avatarText: {
        fontSize: 16,
        fontWeight: '800',
        color: colors.white,
    },

    userTextWrap: {
        flex: 1,
        marginRight: 28,
    },

    userName: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    userRole: {
        fontSize: 12.5,
        fontWeight: '600',
        color: colors.textSecondary,
        marginTop: 2,
    },

    userOffice: {
        fontSize: 11.5,
        color: colors.textMuted,
        marginTop: 2,
    },

    /* Items */
    list: {
        flex: 1,
    },

    listContent: {
        paddingHorizontal: 12,
        paddingBottom: 12,
    },

    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        paddingHorizontal: 12,
        borderRadius: 10,
    },

    rowActive: {
        backgroundColor: colors.amberBg,
    },

    rowLabel: {
        flex: 1,
        fontSize: 14,
        fontWeight: '600',
        marginLeft: 14,
    },

    rowLabelActive: {
        fontWeight: '700',
    },

    rowBadge: {
        minWidth: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: colors.red,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 5,
    },

    rowBadgeText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: colors.white,
    },

    divider: {
        height: 1,
        backgroundColor: colors.border,
        marginVertical: 8,
        marginHorizontal: 12,
    },

    /* Footer */
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingTop: 12,
        paddingBottom: 14,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    footerLogo: {
        width: 160,
        height: 45,
    },

    version: {
        fontSize: 10,
        color: colors.orange,
        marginLeft: 10,
    },
});