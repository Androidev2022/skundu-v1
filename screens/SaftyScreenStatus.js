import React, { useEffect, useState, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
    StatusBar,
    RefreshControl,
    TextInput,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

import { BASE_URL } from '../config';
const HEADER_BG = colors.navy ?? '#16296B';

/* =====================================================
   API CALL
   ===================================================== */

import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';

const fetchTowersApi = async (projectId) => {
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

    const headers = {
        Accept: 'application/json',
    };
    if (token) {
        headers.Authorization = `${tokenType} ${token}`;
    }

    const url = projectId
        ? `${BASE_URL}/api/towers?project_id=${projectId}&per_page=100`
        : `${BASE_URL}/api/towers?per_page=100`;

    const res = await fetch(url, {
        method: 'GET',
        headers,
    });

    const json = await res.json();
    if (!res.ok) {
        throw new Error(json?.message || `Failed to fetch towers (Status ${res.status})`);
    }

    const rawList = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data)
            ? json.data
            : Array.isArray(json?.data?.data)
                ? json.data.data
                : [];

    const filtered = filterTowersByProject(rawList, projectId);

    return filtered.map((t) => ({
        id: String(t.id),
        name: t.name || t.code || `Tower #${t.id}`,
        code: t.code || '',
        system_type: t.system_type || '',
        project_id: t.project_id || null,
        status: t.status || '',
        raw: t,
    }));
};

/* =====================================================
   COMPONENTS
   ===================================================== */

function SectionTitle({ children, hint }) {
    return (
        <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>{children}</Text>
            {!!hint && <Text style={styles.sectionHint}>{hint}</Text>}
        </View>
    );
}

function Chip({ label, sublabel, selected, onPress }) {
    return (
        <TouchableOpacity
            style={[styles.chip, selected && styles.chipActive]}
            activeOpacity={0.7}
            onPress={onPress}
        >
            <Text style={[styles.chipText, selected && styles.chipTextActive]}>{label}</Text>
            {!!sublabel && (
                <Text style={[styles.chipSubText, selected && styles.chipSubTextActive]}>
                    {sublabel}
                </Text>
            )}
        </TouchableOpacity>
    );
}

function Placeholder({ icon, text, onRetry }) {
    return (
        <View style={styles.placeholder}>
            <Ionicons name={icon} size={28} color={colors.textMuted} />
            <Text style={styles.placeholderText}>{text}</Text>
            {!!onRetry && (
                <TouchableOpacity style={styles.retryBtn} onPress={onRetry} activeOpacity={0.7}>
                    <Ionicons name="refresh-outline" size={16} color={colors.blue} />
                    <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

function Loading({ text }) {
    return (
        <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.blue} size="small" />
            <Text style={styles.loadingText}>{text}</Text>
        </View>
    );
}

/* =====================================================
   SCREEN
   ===================================================== */

export default function SaftyScreenStatus({ navigation, route }) {
    // Reload when coming back to this screen (e.g. after creating or editing something)
    useRefreshOnFocus(() => loadTowers(true));

    const routeProject = route?.params?.project;
    const [tower, setTower] = useState(null);
    const [towers, setTowers] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);

    const loadTowers = useCallback(async (isRefresh = false) => {
        if (isRefresh) {
            setRefreshing(true);
        } else {
            setLoadingTowers(true);
        }
        setErrorMessage(null);

        try {
            const selProj = await getSelectedProject(route?.params);
            const list = await fetchTowersApi(selProj?.id);
            setTowers(list);
        } catch (err) {
            console.warn('[SaftyScreenStatus] Error fetching towers:', err);
            setErrorMessage(err.message || 'Unable to load towers.');
        } finally {
            setLoadingTowers(false);
            setRefreshing(false);
        }
    }, [route?.params]);

    useEffect(() => {
        loadTowers();
    }, [loadTowers]);

    const filteredTowers = towers.filter((t) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
            (t.name && t.name.toLowerCase().includes(q)) ||
            (t.code && t.code.toLowerCase().includes(q)) ||
            (t.system_type && t.system_type.toLowerCase().includes(q))
        );
    });

    const canContinue = !!tower;

    const handleNext = () => {
        if (!canContinue) return;
        navigation?.navigate?.('SaftyScreenSelectUnit', {
            tower,
            project: routeProject || tower.project_id,
        });
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerBtn}
                    activeOpacity={0.7}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="chevron-back" size={24} color={colors.white} />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>Safety Screen Status</Text>

                <TouchableOpacity
                    style={[styles.headerBtn, { alignItems: 'flex-end' }]}
                    activeOpacity={0.7}
                    onPress={() => loadTowers(true)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons name="refresh-outline" size={20} color={colors.white} />
                </TouchableOpacity>
            </View>

            <ScrollView
                style={styles.scroll}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => loadTowers(true)}
                        colors={[colors.blue]}
                        tintColor={colors.blue}
                    />
                }
            >
                {/* Search box if there are multiple towers */}
                {towers.length > 5 && (
                    <View style={styles.searchContainer}>
                        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                        <TextInput
                            style={styles.searchInput}
                            placeholder="Search tower name or code..."
                            placeholderTextColor={colors.textMuted}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            clearButtonMode="while-editing"
                        />
                        {searchQuery.length > 0 && (
                            <TouchableOpacity onPress={() => setSearchQuery('')}>
                                <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                            </TouchableOpacity>
                        )}
                    </View>
                )}

                {/* ---------- TOWER SECTION ---------- */}
                <SectionTitle
                    hint={
                        filteredTowers.length > 0
                            ? `${filteredTowers.length} ${filteredTowers.length === 1 ? 'tower' : 'towers'}`
                            : null
                    }
                >
                    Select Tower
                </SectionTitle>

                {loadingTowers ? (
                    <Loading text="Fetching towers from server..." />
                ) : errorMessage ? (
                    <Placeholder
                        icon="alert-circle-outline"
                        text={errorMessage}
                        onRetry={() => loadTowers(false)}
                    />
                ) : filteredTowers.length === 0 ? (
                    <Placeholder
                        icon="business-outline"
                        text={searchQuery ? 'No towers matching your search.' : 'No towers'}
                        onRetry={!searchQuery ? () => loadTowers(false) : null}
                    />
                ) : (
                    <View style={styles.chipWrap}>
                        {filteredTowers.map((t) => (
                            <Chip
                                key={t.id}
                                label={t.name}
                                sublabel={t.code && t.code !== t.name ? t.code : null}
                                selected={tower?.id === t.id}
                                onPress={() => setTower(t)}
                            />
                        ))}
                    </View>
                )}

                {/* Breadcrumb / Active selection details */}
                {!!tower && (
                    <View style={styles.selectionCard}>
                        <View style={styles.selectionCardHeader}>
                            <Ionicons name="checkmark-circle" size={18} color={colors.green ?? '#10B981'} />
                            <Text style={styles.selectionCardTitle}>Selected Tower</Text>
                        </View>
                        <Text style={styles.selectionCardName}>{tower.name}</Text>
                        {!!tower.code && <Text style={styles.selectionCardSub}>Code: {tower.code}</Text>}
                        {!!tower.system_type && (
                            <Text style={styles.selectionCardSub}>Type: {tower.system_type}</Text>
                        )}
                    </View>
                )}
            </ScrollView>

            {/* Footer action */}
            <View style={styles.footer}>
                <TouchableOpacity
                    style={[styles.nextButton, !canContinue && styles.nextButtonDisabled]}
                    activeOpacity={0.85}
                    onPress={handleNext}
                    disabled={!canContinue}
                >
                    <Text style={styles.nextText}>Next</Text>
                    <Ionicons
                        name="arrow-forward"
                        size={18}
                        color={colors.white}
                        style={{ marginLeft: 6 }}
                    />
                </TouchableOpacity>
            </View>

            {/* Bottom Navigation */}
            <BottomTabBar active="Home" onNavigate={(route) => navigation?.navigate?.(route)} />
        </SafeAreaView>
    );
}

