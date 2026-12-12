import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
    View,
    Text,
    ScrollView,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    StatusBar,
    Modal,
    Pressable,
    useWindowDimensions,
    ActivityIndicator,
    RefreshControl,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons, Feather } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import BottomTabBar from '../components/BottomTabBar';
import SideMenu from '../components/SideMenu';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

// ---------------------------------------------------------------------------
// CONFIG & CONSTANTS
// ---------------------------------------------------------------------------
import { apiFetch } from '../utils/api';

const COLORS = {
    navy: '#0F2A5C',
    navyDark: '#0B1E44',
    blue: '#1D4ED8',
    blueSoft: '#EEF3FF',
    red: '#DC2626',
    redBg: '#FDECEC',
    orange: '#F97316',
    orangeBg: '#FFF1E0',
    green: '#16A34A',
    greenBg: '#E9FAEF',
    border: '#E3E7EE',
    bg: '#F5F6F8',
    card: '#FFFFFF',
    textPrimary: '#12203F',
    textSecondary: '#6B7280',
    greyBg: '#EEF1F5',
};

// Fallback Towers in case API returns empty or pending load
const STATUS_STYLES = {
    Open: { color: COLORS.blue },
    'In Progress': { color: COLORS.orange },
    Overdue: { color: COLORS.red },
    Completed: { color: COLORS.green },
    Pending: { color: COLORS.orange },
    Closed: { color: COLORS.textSecondary },
    Blocked: { color: COLORS.red },
    Draft: { color: COLORS.textSecondary },
};

function formatStatus(rawStatus) {
    if (!rawStatus) return 'Open';
    const s = String(rawStatus).trim();
    if (s.includes('_') || s === s.toLowerCase()) {
        return s
            .split(/[_\s]+/)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(' ');
    }
    return s;
}

function getStatusStyle(status) {
    if (STATUS_STYLES[status]) return STATUS_STYLES[status];
    const s = String(status || '').toLowerCase().replace(/[\s_-]+/g, '');
    if (s.includes('complete') || s.includes('close') || s.includes('resolve') || s.includes('done') || s.includes('pass')) {
        return { color: COLORS.green };
    }
    if (s.includes('progress') || s.includes('pend') || s.includes('review') || s.includes('submit')) {
        return { color: COLORS.orange };
    }
    if (s.includes('overdue') || s.includes('reject') || s.includes('cancel') || s.includes('block') || s.includes('fail')) {
        return { color: COLORS.red };
    }
    return { color: COLORS.blue };
}

const PRIORITY_STYLES = {
    High: { color: COLORS.red, bg: COLORS.redBg },
    Medium: { color: COLORS.orange, bg: COLORS.orangeBg },
    Low: { color: COLORS.green, bg: COLORS.greenBg },
    high: { color: COLORS.red, bg: COLORS.redBg },
    medium: { color: COLORS.orange, bg: COLORS.orangeBg },
    low: { color: COLORS.green, bg: COLORS.greenBg },
};

const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'open', label: 'Open' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'overdue', label: 'Overdue' },
    { key: 'completed', label: 'Completed' },
    { key: 'not_seen', label: 'Not Seen' },
];

// seen_status: null or missing (self-assigned, closed unseen, flag off) shows no badge
const SEEN_BADGES = {
    seen: { label: 'Seen', icon: 'eye-outline', color: COLORS.green },
    not_seen: { label: 'Not seen', icon: 'eye-off-outline', color: COLORS.orange },
};

