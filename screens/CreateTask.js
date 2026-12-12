/**
 * CreateTaskScreen.js
 * -------------------------------------------------------------
 * Task creation form for construction site-management app.
 * Connected to POST /api/tasks API endpoint.
 * -------------------------------------------------------------
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
    View,
    Text,
    TextInput,
    ScrollView,
    Pressable,
    Image,
    StyleSheet,
    StatusBar,
    Platform,
    KeyboardAvoidingView,
    Modal,
    ActivityIndicator,
    Alert,
    TouchableOpacity,
} from 'react-native';

// RN's own SafeAreaView only applies insets on iOS, which left the header
// under the Android status bar. This one handles both platforms.
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaterialCommunityIcons, Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import { ROLES, normalizeRole } from '../auth/roles';

import { BASE_URL } from '../config';

/* ----------------------------- design tokens ---------------------------- */

const theme = {
    navy: '#16296B',
    primary: '#1E50C8',
    required: '#E02B20',
    ink: '#1B2333',
    inkMuted: '#5A6478',
    inkFaint: '#8A93A6',
    line: '#D9DEEA',
    lineSoft: '#E6EAF2',
    surface: '#FFFFFF',
    canvas: '#F5F7FB',
    infoBg: '#E9F0FB',
    infoLine: '#C7D9F4',
    flag: '#E02B20',
};

const DESCRIPTION_LIMIT = 500;

const PRIORITIES = [
    { id: 'high', label: 'High', color: '#D92B2B', bg: '#FDECEA', border: '#F5B4B4' },
    { id: 'medium', label: 'Medium', color: '#B96A00', bg: '#FFF4E0', border: '#FFCC80' },
    { id: 'low', label: 'Low', color: '#1A7A43', bg: '#E6F5EC', border: '#9FDCB6' },
];

/** Returns the colour config for a given priority label/id */
function getPriorityConfig(value) {
    return (
        PRIORITIES.find(
            (p) => p.id === (value || '').toLowerCase() || p.label.toLowerCase() === (value || '').toLowerCase()
        ) ?? PRIORITIES[1]
    );
}

/* --------------------------- small building blocks ---------------------- */

function Label({ children, required, optional }) {
    return (
        <Text style={styles.label}>
            {children}
            {required ? <Text style={styles.asterisk}> *</Text> : null}
            {optional ? <Text style={styles.optional}> (Optional)</Text> : null}
        </Text>
    );
}

/** Read-only field that opens a picker/sheet when tapped. */
function SelectField({
    label,
    required,
    optional,
    value,
    placeholder,
    leadingIcon,
    avatar,
    subtitle,
    flag,
    onPress,
    onClear,
    style,
}) {
    const empty = !value;

    return (
        <View style={[styles.fieldBlock, style]}>
            <Label required={required} optional={optional}>
                {label}
            </Label>

            <Pressable
                onPress={onPress}
                android_ripple={{ color: '#E8EDF7' }}
                style={({ pressed }) => [styles.control, pressed && styles.controlPressed]}
            >
                {avatar ? (
                    <Image source={{ uri: avatar }} style={styles.avatar} />
                ) : flag ? (
                    <MaterialCommunityIcons name="flag" size={18} color={theme.flag} style={styles.leading} />
                ) : leadingIcon ? (
                    <MaterialCommunityIcons
                        name={leadingIcon}
                        size={18}
                        color={theme.inkMuted}
                        style={styles.leading}
                    />
                ) : null}

                <View style={styles.controlText}>
                    <Text style={[styles.value, empty && styles.placeholder]} numberOfLines={1}>
                        {value || placeholder}
                    </Text>
                    {subtitle ? (
                        <Text style={styles.subtitle} numberOfLines={1}>
                            {subtitle}
                        </Text>
                    ) : null}
                </View>

                {onClear ? (
                    <Pressable hitSlop={10} onPress={onClear}>
                        <Ionicons name="close" size={18} color={theme.inkFaint} />
                    </Pressable>
                ) : (
                    <Ionicons name="chevron-down" size={18} color={theme.inkMuted} />
                )}
            </Pressable>
        </View>
    );
}

/* ------------------------------ calendar sheet --------------------------- */

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const sameDay = (a, b) =>
    a && b &&
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