/* =====================================================
   STYLES
   ===================================================== */

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: HEADER_BG,
    },

    scroll: {
        flex: 1,
        backgroundColor: colors.bg,
    },

    /* Header */
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        height: 54,
        paddingHorizontal: 16,
        backgroundColor: HEADER_BG,
    },

    headerBtn: {
        width: 32,
        alignItems: 'flex-start',
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.white,
    },

    content: {
        paddingHorizontal: 20,
        paddingTop: 16,
        paddingBottom: 28,
    },

    /* Search Bar */
    searchContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.white,
        borderRadius: 10,
        paddingHorizontal: 12,
        height: 44,
        borderWidth: 1,
        borderColor: colors.border,
        marginBottom: 10,
    },

    searchInput: {
        flex: 1,
        fontSize: 14,
        color: colors.textPrimary,
        marginLeft: 8,
    },

    /* Section headings */
    sectionTitleRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'space-between',
        marginTop: 10,
        marginBottom: 12,
    },

    sectionTitle: {
        fontSize: 14,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    sectionHint: {
        fontSize: 12,
        color: colors.textSecondary,
    },

    /* Chips */
    chipWrap: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: -4,
    },

    chip: {
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.white,
        marginHorizontal: 4,
        marginBottom: 8,
        minWidth: 92,
        alignItems: 'center',
    },

    chipActive: {
        borderColor: colors.blue,
        backgroundColor: colors.blueLight,
    },

    chipText: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    chipTextActive: {
        color: colors.blue,
        fontWeight: '800',
    },

    chipSubText: {
        fontSize: 10,
        color: colors.textMuted,
        marginTop: 2,
    },

    chipSubTextActive: {
        color: colors.blue,
        fontWeight: '600',
    },

    /* Placeholders / loading / retry */
    placeholder: {
        alignItems: 'center',
        paddingVertical: 26,
        paddingHorizontal: 20,
        borderRadius: 12,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: colors.border,
        backgroundColor: colors.white,
    },

    placeholderText: {
        marginTop: 8,
        fontSize: 12.5,
        color: colors.textSecondary,
        textAlign: 'center',
    },

    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 12,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: 8,
        backgroundColor: colors.blueLight,
    },

    retryText: {
        marginLeft: 6,
        fontSize: 13,
        fontWeight: '700',
        color: colors.blue,
    },

    loadingRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 22,
        paddingHorizontal: 16,
        borderRadius: 12,
        backgroundColor: colors.white,
    },

    loadingText: {
        marginLeft: 10,
        fontSize: 13,
        color: colors.textSecondary,
    },

    /* Selected tower card */
    selectionCard: {
        marginTop: 16,
        padding: 14,
        borderRadius: 12,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
    },

    selectionCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 6,
    },

    selectionCardTitle: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.textMuted,
        marginLeft: 6,
        textTransform: 'uppercase',
    },

    selectionCardName: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
        marginBottom: 2,
    },

    selectionCardSub: {
        fontSize: 12,
        color: colors.textSecondary,
        marginTop: 1,
    },

    /* Footer */
    footer: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        backgroundColor: colors.white,
        borderTopWidth: 1,
        borderTopColor: colors.border,
    },

    nextButton: {
        height: 50,
        borderRadius: 10,
        backgroundColor: colors.blue,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },

    nextButtonDisabled: {
        backgroundColor: colors.border,
    },

    nextText: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },
});