/** Maps raw API task item into UI representation */
function mapTask(raw) {
    const towerObj = raw.tower && typeof raw.tower === 'object' ? raw.tower : null;
    const towerName = raw.tower_name ?? towerObj?.name ?? (typeof raw.tower === 'string' ? raw.tower : '');
    const towerId = raw.tower_id ?? towerObj?.id ?? null;

    const rawPriority = String(raw.priority || 'Medium').toLowerCase();
    let priority = 'Medium';
    if (rawPriority === 'high') priority = 'High';
    else if (rawPriority === 'low') priority = 'Low';
    else if (rawPriority === 'medium') priority = 'Medium';

    // Show exact status from backend (formatted for display)
    const status = formatStatus(raw.status);

    const dueDateStr = raw.due_date || raw.due || null;
    let overdue = false;
    let dueFormatted = 'No due date';
    if (dueDateStr) {
        const d = new Date(dueDateStr);
        if (!isNaN(d.getTime())) {
            dueFormatted = `Due: ${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
            const isFinished = String(raw.status || '').toLowerCase().includes('complete') || String(raw.status || '').toLowerCase().includes('close');
            if (d < new Date() && !isFinished) {
                overdue = true;
            }
        } else {
            dueFormatted = `Due: ${dueDateStr}`;
        }
    }

    const normStatus = String(raw.status || '').toLowerCase().replace(/[\s_-]+/g, '');
    let icon = { lib: 'ion', name: 'clipboard-outline', color: '#1D4ED8', bg: '#EEF3FF' };
    if (normStatus.includes('complete') || normStatus.includes('close') || normStatus.includes('resolve')) {
        icon = { lib: 'ion', name: 'checkmark-circle-outline', color: '#16A34A', bg: '#E9FAEF' };
    } else if (normStatus.includes('overdue') || overdue) {
        icon = { lib: 'ion', name: 'alert-circle-outline', color: '#DC2626', bg: '#FDECEC' };
    } else if (normStatus.includes('progress') || normStatus.includes('pend') || normStatus.includes('review')) {
        icon = { lib: 'mci', name: 'wall', color: '#8A5CD6', bg: '#EEE6FA' };
    } else if (priority === 'High') {
        icon = { lib: 'ion', name: 'business-outline', color: '#3B7DDB', bg: '#E5EFFC' };
    }

    return {
        id: raw.id ? (String(raw.id).startsWith('TSK') ? String(raw.id) : `#${raw.id}`) : `TSK-${Date.now()}`,
        rawId: raw.id,
        title: raw.title || raw.name || 'Untitled Task',
        location: towerName ? `${towerName}${raw.location ? ' – ' + raw.location : ''}` : (raw.location || 'Site Location'),
        tower: towerName,
        towerId: towerId != null ? String(towerId) : null,
        due: dueFormatted,
        due_date: dueDateStr,
        priority,
        status,
        rawStatus: raw.status,
        seenStatus: raw.seen_status ?? null,
        icon,
        overdue,
        time: raw.time || '',
        costCode: raw.cost_code || raw.costCode || '',
        description: raw.description || '',
        startDate: raw.start_date || raw.startDate || '',
        endDate: raw.end_date || raw.endDate || '',
        assignee: raw.assignee?.name || raw.assigned_to || '',
        _raw: raw,
    };
}

function TaskIcon({ icon }) {
    const Comp = icon.lib === 'mci' ? MaterialCommunityIcons : Ionicons;
    return (
        <View style={[styles.taskIconWrap, { backgroundColor: icon.bg }]}>
            <Comp name={icon.name} size={20} color={icon.color} />
        </View>
    );
}

function TowerDropdown({ tower, empty, onPress }) {
    return (
        <TouchableOpacity style={styles.towerBox} activeOpacity={0.7} onPress={onPress}>
            <View style={styles.towerIconWrap}>
                <MaterialCommunityIcons
                    name="office-building-outline"
                    size={18}
                    color={COLORS.blue}
                />
            </View>

            <View style={styles.towerTextWrap}>
                <Text style={styles.towerLabel}>Tower</Text>
                <Text style={styles.towerValue} numberOfLines={1}>
                    {tower ? tower.name : empty ? 'No towers' : 'Select tower'}
                </Text>
            </View>

            <Ionicons name="chevron-down" size={19} color={COLORS.textSecondary} />
        </TouchableOpacity>
    );
}

function TowerPickerModal({ visible, towers, selected, onSelect, onClose }) {
    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <Pressable style={styles.dialogOverlay} onPress={onClose}>
                <Pressable style={styles.dialog} onPress={() => { }}>
                    <View style={styles.dialogHeader}>
                        <Text style={styles.dialogTitle}>Select Tower</Text>

                        <TouchableOpacity
                            onPress={onClose}
                            activeOpacity={0.7}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                            <Ionicons name="close" size={22} color={COLORS.textSecondary} />
                        </TouchableOpacity>
                    </View>

                    <ScrollView
                        style={styles.dialogList}
                        contentContainerStyle={styles.dialogListContent}
                        showsVerticalScrollIndicator={false}
                        bounces={false}
                    >
                        {towers.map((tower) => {
                            const isSelected = String(tower.id) === String(selected?.id);
                            return (
                                <TouchableOpacity
                                    key={tower.id}
                                    style={[styles.dialogRow, isSelected && styles.dialogRowSelected]}
                                    activeOpacity={0.7}
                                    onPress={() => onSelect(tower)}
                                >
                                    <View style={styles.dialogRowText}>
                                        <Text
                                            style={[styles.dialogRowTitle, isSelected && { color: COLORS.blue }]}
                                            numberOfLines={1}
                                        >
                                            {tower.name}
                                        </Text>

                                        {!!tower.meta && (
                                            <Text style={styles.dialogRowMeta} numberOfLines={1}>
                                                {tower.meta}
                                            </Text>
                                        )}
                                    </View>

                                    <Ionicons
                                        name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                                        size={20}
                                        color={isSelected ? COLORS.blue : COLORS.textSecondary}
                                    />
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </Pressable>
            </Pressable>
        </Modal>
    );
}

function filterMatches(task, key) {
    if (key === 'all') return true;
    if (key === 'not_seen') return task.seenStatus === 'not_seen';
    const s = String(task.rawStatus || task.status || '').toLowerCase().replace(/[\s_-]+/g, '');
    if (key === 'open') return s === 'open' || s === 'new' || s === 'active' || s === 'created';
    if (key === 'in_progress') return s.includes('progress') || s.includes('pend') || s.includes('review') || s.includes('start');
    if (key === 'overdue') return task.overdue || s.includes('overdue');
    if (key === 'completed') return s.includes('complete') || s.includes('close') || s.includes('resolve') || s.includes('done');
    return true;
}

function isSiteIncharge(user) {
    if (!user) return false;
    const roles = Array.isArray(user.roles)
        ? user.roles
        : user.role
            ? [user.role]
            : [];
    return roles.some((r) => {
        const norm = String(typeof r === 'string' ? r : r?.name || '')
            .toLowerCase()
            .trim()
            .replace(/[\s_-]+/g, '');
        return norm === 'siteincharge' || norm === 'si';
    });
}

/** Name + designation for the side menu header */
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

export default function MyTasksScreen({ navigation, route }) {
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();

    const isTablet = width >= 700;
    const contentMaxWidth = isTablet ? 640 : undefined;

    const [activeFilter, setActiveFilter] = useState('all');
    const [query, setQuery] = useState('');

    // Role check to conditionally hide "Create Task" button for site incharge
    const [isSiteInchargeUser, setIsSiteInchargeUser] = useState(
        isSiteIncharge(route?.params?.user)
    );

    // Side drawer + logged-in user shown in it
    const [menuVisible, setMenuVisible] = useState(false);
    const [menuUser, setMenuUser] = useState(toMenuUser(route?.params?.user));

    useEffect(() => {
        if (route?.params?.user) {
            setIsSiteInchargeUser(isSiteIncharge(route.params.user));
            setMenuUser(toMenuUser(route.params.user));
            return;
        }
        SecureStore.getItemAsync('auth_user').then((raw) => {
            if (!raw) return;
            try {
                const user = JSON.parse(raw);
                setIsSiteInchargeUser(isSiteIncharge(user));
                setMenuUser(toMenuUser(user));
            } catch (_) {}
        });
    }, [route?.params?.user]);

    // API Data state
    const [towers, setTowers] = useState([]);
    const [towersLoaded, setTowersLoaded] = useState(false);
    const [selectedTower, setSelectedTower] = useState(null);
    const [showTowerModal, setShowTowerModal] = useState(false);

    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    // Fetch Towers from GET /api/towers
    const fetchTowers = useCallback(async () => {
        try {
            const selProj = await getSelectedProject(route?.params);
            const projId = selProj?.id;

            const json = await apiFetch('/api/towers', {
                params: { project_id: projId, per_page: 100 },
            });
            if (json?.data) {
                const rawTowers = Array.isArray(json.data?.items)
                    ? json.data.items
                    : Array.isArray(json.data)
                        ? json.data
                        : Array.isArray(json.data?.data)
                            ? json.data.data
                            : [];

                const filtered = filterTowersByProject(rawTowers, projId);

                const mappedTowers = filtered.map(t => ({
                    id: String(t.id),
                    name: t.name,
                    meta: t.description || t.meta || (t.floors ? `${t.floors} floors` : ''),
                    _raw: t,
                }));
                setTowers(mappedTowers);
                setTowersLoaded(true);
                // Keep the current tower if it belongs to this project, else default to its first tower
                setSelectedTower((prev) =>
                    mappedTowers.find((t) => t.id === String(prev?.id)) ?? mappedTowers[0] ?? null
                );
            }
        } catch (err) {
            console.warn('[MyTasks] Error fetching towers:', err);
        }
    }, [route?.params]);

    // Fetch Tasks from GET /api/tasks
    const fetchTasks = useCallback(async (isRefresh = false) => {
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        try {
            const json = await apiFetch('/api/tasks', {
                params: { per_page: 100, page: 1 },
            });

            const rawTasks = Array.isArray(json.data)
                ? json.data
                : Array.isArray(json.data?.items)
                    ? json.data.items
                    : Array.isArray(json.data?.data)
                        ? json.data.data
                        : [];

            const mapped = rawTasks.map(mapTask);
            setTasks(mapped);
        } catch (err) {
            console.warn('[MyTasks] Error fetching tasks:', err);
            setError(err.message ?? 'Network error');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, []);

    // Back from Create Task: show the tower the new task was created in
    useEffect(() => {
        if (route?.params?.createdTaskTower) setSelectedTower(route.params.createdTaskTower);
    }, [route?.params?.createdTaskTower]);

    const onRefresh = useCallback(() => {
        fetchTowers();
        fetchTasks(true);
    }, [fetchTowers, fetchTasks]);

    useEffect(() => {
        fetchTowers();
        fetchTasks();
    }, [fetchTowers, fetchTasks]);

    useFocusEffect(
        useCallback(() => {
            fetchTasks(true);
        }, [fetchTasks])
    );

    const handleSelectTower = (tower) => {
        setSelectedTower(tower);
        setShowTowerModal(false);
    };

    const openTaskDetails = (task) => {
        navigation.navigate('TaskDetails', { task });
    };

    const openCreateTask = () => {
        navigation.navigate('CreateTask', {
            tower: selectedTower?.name ?? '',
            towerId: selectedTower?.id ?? '',
        });
    };

    // Filter tasks by selected tower. /api/tasks returns tasks from every
    // project, so with no tower selected (e.g. the project has no towers)
    // nothing is shown instead of other projects' tasks.
    const towerTasks = useMemo(() => {
        if (!selectedTower) return [];

        const wantedId = String(selectedTower.id);
        const wantedName = String(selectedTower.name).toLowerCase();

        return tasks.filter((t) => {
            const id = t.towerId ? String(t.towerId) : '';
            const name = t.tower ? String(t.tower).toLowerCase() : '';

            // Only tasks that belong to the selected tower — tasks with no tower are excluded.
            return (id && id === wantedId) || (name && name === wantedName);
        });
    }, [tasks, selectedTower]);

    // Calculate dynamic counts for filter chips
    const filterCounts = useMemo(() => {
        const counts = { all: towerTasks.length, open: 0, in_progress: 0, overdue: 0, completed: 0, not_seen: 0 };
        towerTasks.forEach((t) => {
            if (filterMatches(t, 'open')) counts.open++;
            if (filterMatches(t, 'in_progress')) counts.in_progress++;
            if (filterMatches(t, 'overdue')) counts.overdue++;
            if (filterMatches(t, 'completed')) counts.completed++;
            if (filterMatches(t, 'not_seen')) counts.not_seen++;
        });
        return counts;
    }, [towerTasks]);

    // The seen fields are missing while the server has seen tracking off, so hide the chip
    const visibleFilters = useMemo(() => {
        const seenTrackingOn = tasks.some((t) => 'seen_status' in t._raw);
        return FILTERS.filter((f) => f.key !== 'not_seen' || seenTrackingOn);
    }, [tasks]);

    const filteredTasks = useMemo(() => {
        const q = query.trim().toLowerCase();
        return towerTasks.filter((t) => filterMatches(t, activeFilter)).filter((t) => {
            if (!q) return true;
            return (
                t.title.toLowerCase().includes(q) ||
                t.id.toLowerCase().includes(q) ||
                t.location.toLowerCase().includes(q)
            );
        });
    }, [towerTasks, activeFilter, query]);

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="light-content" backgroundColor={COLORS.navy} />

            {/* Header — dark navy */}
            <View style={[styles.header, { paddingTop: 8 }]}>
                <View style={styles.headerTopRow}>
                    <TouchableOpacity
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        activeOpacity={0.7}
                        onPress={() => setMenuVisible(true)}
                    >
                        <Ionicons name="menu" size={24} color="#fff" />
                    </TouchableOpacity>

                    <View style={styles.headerTitleWrap}>
                        <Text style={styles.headerTitle}>My Tasks</Text>
                    </View>

                    <TouchableOpacity
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={onRefresh}
                    >
                        <Feather name="refresh-cw" size={20} color="#fff" />
                    </TouchableOpacity>
                </View>

                {/* Status filter chips with dynamic counts */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.filterRow}
                >
                    {visibleFilters.map((f) => {
                        const active = activeFilter === f.key;
                        const count = filterCounts[f.key] ?? 0;
                        return (
                            <TouchableOpacity
                                key={f.key}
                                style={[styles.filterChip, active && styles.filterChipActive]}
                                onPress={() => setActiveFilter(f.key)}
                            >
                                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                                    {f.label} ({count})
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>
            </View>

            <ScrollView
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: 24 },
                ]}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={onRefresh}
                        colors={[COLORS.blue]}
                        tintColor={COLORS.blue}
                    />
                }
            >
                <View style={[styles.contentWrap, contentMaxWidth && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
                    {/* Tower Dropdown */}
                    <TowerDropdown
                        tower={selectedTower}
                        empty={towersLoaded && towers.length === 0}
                        onPress={() => {
                            if (towersLoaded && towers.length === 0) return;
                            setShowTowerModal(true);
                        }}
                    />

                    {/* Search Bar */}
                    <View style={styles.searchRow}>
                        <View style={styles.searchBox}>
                            <Ionicons name="search" size={18} color={COLORS.textSecondary} />
                            <TextInput
                                style={styles.searchInput}
                                placeholder="Search by task title, ID, or location"
                                placeholderTextColor={COLORS.textSecondary}
                                value={query}
                                onChangeText={setQuery}
                            />
                        </View>
                    </View>

                    {/* Loading & Error Indicators */}
                    {loading && !refreshing && (
                        <View style={styles.loaderWrap}>
                            <ActivityIndicator size="large" color={COLORS.blue} />
                            <Text style={styles.loaderText}>Fetching tasks...</Text>
                        </View>
                    )}

                    {error && !loading && (
                        <View style={styles.errorBox}>
                            <Ionicons name="alert-circle-outline" size={24} color={COLORS.red} />
                            <Text style={styles.errorText}>{error}</Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={fetchTasks}>
                                <Text style={styles.retryBtnText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Task list */}
                    {!loading && !error && (
                        <View style={styles.card}>
                            {filteredTasks.map((task, index) => {
                                const statusStyle = getStatusStyle(task.status);
                                const priorityStyle = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.Medium;
                                const seenBadge = SEEN_BADGES[task.seenStatus];
                                return (
                                    <TouchableOpacity
                                        key={task.id}
                                        style={[
                                            styles.taskRow,
                                            index === filteredTasks.length - 1 && { borderBottomWidth: 0 },
                                        ]}
                                        activeOpacity={0.7}
                                        onPress={() => openTaskDetails(task)}
                                    >
                                        <TaskIcon icon={task.icon} />

                                        <View style={styles.taskBody}>
                                            <Text style={styles.taskTitle} numberOfLines={1}>{task.title}</Text>
                                            <Text style={styles.taskMeta}>Task ID:  {task.id}</Text>
                                            <View style={styles.taskMetaRow}>
                                                <Ionicons name="location-outline" size={13} color={COLORS.textSecondary} />
                                                <Text style={styles.taskMetaText} numberOfLines={1}>{task.location}</Text>
                                            </View>
                                            <View style={styles.taskMetaRow}>
                                                <Ionicons
                                                    name="calendar-outline"
                                                    size={13}
                                                    color={task.overdue ? COLORS.red : COLORS.textSecondary}
                                                />
                                                <Text
                                                    style={[styles.taskMetaText, task.overdue && { color: COLORS.red, fontWeight: '600' }]}
                                                    numberOfLines={1}
                                                >
                                                    {task.due}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={styles.taskRight}>
                                            <View style={[styles.priorityPill, { backgroundColor: priorityStyle.bg }]}>
                                                <Text style={[styles.priorityPillText, { color: priorityStyle.color }]}>
                                                    {task.priority}
                                                </Text>
                                            </View>
                                            <View style={styles.statusRow}>
                                                <Text style={[styles.statusText, { color: statusStyle.color }]}>
                                                    {task.status}
                                                </Text>
                                                <Ionicons name="chevron-forward" size={16} color={COLORS.textSecondary} />
                                            </View>
                                            {!!seenBadge && (
                                                <View style={styles.seenBadge}>
                                                    <Ionicons name={seenBadge.icon} size={13} color={seenBadge.color} />
                                                    <Text style={[styles.seenBadgeText, { color: seenBadge.color }]}>
                                                        {seenBadge.label}
                                                    </Text>
                                                </View>
                                            )}
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}

                            {filteredTasks.length === 0 && (
                                <View style={styles.emptyState}>
                                    <Ionicons name="clipboard-outline" size={32} color={COLORS.textSecondary} />
                                    <Text style={styles.emptyStateText}>
                                        {towersLoaded && towers.length === 0
                                            ? 'No towers in this project, so there are no tasks.'
                                            : 'No tasks match your tower, search, or filter.'}
                                    </Text>
                                </View>
                            )}
                        </View>
                    )}

                    {/* Create Task - Only visible for roles other than Site Incharge */}
                    {!isSiteInchargeUser && (
                        <TouchableOpacity
                            style={styles.createBtn}
                            activeOpacity={0.85}
                            onPress={openCreateTask}
                        >
                            <Ionicons name="add" size={20} color="#fff" />
                            <Text style={styles.createBtnText}>Create Task</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </ScrollView>

            {/* Tower selection popup */}
            <TowerPickerModal
                visible={showTowerModal}
                towers={towers}
                selected={selectedTower}
                onSelect={handleSelectTower}
                onClose={() => setShowTowerModal(false)}
            />

            {/* Side menu */}
            <SideMenu
                visible={menuVisible}
                onClose={() => setMenuVisible(false)}
                active=""
                user={menuUser}
                onNavigate={(screen) => navigation.navigate(screen)}
            />

            {/* Common bottom navigation — shared across all screens */}
            <BottomTabBar
                active="Tasks"
                onNavigate={(route) => navigation.navigate(route)}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.navy },

    header: {
        backgroundColor: COLORS.navy,
        paddingHorizontal: 16,
        paddingBottom: 14,
    },
    headerTopRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    headerTitleWrap: { alignItems: 'center' },
    headerTitle: { fontSize: 19, fontWeight: '700', color: '#fff' },
    siteRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
    siteText: { fontSize: 12.5, color: '#C9D3E6', marginRight: 4 },

    filterRow: { paddingTop: 14, paddingRight: 8, gap: 8 },
    filterChip: {
        borderRadius: 20,
        paddingVertical: 8,
        paddingHorizontal: 14,
        marginRight: 8,
        backgroundColor: 'rgba(255,255,255,0.08)',
    },
    filterChipActive: { backgroundColor: '#fff' },
    filterChipText: { fontSize: 12.5, color: '#D9E0EF', fontWeight: '600' },
    filterChipTextActive: { color: COLORS.navy },

    scrollContent: { backgroundColor: COLORS.bg, flexGrow: 1 },
    contentWrap: { flex: 1 },

    /* Tower dropdown */
    towerBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        marginHorizontal: 16,
        marginTop: 16,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    towerIconWrap: {
        width: 34,
        height: 34,
        borderRadius: 9,
        backgroundColor: COLORS.blueSoft,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    towerTextWrap: { flex: 1 },
    towerLabel: { fontSize: 10.5, fontWeight: '600', color: COLORS.textSecondary, marginBottom: 1 },
    towerValue: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },

    searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12 },
    searchBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 10,
        height: 46,
        paddingHorizontal: 12,
    },
    searchInput: { flex: 1, marginLeft: 8, fontSize: 14, color: COLORS.textPrimary },

    card: {
        backgroundColor: COLORS.card,
        marginHorizontal: 16,
        marginTop: 16,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: COLORS.border,
        paddingHorizontal: 4,
    },

    taskRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingVertical: 14,
        paddingHorizontal: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    taskIconWrap: {
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    taskBody: { flex: 1, minWidth: 0, paddingRight: 8 },
    taskTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.textPrimary },
    taskMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 3 },
    taskMetaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3, gap: 4 },
    taskMetaText: { fontSize: 12, color: COLORS.textSecondary, flexShrink: 1 },

    taskRight: { alignItems: 'flex-end', minWidth: 78 },
    priorityPill: {
        borderRadius: 8,
        paddingVertical: 3,
        paddingHorizontal: 10,
    },
    priorityPillText: { fontSize: 11.5, fontWeight: '700' },
    statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 2 },
    statusText: { fontSize: 13, fontWeight: '700' },
    seenBadge: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 3 },
    seenBadgeText: { fontSize: 11.5, fontWeight: '600' },

    emptyState: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20 },
    emptyStateText: { fontSize: 13, color: COLORS.textSecondary, marginTop: 10, textAlign: 'center' },

    createBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginHorizontal: 16,
        marginTop: 16,
        height: 50,
        borderRadius: 12,
        backgroundColor: COLORS.blue,

        shadowColor: COLORS.blue,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
        elevation: 3,
    },
    createBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },

    statsGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginHorizontal: 16,
        marginTop: 16,
    },
    statCard: {
        flexBasis: '22%',
        flexGrow: 1,
        minWidth: 76,
        backgroundColor: COLORS.greyBg,
        borderRadius: 10,
        paddingVertical: 14,
        alignItems: 'center',
    },
    statLabel: { fontSize: 11.5, color: COLORS.textSecondary, fontWeight: '600', textAlign: 'center' },
    statValue: { fontSize: 20, fontWeight: '800', marginTop: 4 },

    /* Tower popup — centred dialog */
    dialogOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 28,
    },
    dialog: {
        width: '100%',
        maxHeight: '65%',
        backgroundColor: COLORS.card,
        borderRadius: 16,
        overflow: 'hidden',
    },
    dialogHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingTop: 16,
        paddingBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.border,
    },
    dialogTitle: { fontSize: 15.5, fontWeight: '800', color: COLORS.textPrimary },
    dialogList: { paddingHorizontal: 16 },
    dialogListContent: { paddingBottom: 16 },
    dialogRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 13,
        paddingHorizontal: 12,
        borderRadius: 10,
        marginTop: 8,
        borderWidth: 1,
        borderColor: COLORS.border,
    },
    dialogRowSelected: {
        borderColor: COLORS.blue,
        backgroundColor: COLORS.blueSoft,
    },
    dialogRowText: { flex: 1, marginRight: 10 },
    dialogRowTitle: { fontSize: 14, fontWeight: '700', color: COLORS.textPrimary },
    dialogRowMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },

    /* Loader & Error styles */
    loaderWrap: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 36,
    },
    loaderText: {
        fontSize: 13,
        color: COLORS.textSecondary,
        marginTop: 10,
        fontWeight: '500',
    },
    errorBox: {
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: COLORS.redBg,
        marginHorizontal: 16,
        marginTop: 16,
        borderRadius: 12,
        padding: 20,
    },
    errorText: {
        fontSize: 13.5,
        color: COLORS.red,
        textAlign: 'center',
        marginTop: 8,
        fontWeight: '600',
    },
    retryBtn: {
        marginTop: 12,
        paddingVertical: 8,
        paddingHorizontal: 16,
        backgroundColor: COLORS.red,
        borderRadius: 8,
    },
    retryBtnText: {
        color: '#FFF',
        fontSize: 12.5,
        fontWeight: '700',
    },
});