/** Bottom-sheet month calendar. Tapping a day selects it and closes the sheet. */
function CalendarSheet({ visible, value, onSelect, onClose }) {
    const today = startOfDay(new Date());
    const insets = useSafeAreaInsets();
    const [viewMonth, setViewMonth] = useState(
        () => new Date((value ?? today).getFullYear(), (value ?? today).getMonth(), 1)
    );

    // Re-open on the month of the currently selected date.
    useEffect(() => {
        if (visible) {
            const base = value ?? today;
            setViewMonth(new Date(base.getFullYear(), base.getMonth(), 1));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible]);

    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const leading = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < leading; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
    while (cells.length % 7 !== 0) cells.push(null);

    const weeks = [];
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

    const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();

    const pick = (date) => {
        onSelect(date);
        onClose();
    };

    const quickPicks = [
        { label: 'Today', date: today },
        { label: 'Tomorrow', date: addDays(today, 1) },
        { label: 'In 1 week', date: addDays(today, 7) },
    ];

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
            <Pressable style={styles.sheetOverlay} onPress={onClose}>
                <Pressable style={[styles.sheet, styles.calSheet, { paddingBottom: 24 + insets.bottom }]} onPress={() => { }}>
                    <View style={styles.sheetHandle} />

                    <View style={styles.sheetHeader}>
                        <View>
                            <Text style={styles.sheetTitle}>Select Due Date</Text>
                            <Text style={styles.sheetSubtitle}>Tap a date to choose it</Text>
                        </View>
                        <TouchableOpacity style={styles.sheetCloseBtn} onPress={onClose}>
                            <Ionicons name="close" size={18} color={theme.inkMuted} />
                        </TouchableOpacity>
                    </View>

                    {/* quick picks */}
                    <View style={styles.calQuickRow}>
                        {quickPicks.map((q) => {
                            const active = sameDay(q.date, value);
                            return (
                                <TouchableOpacity
                                    key={q.label}
                                    activeOpacity={0.7}
                                    style={[styles.calQuickChip, active && styles.calQuickChipActive]}
                                    onPress={() => pick(q.date)}
                                >
                                    <Text style={[styles.calQuickText, active && styles.calQuickTextActive]}>
                                        {q.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {/* month navigation */}
                    <View style={styles.calMonthBar}>
                        <TouchableOpacity
                            style={[styles.calNavBtn, isCurrentMonth && styles.calNavBtnDisabled]}
                            disabled={isCurrentMonth}
                            hitSlop={8}
                            onPress={() => setViewMonth(new Date(year, month - 1, 1))}
                        >
                            <Ionicons
                                name="chevron-back"
                                size={20}
                                color={isCurrentMonth ? 'rgba(255,255,255,0.35)' : '#FFFFFF'}
                            />
                        </TouchableOpacity>
                        <Text style={styles.calMonthTitle}>
                            {MONTH_NAMES[month]} {year}
                        </Text>
                        <TouchableOpacity
                            style={styles.calNavBtn}
                            hitSlop={8}
                            onPress={() => setViewMonth(new Date(year, month + 1, 1))}
                        >
                            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
                        </TouchableOpacity>
                    </View>

                    {/* weekday labels */}
                    <View style={styles.calWeekRow}>
                        {WEEKDAYS.map((w, i) => (
                            <Text
                                key={w}
                                style={[styles.calWeekday, (i === 0 || i === 6) && styles.calWeekend]}
                            >
                                {w}
                            </Text>
                        ))}
                    </View>

                    {/* day grid */}
                    {weeks.map((week, wi) => (
                        <View key={wi} style={styles.calWeekRow}>
                            {week.map((date, di) => {
                                if (!date) return <View key={di} style={styles.calCell} />;
                                const past = date < today;
                                const selected = sameDay(date, value);
                                const isToday = sameDay(date, today);
                                return (
                                    <Pressable
                                        key={di}
                                        disabled={past}
                                        onPress={() => pick(date)}
                                        style={styles.calCell}
                                    >
                                        {({ pressed }) => (
                                            <View
                                                style={[
                                                    styles.calDay,
                                                    isToday && styles.calDayToday,
                                                    pressed && !selected && styles.calDayPressed,
                                                    selected && styles.calDaySelected,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.calDayText,
                                                        (di === 0 || di === 6) && styles.calWeekend,
                                                        isToday && styles.calDayTodayText,
                                                        past && styles.calDayPastText,
                                                        selected && styles.calDaySelectedText,
                                                    ]}
                                                >
                                                    {date.getDate()}
                                                </Text>
                                            </View>
                                        )}
                                    </Pressable>
                                );
                            })}
                        </View>
                    ))}
                </Pressable>
            </Pressable>
        </Modal>
    );
}

/* ---------------------------- assignee filtering ------------------------- */

/** PC can assign to Site Incharge / Site Engineer users; PMO can also assign to PCs */
const SI_ROLES = [
    'site_incharge',
    'site-incharge',
    'site incharge',
    'siteincharge',
    'site_in_charge',
    'incharge',
    'site_engineer',
    'site engineer',
];

const isRoleSI = (roleStr) => {
    const r = String(roleStr || '').toLowerCase().trim();
    if (!r) return false;
    return r === 'si' || SI_ROLES.some((siRole) => r === siRole || r.includes(siRole));
};

const PC_ROLES = [
    'project_coordinator',
    'project-coordinator',
    'project coordinator',
];

const isRolePC = (roleStr) => {
    const r = String(roleStr || '').toLowerCase().trim();
    if (!r) return false;
    return r === 'pc' || PC_ROLES.some((pcRole) => r.includes(pcRole));
};

/** All role strings the API may send for a user (role, designation, roles[]) */
const userRoleStrings = (u) => [
    u?.role,
    u?.designation,
    ...(Array.isArray(u?.roles) ? u.roles.map((x) => x?.name ?? x) : []),
].filter((x) => typeof x === 'string' && x.trim());

/** Readable role for the assignee list, so PMO can tell PC and Site Incharge apart */
const assigneeRoleLabel = (u) => {
    if (u.designation) return u.designation;
    const roles = userRoleStrings(u);
    if (roles.some(isRolePC)) return 'Project Coordinator';
    if (roles.some(isRoleSI)) return 'Site Incharge';
    return u.role || u.email || u.phone || (u.id ? `ID: ${u.id}` : '');
};

/* ------------------------------- the screen ----------------------------- */

export default function CreateTaskScreen({ navigation, route }) {
    const routeTowerName = route?.params?.tower ?? '';
    const routeTowerId = route?.params?.towerId ?? '';

    // Form fields
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [selectedTower, setSelectedTower] = useState(
        routeTowerId ? { id: routeTowerId, name: routeTowerName } : null
    );
    const [priority, setPriority] = useState('high');
    const [dueDate, setDueDate] = useState(new Date());
    const [assignedTo, setAssignedTo] = useState('1'); // Default assignee ID
    const [focusedInput, setFocusedInput] = useState(null); // 'assignedTo' | null

    // Towers API state
    const [towers, setTowers] = useState([]);
    const [loadingTowers, setLoadingTowers] = useState(false);
    const [showTowerModal, setShowTowerModal] = useState(false);
    const [showPriorityModal, setShowPriorityModal] = useState(false);
    const [towerSearch, setTowerSearch] = useState('');

    // Assignees API state
    const [assignees, setAssignees] = useState([]);
    const [loadingAssignees, setLoadingAssignees] = useState(false);
    const [showAssigneeModal, setShowAssigneeModal] = useState(false);
    const [assigneeSearch, setAssigneeSearch] = useState('');
    const [selectedAssignee, setSelectedAssignee] = useState(null);

    // Date picker state
    const [showDatePicker, setShowDatePicker] = useState(false);

    // Submission state
    const [submitting, setSubmitting] = useState(false);

    // Keeps the footer buttons above the Android navigation bar / iOS home indicator
    const insets = useSafeAreaInsets();

    // Fetch Towers list from GET /api/towers
    const fetchTowers = useCallback(async () => {
        setLoadingTowers(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
            const selProj = await getSelectedProject(route?.params);
            const projId = selProj?.id;

            const url = projId ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100` : `${BASE_URL}/api/towers?per_page=100`;
            const res = await fetch(url, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();
            if (res.ok && (json.success || json.data)) {
                const rawTowers = Array.isArray(json.data?.items)
                    ? json.data.items
                    : Array.isArray(json.data)
                        ? json.data
                        : Array.isArray(json.data?.data)
                            ? json.data.data
                            : [];

                const filtered = filterTowersByProject(rawTowers, projId);

                const mappedTowers = filtered.map((t) => ({
                    id: String(t.id),
                    name: t.name,
                    meta: t.description || (t.floors ? `${t.floors} floors` : ''),
                }));
                setTowers(mappedTowers);

                // If towerId passed from route, select it
                if (routeTowerId) {
                    const found = mappedTowers.find((t) => String(t.id) === String(routeTowerId));
                    if (found) setSelectedTower(found);
                }
            }
        } catch (err) {
            console.warn('[CreateTask] Error loading towers:', err);
        } finally {
            setLoadingTowers(false);
        }
    }, [routeTowerId, route?.params]);

    // Fetch Task Assignees from GET /api/tasks/assignees?tower_id=...
    const fetchAssignees = useCallback(async (towerId) => {
        setLoadingAssignees(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const url = towerId
                ? `${BASE_URL}/api/tasks/assignees?tower_id=${towerId}`
                : `${BASE_URL}/api/tasks/assignees`;

            console.log(`[CreateTask] Fetching assignees from: ${url}`);
            const res = await fetch(url, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();
            console.log('[CreateTask] Assignees API response:', res.status, JSON.stringify(json));

            if (res.ok && (json.success || json.data || Array.isArray(json))) {
                const dataObj = json.data || json;
                const rawList = Array.isArray(dataObj?.assignees)
                    ? dataObj.assignees
                    : Array.isArray(json.assignees)
                        ? json.assignees
                        : Array.isArray(dataObj?.items)
                            ? dataObj.items
                            : Array.isArray(dataObj)
                                ? dataObj
                                : Array.isArray(dataObj?.data)
                                    ? dataObj.data
                                    : [];

                // Site Incharge users (plus PCs when a PMO is assigning), never the logged-in user themselves
                let selfId = null;
                let viewerIsPmo = false;
                try {
                    const rawUser = await SecureStore.getItemAsync('auth_user');
                    const self = rawUser ? JSON.parse(rawUser) : null;
                    selfId = self?.id ?? null;
                    viewerIsPmo = userRoleStrings(self).some((r) => normalizeRole(r) === ROLES.PMO);
                } catch (_) { }

                const eligible = rawList.filter((u) => {
                    if (selfId != null && String(u.id) === String(selfId)) return false;
                    const roles = userRoleStrings(u);
                    // If the API sends no role info for this user, keep them rather than hide everyone
                    return roles.length === 0
                        || roles.some(isRoleSI)
                        || (viewerIsPmo && roles.some(isRolePC));
                });

                const mapped = eligible.map((u) => ({
                    id: String(u.id),
                    name: u.name || u.full_name || u.user_name || u.email || `User #${u.id}`,
                    role: assigneeRoleLabel(u),
                    avatar: u.avatar || u.profile_photo_url || u.profile_photo_path || null,
                    raw: u,
                }));

                setAssignees(mapped);

                // If default_assignee_id is provided by the API, pre-select it if not already selected
                const defaultId = dataObj?.default_assignee_id;
                if (defaultId) {
                    const foundDefault = mapped.find((m) => String(m.id) === String(defaultId));
                    if (foundDefault) {
                        setSelectedAssignee((prev) => prev || foundDefault);
                        setAssignedTo(String(defaultId));
                    }
                }
            }
        } catch (err) {
            console.warn('[CreateTask] Error loading assignees:', err);
        } finally {
            setLoadingAssignees(false);
        }
    }, []);

    useEffect(() => {
        fetchTowers();
    }, [fetchTowers]);

    useEffect(() => {
        fetchAssignees(selectedTower?.id);
    }, [selectedTower?.id, fetchAssignees]);

    // Format date as YYYY-MM-DD
    const formatDateYMD = (date) => {
        if (!date) return '';
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    };

    // Format date for display e.g. "16 Aug 2026"
    const formatDateDisplay = (date) => {
        if (!date) return '';
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
    };

    const canSubmit = title.trim().length > 0 && selectedTower && dueDate;

    // Handle Create Task submission (POST /api/tasks)
    const handleSubmit = async () => {
        if (!title.trim()) {
            Alert.alert('Required', 'Please enter a task title.');
            return;
        }
        if (!selectedTower?.id) {
            Alert.alert('Required', 'Please select a tower.');
            return;
        }

        setSubmitting(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const payload = {
                title: title.trim(),
                description: description.trim() || null,
                assigned_to: selectedAssignee?.id ? Number(selectedAssignee.id) : (assignedTo ? Number(assignedTo) : 1),
                tower_id: Number(selectedTower.id),
                due_date: formatDateYMD(dueDate),
                status: 'open',
                priority: priority.toLowerCase(),
            };

            console.log('[CreateTask] Submitting payload:', payload);

            const res = await fetch(`${BASE_URL}/api/tasks`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },                body: JSON.stringify(payload),
            });

            const json = await res.json();
            console.log('[CreateTask] Response:', json);

            if (res.ok && (json.success || json.data)) {
                Alert.alert('Task Created', 'Task has been created successfully!', [
                    {
                        text: 'OK',
                        onPress: () => {
                            navigation.navigate('MyTasks', { createdTaskTower: selectedTower });
                        },
                    },
                ]);
            } else {
                Alert.alert('Creation Failed', json?.message || 'Failed to create task.');
            }
        } catch (err) {
            console.warn('[CreateTask] Submit error:', err);
            Alert.alert('Error', err.message || 'Network error occurred.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
            {/* Translucent so the navy safe area paints behind the status bar
                and the inset above isn't counted twice. */}
            <StatusBar
                barStyle="light-content"
                backgroundColor="transparent"
                translucent={Platform.OS === 'android'}
            />

            {/* Header */}
            <View style={styles.header}>
                <Pressable
                    hitSlop={12}
                    onPress={() => navigation?.goBack?.()}
                    style={styles.backButton}
                >
                    <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
                </Pressable>
                <Text style={styles.headerTitle}>Create Task</Text>
                <View style={styles.backButton} />
            </View>

            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
            >
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    {/* Tower Selection */}
                    <View style={styles.card}>
                        <SelectField
                            label="Tower / Building"
                            required
                            leadingIcon="office-building-outline"
                            value={selectedTower?.name}
                            placeholder={
                                loadingTowers
                                    ? 'Loading towers...'
                                    : towers.length === 0
                                        ? 'No towers'
                                        : 'Select a tower'
                            }
                            onPress={
                                !loadingTowers && towers.length === 0
                                    ? undefined
                                    : () => setShowTowerModal(true)
                            }
                            style={styles.lastInCard}
                        />
                    </View>

                    {/* Task Title & Description */}
                    <View style={styles.card}>
                        <View style={styles.fieldBlock}>
                            <Label required>Task Title</Label>
                            <TextInput
                                style={[styles.control, styles.input]}
                                value={title}
                                onChangeText={setTitle}
                                placeholder="Name the task in a few words"
                                placeholderTextColor={theme.inkFaint}
                            />
                        </View>

                        <View style={[styles.fieldBlock, styles.lastInCard]}>
                            <Label optional>Description / Instructions</Label>
                            <View style={[styles.control, styles.textAreaWrap]}>
                                <TextInput
                                    style={styles.textArea}
                                    value={description}
                                    onChangeText={(text) => setDescription(text.slice(0, DESCRIPTION_LIMIT))}
                                    placeholder="Spell out the work, drawings to follow and instructions"
                                    placeholderTextColor={theme.inkFaint}
                                    multiline
                                    textAlignVertical="top"
                                />
                                <Text style={styles.counter}>
                                    {description.length}/{DESCRIPTION_LIMIT}
                                </Text>
                            </View>
                        </View>
                    </View>

                    {/* Priority & Due Date */}
                    <View style={styles.card}>
                        {/* ── Priority inline pill selector ── */}
                        <View style={styles.fieldBlock}>
                            <Label required>Priority</Label>
                            <View style={styles.priorityRow}>
                                {PRIORITIES.map((p) => {
                                    const active = priority.toLowerCase() === p.id;
                                    return (
                                        <TouchableOpacity
                                            key={p.id}
                                            activeOpacity={0.75}
                                            onPress={() => setPriority(p.id)}
                                            style={[
                                                styles.priorityPill,
                                                { borderColor: p.border, backgroundColor: active ? p.color : p.bg },
                                            ]}
                                        >
                                            <View
                                                style={[
                                                    styles.priorityDot,
                                                    { backgroundColor: active ? '#FFFFFF' : p.color },
                                                ]}
                                            />
                                            <Text
                                                style={[
                                                    styles.priorityPillText,
                                                    { color: active ? '#FFFFFF' : p.color },
                                                ]}
                                            >
                                                {p.label}
                                            </Text>
                                            {active && (
                                                <Ionicons name="checkmark" size={13} color="#FFFFFF" style={{ marginLeft: 2 }} />
                                            )}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        <SelectField
                            label="Due Date"
                            required
                            leadingIcon="calendar-blank-outline"
                            value={formatDateDisplay(dueDate)}
                            placeholder="Pick a date"
                            onPress={() => setShowDatePicker(true)}
                            style={styles.lastInCard}
                        />
                    </View>

                    {/* Task Assignment */}
                    <View style={styles.card}>
                        {/* Section Header */}
                        <View style={styles.sectionHeader}>
                            <View style={styles.sectionHeaderLeft}>
                                <View style={styles.sectionIconWrap}>
                                    <MaterialCommunityIcons
                                        name="account-group-outline"
                                        size={18}
                                        color={theme.primary}
                                    />
                                </View>
                                <Text style={styles.sectionTitle}>Task Assignment</Text>
                            </View>
                            <View style={styles.optionalBadge}>
                                <Text style={styles.optionalBadgeText}>Optional</Text>
                            </View>
                        </View>

                        {/* Assigned To Select Field */}
                        <SelectField
                            label="Assigned To"
                            leadingIcon="account-outline"
                            value={selectedAssignee?.name}
                            subtitle={selectedAssignee?.role || (selectedAssignee?.id ? `ID: ${selectedAssignee.id}` : (assignedTo ? `ID: ${assignedTo}` : undefined))}
                            placeholder={loadingAssignees ? "Loading assignees…" : "Select task assignee"}
                            onPress={() => setShowAssigneeModal(true)}
                            onClear={selectedAssignee ? () => { setSelectedAssignee(null); setAssignedTo(''); } : undefined}
                            style={styles.lastInCard}
                        />
                    </View>

                    {/* Info text */}
                    <View style={styles.info}>
                        <Ionicons name="information-circle-outline" size={18} color={theme.primary} />
                        <Text style={styles.infoText}>
                            The task will be created under the selected tower and assigned to the user.
                        </Text>
                    </View>
                </ScrollView>

                {/* Footer actions */}
                <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
                    <Pressable
                        onPress={() => navigation?.goBack?.()}
                        android_ripple={{ color: '#E8EDF7' }}
                        style={({ pressed }) => [styles.secondaryButton, pressed && styles.controlPressed]}
                    >
                        <Text style={styles.secondaryButtonText}>Cancel</Text>
                    </Pressable>

                    <Pressable
                        disabled={!canSubmit || submitting}
                        onPress={handleSubmit}
                        android_ripple={{ color: '#1741A8' }}
                        style={({ pressed }) => [
                            styles.primaryButton,
                            (!canSubmit || submitting) && styles.primaryButtonDisabled,
                            pressed && styles.primaryButtonPressed,
                        ]}
                    >
                        {submitting ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                            <Text style={styles.primaryButtonText}>Create Task</Text>
                        )}
                    </Pressable>
                </View>
            </KeyboardAvoidingView>

            {/* Tower Selection Modal — bottom sheet style */}
            <Modal
                visible={showTowerModal}
                transparent
                animationType="slide"
                onRequestClose={() => { setShowTowerModal(false); setTowerSearch(''); }}
            >
                <Pressable
                    style={styles.sheetOverlay}
                    onPress={() => { setShowTowerModal(false); setTowerSearch(''); }}
                >
                    <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]} onPress={() => { }}>
                        {/* drag handle */}
                        <View style={styles.sheetHandle} />

                        {/* header */}
                        <View style={styles.sheetHeader}>
                            <View>
                                <Text style={styles.sheetTitle}>Select Tower</Text>
                                {towers.length > 0 && (
                                    <Text style={styles.sheetSubtitle}>{towers.length} towers available</Text>
                                )}
                            </View>
                            <TouchableOpacity
                                style={styles.sheetCloseBtn}
                                onPress={() => { setShowTowerModal(false); setTowerSearch(''); }}
                            >
                                <Ionicons name="close" size={18} color={theme.inkMuted} />
                            </TouchableOpacity>
                        </View>

                        {/* search bar */}
                        <View style={styles.sheetSearchBar}>
                            <Ionicons name="search-outline" size={17} color={theme.inkFaint} />
                            <TextInput
                                style={styles.sheetSearchInput}
                                value={towerSearch}
                                onChangeText={setTowerSearch}
                                placeholder="Search towers…"
                                placeholderTextColor={theme.inkFaint}
                                autoCorrect={false}
                            />
                            {towerSearch.length > 0 && (
                                <TouchableOpacity hitSlop={8} onPress={() => setTowerSearch('')}>
                                    <Ionicons name="close-circle" size={16} color={theme.inkFaint} />
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* divider */}
                        <View style={styles.sheetDivider} />

                        {/* list */}
                        {loadingTowers ? (
                            <View style={styles.sheetLoader}>
                                <ActivityIndicator size="large" color={theme.primary} />
                                <Text style={styles.sheetLoaderText}>Loading towers…</Text>
                            </View>
                        ) : (() => {
                            const filtered = towers.filter((t) =>
                                t.name.toLowerCase().includes(towerSearch.toLowerCase())
                            );
                            if (filtered.length === 0) {
                                return (
                                    <View style={styles.sheetEmpty}>
                                        <MaterialCommunityIcons
                                            name="office-building-outline"
                                            size={40}
                                            color={theme.line}
                                        />
                                        <Text style={styles.sheetEmptyTitle}>
                                            {towerSearch ? 'No matches found' : 'No towers available'}
                                        </Text>
                                        <Text style={styles.sheetEmptyHint}>
                                            {towerSearch ? 'Try a different search term' : 'Towers will appear here once loaded'}
                                        </Text>
                                    </View>
                                );
                            }
                            return (
                                <ScrollView
                                    showsVerticalScrollIndicator={false}
                                    style={styles.sheetList}
                                    keyboardShouldPersistTaps="handled"
                                >
                                    {filtered.map((t, idx) => {
                                        const selected = String(t.id) === String(selectedTower?.id);
                                        return (
                                            <TouchableOpacity
                                                key={t.id}
                                                activeOpacity={0.7}
                                                style={[
                                                    styles.towerRow,
                                                    selected && styles.towerRowSelected,
                                                    idx === filtered.length - 1 && styles.towerRowLast,
                                                ]}
                                                onPress={() => {
                                                    setSelectedTower(t);
                                                    setShowTowerModal(false);
                                                    setTowerSearch('');
                                                }}
                                            >
                                                {/* icon bubble */}
                                                <View style={[
                                                    styles.towerIcon,
                                                    selected && styles.towerIconSelected,
                                                ]}>
                                                    <MaterialCommunityIcons
                                                        name="office-building-outline"
                                                        size={20}
                                                        color={selected ? '#FFFFFF' : theme.primary}
                                                    />
                                                </View>

                                                {/* text */}
                                                <View style={styles.towerRowText}>
                                                    <Text
                                                        style={[
                                                            styles.towerName,
                                                            selected && styles.towerNameSelected,
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {t.name}
                                                    </Text>
                                                    {t.meta ? (
                                                        <Text style={styles.towerMeta} numberOfLines={1}>
                                                            {t.meta}
                                                        </Text>
                                                    ) : null}
                                                </View>

                                                {/* checkmark */}
                                                {selected ? (
                                                    <View style={styles.towerCheck}>
                                                        <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                                                    </View>
                                                ) : (
                                                    <Ionicons name="chevron-forward" size={16} color={theme.line} />
                                                )}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            );
                        })()}
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Assignee Picker Sheet Modal */}
            <Modal
                visible={showAssigneeModal}
                transparent
                animationType="slide"
                onRequestClose={() => { setShowAssigneeModal(false); setAssigneeSearch(''); }}
            >
                <Pressable
                    style={styles.sheetOverlay}
                    onPress={() => { setShowAssigneeModal(false); setAssigneeSearch(''); }}
                >
                    <Pressable style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]} onPress={() => { }}>
                        {/* drag handle */}
                        <View style={styles.sheetHandle} />

                        {/* header */}
                        <View style={styles.sheetHeader}>
                            <View>
                                <Text style={styles.sheetTitle}>Select Assignee</Text>
                                {assignees.length > 0 && (
                                    <Text style={styles.sheetSubtitle}>{assignees.length} users available</Text>
                                )}
                            </View>
                            <TouchableOpacity
                                style={styles.sheetCloseBtn}
                                onPress={() => { setShowAssigneeModal(false); setAssigneeSearch(''); }}
                            >
                                <Ionicons name="close" size={18} color={theme.inkMuted} />
                            </TouchableOpacity>
                        </View>

                        {/* search bar */}
                        <View style={styles.sheetSearchBar}>
                            <Ionicons name="search-outline" size={17} color={theme.inkFaint} />
                            <TextInput
                                style={styles.sheetSearchInput}
                                value={assigneeSearch}
                                onChangeText={setAssigneeSearch}
                                placeholder="Search assignees…"
                                placeholderTextColor={theme.inkFaint}
                                autoCorrect={false}
                            />
                            {assigneeSearch.length > 0 && (
                                <TouchableOpacity hitSlop={8} onPress={() => setAssigneeSearch('')}>
                                    <Ionicons name="close-circle" size={16} color={theme.inkFaint} />
                                </TouchableOpacity>
                            )}
                        </View>

                        {/* divider */}
                        <View style={styles.sheetDivider} />

                        {/* list */}
                        {loadingAssignees ? (
                            <View style={styles.sheetLoader}>
                                <ActivityIndicator size="large" color={theme.primary} />
                                <Text style={styles.sheetLoaderText}>Loading assignees…</Text>
                            </View>
                        ) : (() => {
                            const filtered = assignees.filter((u) =>
                                u.name.toLowerCase().includes(assigneeSearch.toLowerCase()) ||
                                (u.role && u.role.toLowerCase().includes(assigneeSearch.toLowerCase()))
                            );
                            if (filtered.length === 0) {
                                return (
                                    <View style={styles.sheetEmpty}>
                                        <MaterialCommunityIcons
                                            name="account-search-outline"
                                            size={40}
                                            color={theme.line}
                                        />
                                        <Text style={styles.sheetEmptyTitle}>
                                            {assigneeSearch ? 'No matches found' : 'No assignees available'}
                                        </Text>
                                        <Text style={styles.sheetEmptyHint}>
                                            {assigneeSearch ? 'Try a different search term' : 'Assignees will appear here once loaded'}
                                        </Text>
                                    </View>
                                );
                            }
                            return (
                                <ScrollView
                                    showsVerticalScrollIndicator={false}
                                    style={styles.sheetList}
                                    keyboardShouldPersistTaps="handled"
                                >
                                    {filtered.map((u, idx) => {
                                        const selected = String(u.id) === String(selectedAssignee?.id);
                                        return (
                                            <TouchableOpacity
                                                key={u.id}
                                                activeOpacity={0.7}
                                                style={[
                                                    styles.towerRow,
                                                    selected && styles.towerRowSelected,
                                                    idx === filtered.length - 1 && styles.towerRowLast,
                                                ]}
                                                onPress={() => {
                                                    setSelectedAssignee(u);
                                                    setAssignedTo(String(u.id));
                                                    setShowAssigneeModal(false);
                                                    setAssigneeSearch('');
                                                }}
                                            >
                                                {/* icon bubble */}
                                                <View style={[
                                                    styles.towerIcon,
                                                    selected && styles.towerIconSelected,
                                                ]}>
                                                    <MaterialCommunityIcons
                                                        name="account-outline"
                                                        size={20}
                                                        color={selected ? '#FFFFFF' : theme.primary}
                                                    />
                                                </View>

                                                {/* text */}
                                                <View style={styles.towerRowText}>
                                                    <Text
                                                        style={[
                                                            styles.towerName,
                                                            selected && styles.towerNameSelected,
                                                        ]}
                                                        numberOfLines={1}
                                                    >
                                                        {u.name}
                                                    </Text>
                                                    {u.role ? (
                                                        <Text style={styles.towerMeta} numberOfLines={1}>
                                                            {u.role}
                                                        </Text>
                                                    ) : null}
                                                </View>

                                                {/* checkmark */}
                                                {selected ? (
                                                    <View style={styles.towerCheck}>
                                                        <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                                                    </View>
                                                ) : (
                                                    <Ionicons name="chevron-forward" size={16} color={theme.line} />
                                                )}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </ScrollView>
                            );
                        })()}
                    </Pressable>
                </Pressable>
            </Modal>

            {/* Date Picker */}
            <CalendarSheet
                visible={showDatePicker}
                value={dueDate}
                onSelect={setDueDate}
                onClose={() => setShowDatePicker(false)}
            />
        </SafeAreaView>
    );
}

/* --------------------------------- styles -------------------------------- */

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.navy },
    flex: { flex: 1, backgroundColor: theme.canvas },

    header: {
        height: 52,
        backgroundColor: theme.navy,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 12,
    },
    backButton: { width: 32, height: 32, alignItems: 'flex-start', justifyContent: 'center' },
    headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700', letterSpacing: 0.2 },

    scrollContent: { padding: 12, paddingBottom: 24 },

    card: {
        backgroundColor: theme.surface,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: theme.lineSoft,
        padding: 12,
        marginBottom: 12,
    },

    fieldBlock: { marginBottom: 12 },
    lastInCard: { marginBottom: 0 },

    row: { flexDirection: 'row', gap: 10, marginBottom: 12 },
    rowItem: { flex: 1, marginBottom: 0 },

    sideRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 0,
    },
    sideRowItem: {
        flex: 1,
        marginBottom: 0,
    },

    /* Assignment section styles */
    sectionHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
        paddingBottom: 8,
        borderBottomWidth: 1,
        borderBottomColor: theme.lineSoft,
    },
    sectionHeaderLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    sectionIconWrap: {
        width: 28,
        height: 28,
        borderRadius: 6,
        backgroundColor: theme.infoBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sectionTitle: {
        fontSize: 13,
        fontWeight: '700',
        color: theme.navy,
        letterSpacing: 0.1,
    },
    optionalBadge: {
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 12,
        backgroundColor: theme.canvas,
        borderWidth: 1,
        borderColor: theme.lineSoft,
    },
    optionalBadgeText: {
        fontSize: 11,
        fontWeight: '500',
        color: theme.inkMuted,
    },
    inputHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginBottom: 6,
    },
    inputHeaderLabel: {
        fontSize: 12,
        fontWeight: '600',
        color: theme.ink,
    },
    subtleBadge: {
        backgroundColor: '#EEF2F8',
        paddingHorizontal: 5,
        paddingVertical: 1,
        borderRadius: 4,
    },
    subtleBadgeText: {
        fontSize: 9,
        fontWeight: '700',
        color: theme.inkMuted,
        letterSpacing: 0.3,
    },
    premiumInputWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 44,
        borderWidth: 1.5,
        borderColor: theme.line,
        borderRadius: 9,
        backgroundColor: theme.surface,
        paddingHorizontal: 10,
    },
    premiumInputWrapFocused: {
        borderColor: theme.primary,
        backgroundColor: '#F8FAFF',
    },
    inputIconPrefix: {
        marginRight: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    premiumInputText: {
        flex: 1,
        fontSize: 14,
        fontWeight: '600',
        color: theme.ink,
        paddingVertical: 0,
    },
    clearBtn: {
        padding: 4,
        marginLeft: 4,
    },
    inputSubHint: {
        fontSize: 11,
        color: theme.inkFaint,
        marginTop: 5,
        fontWeight: '500',
    },

    /* Priority inline pill buttons */
    priorityRow: {
        flexDirection: 'row',
        gap: 8,
    },
    priorityPill: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 22,
        borderWidth: 1.5,
        gap: 6,
        flex: 1,
        justifyContent: 'center',
    },
    priorityDot: {
        width: 7,
        height: 7,
        borderRadius: 4,
    },
    priorityPillText: {
        fontSize: 13,
        fontWeight: '700',
        letterSpacing: 0.1,
    },

    label: { fontSize: 12, fontWeight: '600', color: theme.ink, marginBottom: 6 },
    asterisk: { color: theme.required, fontWeight: '700' },
    optional: { color: theme.inkFaint, fontWeight: '500' },

    control: {
        minHeight: 46,
        borderWidth: 1,
        borderColor: theme.line,
        borderRadius: 8,
        backgroundColor: theme.surface,
        paddingHorizontal: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    controlPressed: { backgroundColor: '#F2F5FB' },
    controlText: { flex: 1 },
    leading: { width: 20, textAlign: 'center' },

    value: { fontSize: 14, color: theme.ink },
    placeholder: { color: theme.inkFaint },
    subtitle: { fontSize: 11, color: theme.inkMuted, marginTop: 2 },

    avatar: { width: 26, height: 26, borderRadius: 13, backgroundColor: theme.lineSoft },

    input: { fontSize: 14, color: theme.ink, paddingVertical: Platform.OS === 'ios' ? 12 : 8 },

    textAreaWrap: { alignItems: 'stretch', flexDirection: 'column', paddingVertical: 10, gap: 0 },
    textArea: {
        minHeight: 78,
        fontSize: 13,
        lineHeight: 19,
        color: theme.ink,
        padding: 0,
    },
    counter: { alignSelf: 'flex-end', fontSize: 10, color: theme.inkFaint, marginTop: 6 },

    attachment: { marginBottom: 10 },

    addMore: {
        height: 42,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.line,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    addMoreText: { fontSize: 13, fontWeight: '600', color: theme.primary },

    /* ── Tower bottom-sheet ─────────────────────────────────── */
    sheetOverlay: {
        flex: 1,
        backgroundColor: 'rgba(10,18,40,0.45)',
        justifyContent: 'flex-end',
    },
    sheet: {
        backgroundColor: theme.surface,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingBottom: Platform.OS === 'ios' ? 34 : 20,
        maxHeight: '80%',
    },
    sheetHandle: {
        width: 36,
        height: 4,
        borderRadius: 2,
        backgroundColor: theme.line,
        alignSelf: 'center',
        marginTop: 10,
        marginBottom: 4,
    },
    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 12,
        paddingBottom: 10,
    },
    sheetTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: theme.ink,
        letterSpacing: 0.1,
    },
    sheetSubtitle: {
        fontSize: 12,
        color: theme.inkMuted,
        marginTop: 2,
    },
    sheetCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: theme.canvas,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sheetSearchBar: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: 14,
        marginBottom: 10,
        paddingHorizontal: 12,
        height: 42,
        borderRadius: 10,
        backgroundColor: theme.canvas,
        borderWidth: 1,
        borderColor: theme.lineSoft,
        gap: 8,
    },
    sheetSearchInput: {
        flex: 1,
        fontSize: 14,
        color: theme.ink,
        paddingVertical: 0,
    },
    sheetDivider: {
        height: 1,
        backgroundColor: theme.lineSoft,
        marginHorizontal: 0,
    },
    sheetLoader: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 48,
        gap: 12,
    },
    sheetLoaderText: {
        fontSize: 13,
        color: theme.inkMuted,
    },
    sheetEmpty: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 48,
        gap: 8,
    },
    sheetEmptyTitle: {
        fontSize: 15,
        fontWeight: '600',
        color: theme.inkMuted,
        marginTop: 4,
    },
    sheetEmptyHint: {
        fontSize: 12,
        color: theme.inkFaint,
    },
    sheetList: {
        paddingTop: 4,
    },

    /* Calendar sheet */
    calSheet: { paddingBottom: 24 },
    calQuickRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 14 },
    calQuickChip: {
        flex: 1,
        height: 38,
        borderRadius: 19,
        borderWidth: 1.5,
        borderColor: theme.infoLine,
        backgroundColor: theme.infoBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    calQuickChipActive: { backgroundColor: theme.primary, borderColor: theme.primary },
    calQuickText: { fontSize: 13, fontWeight: '700', color: theme.primary },
    calQuickTextActive: { color: '#FFFFFF' },
    calMonthBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: theme.navy,
        marginHorizontal: 16,
        borderRadius: 12,
        paddingHorizontal: 6,
        height: 48,
        marginBottom: 10,
    },
    calNavBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    calNavBtnDisabled: { backgroundColor: 'transparent' },
    calMonthTitle: { fontSize: 16, fontWeight: '700', color: '#FFFFFF', letterSpacing: 0.2 },
    calWeekRow: { flexDirection: 'row', paddingHorizontal: 12 },
    calWeekday: {
        flex: 1,
        textAlign: 'center',
        fontSize: 12,
        fontWeight: '700',
        color: theme.inkMuted,
        paddingVertical: 6,
    },
    calWeekend: { color: theme.required },
    calCell: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
    calDay: {
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
    },
    calDayToday: { borderWidth: 1.5, borderColor: theme.primary },
    calDayPressed: { backgroundColor: theme.infoBg },
    calDaySelected: { backgroundColor: theme.primary, borderColor: theme.primary },
    calDayText: { fontSize: 15, fontWeight: '600', color: theme.ink },
    calDayTodayText: { color: theme.primary, fontWeight: '800' },
    calDayPastText: { color: theme.line, fontWeight: '500' },
    calDaySelectedText: { color: '#FFFFFF', fontWeight: '800' },
    towerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: theme.lineSoft,
    },
    towerRowLast: {
        borderBottomWidth: 0,
    },
    towerRowSelected: {
        backgroundColor: '#EEF3FC',
    },
    towerIcon: {
        width: 40,
        height: 40,
        borderRadius: 10,
        backgroundColor: '#EEF3FC',
        alignItems: 'center',
        justifyContent: 'center',
    },
    towerIconSelected: {
        backgroundColor: theme.primary,
    },
    towerRowText: {
        flex: 1,
    },
    towerName: {
        fontSize: 14,
        fontWeight: '600',
        color: theme.ink,
    },
    towerNameSelected: {
        color: theme.primary,
    },
    towerMeta: {
        fontSize: 11,
        color: theme.inkFaint,
        marginTop: 2,
    },
    towerCheck: {
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },

    info: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        backgroundColor: theme.infoBg,
        borderWidth: 1,
        borderColor: theme.infoLine,
        borderRadius: 8,
        padding: 12,
    },
    infoText: { flex: 1, fontSize: 12, lineHeight: 17, color: '#26436F' },

    footer: {
        flexDirection: 'row',
        gap: 10,
        padding: 12,
        backgroundColor: theme.surface,
        borderTopWidth: 1,
        borderTopColor: theme.lineSoft,
    },
    secondaryButton: {
        flex: 1,
        height: 46,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: theme.line,
        alignItems: 'center',
        justifyContent: 'center',
    },
    secondaryButtonText: { fontSize: 14, fontWeight: '600', color: theme.ink },
    primaryButton: {
        flex: 1.35,
        height: 46,
        borderRadius: 8,
        backgroundColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    primaryButtonPressed: { backgroundColor: '#1A45B0' },
    primaryButtonDisabled: { backgroundColor: '#A7BCEA' },
    primaryButtonText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
});