import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    TextInput,
    Image,
    Modal,
    Platform,
    StatusBar,
    Alert,
    ActivityIndicator,
    RefreshControl,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';

import { BASE_URL } from '../config';
import { ROLES, normalizeRole } from '../auth/roles';

/** Send FormData via native XMLHttpRequest (required by React Native for multipart file objects) */
const sendFormDataViaXHR = (url, formData, token, tokenType = 'Bearer') => {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        if (token) {
            xhr.setRequestHeader('Authorization', `${tokenType} ${token}`);
        }
        xhr.setRequestHeader('Accept', 'application/json');

        xhr.onload = () => {
            let json = {};
            try {
                json = JSON.parse(xhr.responseText);
            } catch (_) {
                json = { message: xhr.responseText || `Server error (Status ${xhr.status})` };
            }
            resolve({
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                data: json,
            });
        };

        xhr.onerror = () => reject(new Error('Network error during XHR upload'));
        xhr.ontimeout = () => reject(new Error('XHR upload request timed out'));

        xhr.send(formData);
    });
};

// Header bar / status-bar inset colour.
const HEADER_COLOR = '#0F2A5C';

/** Roles that review completed tasks (PC & PMO) */
const REVIEWER_ROLES = ['pmo', 'pmo_head', 'pmo-head', 'pmo head', 'pc', 'project_coordinator', 'project coordinator'];

/** Roles for Site Incharge / Site Engineer (SI) */
const SI_ROLES = [
    'site_incharge',
    'site-incharge',
    'site incharge',
    'siteincharge',
    'site_in_charge',
    'site in-charge', // designation as sent by GET /api/tasks/:task
    'in-charge',
    'incharge',
    'si',
    'site_engineer',
    'site engineer',
];

const isRoleSI = (roleStr) => {
    if (!roleStr) return false;
    const r = String(roleStr).toLowerCase().trim();
    return SI_ROLES.some((siRole) => r === siRole || r.includes(siRole) || siRole.includes(r));
};

/** "Asha Rao (Project Coordinator)" from an API person object; '' when absent */
const personLabel = (p) => {
    if (!p || typeof p !== 'object') return '';
    const name = p.name || p.full_name || p.user_name;
    if (!name) return '';
    return p.designation ? `${name} (${p.designation})` : name;
};

const isRoleReviewer = (roleStr) => {
    const r = String(roleStr || '').toLowerCase().trim();
    if (!r) return false;
    return REVIEWER_ROLES.some((role) => r === role || r.includes(role) || role.includes(r));
};

/** Assignee's user id from an API task; null when absent (assigned_to may also be a name) */
const taskAssigneeId = (task) => {
    const id = task?.assignee?.id ?? task?.assigned_to_id ?? task?.assigned_to?.id ?? task?.assigned_to;
    return /^\d+$/.test(String(id ?? '')) ? String(id) : null;
};

/** Statuses meaning the assignee has already submitted the task → label shown instead of "Submit Task" */
const SUBMITTED_STATUS_LABELS = {
    submitted: 'Submitted',
    under_review: 'Pending for Review',
    pending_review: 'Pending for Review',
    pending_for_review: 'Pending for Review',
    in_review: 'Pending for Review',
    approved: 'Approved',
    completed: 'Completed',
};

const taskData = {
    id: '14',
    title: 'Install hydraulic unit at A-1203',
    dueDate: '12 Aug 2025',
    status: 'in_progress',
};

const MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const formatDate = (date) =>
    `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;

const formatIsoDate = (isoStr) => {
    if (!isoStr) return '—';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

const formatCommentDateTime = (d = new Date()) => {
    const day = d.getDate();
    const month = MONTHS[d.getMonth()];
    const year = d.getFullYear();
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    return `${day} ${month} ${year}, ${hours.toString().padStart(2, '0')}:${minutes} ${ampm}`;
};

/** Seen tracking line for an API task; '' when seen_status is null or missing */
const seenLabel = (task) => {
    if (task?.seen_status === 'not_seen') return 'Not seen';
    if (task?.seen_status !== 'seen') return '';
    // viewer is null if the account was removed, while seen_status stays "seen"
    const who = personLabel(task.viewer);
    const seenAt = task.seen_at ? new Date(task.seen_at) : null;
    const when = seenAt && !isNaN(seenAt.getTime()) ? formatCommentDateTime(seenAt) : '';
    return `Seen${who ? ` by ${who}` : ''}${when ? ` on ${when}` : ''}`;
};

const prettyRole = (roleStr) => {
    if (!roleStr) return '';
    if (/[A-Z]/.test(roleStr) && !roleStr.includes('_')) return roleStr;
    return roleStr
        .split('_')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
};

const formatCommentDateTimeFull = (dateStr, timeStr, isoStr) => {
    if (isoStr) {
        const d = new Date(isoStr);
        if (!isNaN(d.getTime())) {
            const day = String(d.getDate()).padStart(2, '0');
            const month = MONTHS[d.getMonth()];
            const year = d.getFullYear();
            let hours = d.getHours();
            const minutes = String(d.getMinutes()).padStart(2, '0');
            const ampm = hours >= 12 ? 'PM' : 'AM';
            hours = hours % 12 || 12;
            return `${day} ${month} ${year}, ${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
        }
    }
    if (dateStr) {
        const formattedDate = formatIsoDate(dateStr);
        if (timeStr) {
            const [hStr, mStr] = timeStr.split(':');
            let h = parseInt(hStr, 10);
            const m = mStr || '00';
            if (!isNaN(h)) {
                const ampm = h >= 12 ? 'PM' : 'AM';
                h = h % 12 || 12;
                return `${formattedDate}, ${String(h).padStart(2, '0')}:${m} ${ampm}`;
            }
        }
        return formattedDate;
    }
    return formatCommentDateTime(new Date());
};

/** Normalised key for a raw API status, e.g. "In Progress" -> "in_progress" */
const statusKeyOf = (rawStatus) =>
    String(rawStatus || '').trim().toLowerCase().replace(/[\s-]+/g, '_');

/** Display label for a raw API status, e.g. "under_review" -> "Under Review" */
const formatStatus = (rawStatus) => {
    if (!rawStatus) return '—';
    const s = String(rawStatus).trim();
    if (s.includes('_') || s === s.toLowerCase()) {
        return s
            .split(/[_\s]+/)
            .filter(Boolean)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
            .join(' ');
    }
    return s;
};

export default function TaskDetailsScreen({ navigation, route }) {
    const initialTask = route?.params?.task || {};
    const rawId = initialTask.rawId || initialTask.id || route?.params?.id || '';
    const cleanId = String(rawId).replace('#', '').trim();

    const [currentUser, setCurrentUser] = useState(route?.params?.user || null);
    const [taskDetail, setTaskDetail] = useState(initialTask);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState(null);

    // Status comes straight from the API (read-only on this screen)
    const [rawStatus, setRawStatus] = useState(initialTask.rawStatus ?? initialTask.status ?? '');
    const status = formatStatus(rawStatus);
    const statusKey = statusKeyOf(rawStatus);
    const isCompletedStatus = statusKey === 'completed';

    const [updateDate, setUpdateDate] = useState(new Date());
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [tempDate, setTempDate] = useState(new Date());

    const [remarks, setRemarks] = useState(
        initialTask.description || ''
    );
    const [newComment, setNewComment] = useState('');
    const [commentsList, setCommentsList] = useState([]);

    // Photos / Evidence: always start empty (no pre-selected photos)
    const [photos, setPhotos] = useState([]);

    // Clear selected photos every time this screen comes into focus
    useFocusEffect(
        useCallback(() => {
            setPhotos([]);
        }, [])
    );

    const [authToken, setAuthToken] = useState('');
    const [tokenType, setTokenType] = useState('Bearer');

    const [isReviewer, setIsReviewer] = useState(false);
    const [isPmo, setIsPmo] = useState(false);
    // Hide action buttons until the role is known, so PC/PMO never see "Submit Task" flash
    const [roleChecked, setRoleChecked] = useState(false);
    const [showReviewModal, setShowReviewModal] = useState(false);
    const [reviewDecision, setReviewDecision] = useState('approved');
    const [reviewComment, setReviewComment] = useState('');
    const [reviewSubmitting, setReviewSubmitting] = useState(false);

    // Load logged-in user details & token
    useEffect(() => {
        (async () => {
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tt = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
                if (token) {
                    setAuthToken(token);
                    setTokenType(tt);
                }
                const raw = await SecureStore.getItemAsync('auth_user');
                if (raw) {
                    const u = JSON.parse(raw);
                    if (u?.name || u?.full_name) setCurrentUser(u);
                    const roleCandidates = [
                        u?.role,
                        u?.designation,
                        ...(Array.isArray(u?.roles) ? u.roles.map((x) => x?.name ?? x) : []),
                    ];
                    if (roleCandidates.some(isRoleReviewer)) {
                        setIsReviewer(true);
                    }
                    if (roleCandidates.some((r) => normalizeRole(r) === ROLES.PMO)) {
                        setIsPmo(true);
                    }
                }
            } catch (_) { }
            setRoleChecked(true);
        })();
    }, []);

    // ----------------------------------------------
    // FETCH SHOW TASK API (GET /api/tasks/:task)
    // ----------------------------------------------
    const fetchTaskDetails = useCallback(async (isRefresh = false) => {
        if (!cleanId) {
            setLoading(false);
            setError('Task not found.');
            return;
        }
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const res = await fetch(`${BASE_URL}/api/tasks/${cleanId}`, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
            });
            const json = await res.json();

            if (!res.ok || json?.success === false) {
                setError(json?.message ?? 'Failed to load task details.');
                return;
            }

            const data = json.data;
            if (data) {
                setTaskDetail(data);
                setRawStatus(data.status ?? '');
                setRemarks(data.description || 'No remarks provided.');
                if (data.due_date) {
                    const parsedDueDate = new Date(data.due_date);
                    if (!isNaN(parsedDueDate.getTime())) {
                        setUpdateDate(parsedDueDate);
                    }
                }

                if (Array.isArray(data.comments) && data.comments.length > 0) {
                    // Sort chronologically ascending (oldest at top, newest below)
                    const sortedRaw = [...data.comments].sort((a, b) => {
                        const tA = new Date(a.created_at || (a.date ? `${a.date}T${a.time || '00:00:00'}` : 0)).getTime();
                        const tB = new Date(b.created_at || (b.date ? `${b.date}T${b.time || '00:00:00'}` : 0)).getTime();
                        return tA - tB;
                    });

                    setCommentsList(sortedRaw.map((c, idx) => {
                        const authorObj = c.author || c.user || {};
                        const authorName = authorObj.name || c.author_name || c.user_name || 'User';
                        const role = authorObj.designation || prettyRole(authorObj.role) || '';
                        const dateTimeFormatted = formatCommentDateTimeFull(c.date, c.time, c.created_at);

                        return {
                            id: String(c.id || `c-${idx}`),
                            author: authorName,
                            role: role,
                            dateTime: dateTimeFormatted,
                            text: c.body || c.comment || c.text || '',
                            attachments: c.attachments || [],
                        };
                    }));
                }
            }
        } catch (err) {
            console.warn('[TaskDetails] Error fetching details:', err);
            setError(err.message ?? 'Network error.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [cleanId]);

    useEffect(() => {
        fetchTaskDetails();
    }, [fetchTaskDetails]);

    const onRefresh = useCallback(() => {
        fetchTaskDetails(true);
    }, [fetchTaskDetails]);

    /* ----------------------------------------------
       DATE PICKER
    ---------------------------------------------- */
    const openDatePicker = () => {
        setTempDate(updateDate);
        setShowDatePicker(true);
    };

    const onDateChange = (event, selectedDate) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);
            if (event.type === 'set' && selectedDate) {
                setUpdateDate(selectedDate);
            }
            return;
        }
        if (selectedDate) {
            setTempDate(selectedDate);
        }
    };

    const confirmDate = () => {
        setUpdateDate(tempDate);
        setShowDatePicker(false);
    };

    /* ----------------------------------------------
       PHOTOS
    ---------------------------------------------- */
    const MAX_PHOTOS = 5;

    const openCamera = async () => {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
            Alert.alert(
                'Camera Access Needed',
                'Enable camera access in your device settings to attach photos.'
            );
            return;
        }

        const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.6,
            allowsEditing: false,
        });

        if (result.canceled) return;
        const asset = result.assets?.[0];
        if (asset?.uri) {
            setPhotos((current) => [...current, asset.uri].slice(0, MAX_PHOTOS));
        }
    };

    const openGallery = async () => {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
            Alert.alert(
                'Photo Access Needed',
                'Enable photo access in your device settings to attach photos.'
            );
            return;
        }

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.6,
            selectionLimit: MAX_PHOTOS - photos.length,
            allowsMultipleSelection: true,
        });

        if (result.canceled) return;
        const uris = (result.assets ?? []).map((asset) => asset.uri).filter(Boolean);
        if (uris.length > 0) {
            setPhotos((current) => [...current, ...uris].slice(0, MAX_PHOTOS));
        }
    };

    const handleAddPhoto = () => {
        if (photos.length >= MAX_PHOTOS) {
            Alert.alert(
                'Photo Limit',
                `You can add a maximum of ${MAX_PHOTOS} photos.`
            );
            return;
        }

        Alert.alert(
            'Add Photo',
            'Capture a new photo or choose an existing one.',
            [
                { text: 'Take Photo', onPress: openCamera },
                { text: 'Choose from Gallery', onPress: openGallery },
                { text: 'Cancel', style: 'cancel' },
            ]
        );
    };

    const handleRemovePhoto = (index) => {
        setPhotos((current) => current.filter((_, i) => i !== index));
    };

    const [postingComment, setPostingComment] = useState(false);
    const [savingUpdate, setSavingUpdate] = useState(false);

    /* ----------------------------------------------
       COMMENTS (POST /api/tasks/:task/comments)
    ---------------------------------------------- */
    const handleAddComment = async () => {
        if (!newComment.trim() && photos.length === 0) {
            Alert.alert('Required', 'Please enter a comment or attach a photo before adding.');
            return;
        }

        setPostingComment(true);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const formData = new FormData();
            formData.append('body', newComment.trim() || 'Photo comment');

            // Attach photo evidence if local image files selected
            photos.forEach((photoUri, index) => {
                const uri = Platform.OS === 'android' ? photoUri : photoUri.replace('file://', '');
                const filename = photoUri.split('/').pop() || `comment_photo_${index + 1}.jpg`;
                const ext = filename.split('.').pop().toLowerCase();
                const mimeType = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');

                formData.append('files[]', {
                    uri: uri,
                    name: filename,
                    type: mimeType,
                });
            });

            const xhrRes = await sendFormDataViaXHR(`${BASE_URL}/api/tasks/${cleanId}/comments`, formData, token, tokenType);
            const res = {
                ok: xhrRes.ok,
                status: xhrRes.status,
            };
            const json = xhrRes.data;

            if (!res.ok || json?.success === false) {
                Alert.alert('Error', json?.message ?? 'Failed to post comment.');
                return;
            }

            const created = json?.data;
            const authorObj = created?.author || currentUser || {};
            const authorName = authorObj.name || currentUser?.name || currentUser?.full_name || 'User';
            const role = authorObj.designation || prettyRole(authorObj.role || currentUser?.role) || '';
            const dateTimeFormatted = formatCommentDateTimeFull(created?.date, created?.time, created?.created_at);

            const responseAttachments = (Array.isArray(created?.attachments) && created.attachments.length > 0)
                ? created.attachments
                : (Array.isArray(created?.files) && created.files.length > 0)
                    ? created.files
                    : (photos.length > 0 ? photos.map((p) => ({ url: p })) : []);

            const newCommentItem = {
                id: String(created?.id || Date.now()),
                author: authorName,
                role: role,
                dateTime: dateTimeFormatted,
                text: created?.body || created?.comment || newComment.trim(),
                attachments: responseAttachments,
            };

            // Append at the bottom below previous comments
            setCommentsList((prev) => [...prev, newCommentItem]);
            setNewComment('');
            setPhotos([]); // Clear Photos after successful post
            Alert.alert('Success', 'Comment posted successfully.');
        } catch (err) {
            console.error('[handleAddComment] Error:', err);
            Alert.alert('Error', err?.message ?? 'Failed to post comment.');
        } finally {
            setPostingComment(false);
        }
    };

    /* ----------------------------------------------
       SUBMIT TASK (POST /api/tasks/:task/submit)
    ---------------------------------------------- */
    const handleSubmitTask = async () => {
        if (newComment.trim()) {
            await handleAddComment();
        }

        setSavingUpdate(true);

        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const submitComment = newComment.trim() || (remarks && remarks !== 'No remarks provided.' ? remarks : 'Task submitted');

            const res = await fetch(`${BASE_URL}/api/tasks/${cleanId}/submit`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
                body: JSON.stringify({ comment: submitComment }),
            });

            const json = await res.json();

            if (!res.ok || json?.success === false) {
                Alert.alert('Submit Failed', json?.message ?? 'Failed to submit task.');
                return;
            }

            Alert.alert(
                'Success',
                json?.message ?? 'Task submitted successfully.',
                [
                    {
                        text: 'OK',
                        onPress: () => {
                            if (navigation?.canGoBack?.()) {
                                navigation.goBack();
                            } else {
                                navigation?.navigate?.('MyTasks');
                            }
                        },
                    },
                ]
            );
        } catch (err) {
            console.error('[handleSubmitTask] Error:', err);
            Alert.alert('Error', err?.message ?? 'Failed to submit task.');
        } finally {
            setSavingUpdate(false);
        }
    };

    /* ----------------------------------------------
       REVIEW TASK API (POST /api/tasks/:task/review)
       - Used by PC & PMO to approve / reject completed tasks
    ---------------------------------------------- */
    const handleReviewSubmit = async () => {
        setReviewSubmitting(true);
        try {
            const token = await SecureStore.getItemAsync('auth_token');
            const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

            const payload = {
                decision: reviewDecision, // "approved" | "rejected"
                comment: reviewComment.trim() || (reviewDecision === 'approved' ? 'Task approved' : 'Task rejected'),
            };

            const res = await fetch(`${BASE_URL}/api/tasks/${cleanId}/review`, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    Authorization: `${tokenType} ${token}`,
                },
                body: JSON.stringify(payload),
            });

            const json = await res.json();

            if (!res.ok || json?.success === false) {
                Alert.alert('Review Failed', json?.message ?? 'Failed to submit review.');
                return;
            }

            setShowReviewModal(false);
            Alert.alert(
                'Review Submitted',
                json?.message ?? `Task has been ${reviewDecision === 'approved' ? 'approved' : 'rejected'} successfully.`,
                [
                    {
                        text: 'OK',
                        onPress: () => {
                            fetchTaskDetails(true);
                        },
                    },
                ]
            );
        } catch (err) {
            console.error('[handleReviewSubmit] Error:', err);
            Alert.alert('Error', err?.message ?? 'Failed to submit review.');
        } finally {
            setReviewSubmitting(false);
        }
    };

    const isSubmittedOrCompleted =
        statusKey === 'submitted' ||
        statusKey === 'under_review' ||
        statusKey === 'completed' ||
        !!taskDetail?.submitted_at ||
        !!taskDetail?.is_submitted;

    const isSubmittedBySI = useMemo(() => {
        if (!isSubmittedOrCompleted) return false;

        // Check if submitter / assignee / creator role matches SI
        const submitterRole =
            taskDetail?.submitted_by?.role ||
            taskDetail?.submitted_by?.designation ||
            taskDetail?.submitter?.role ||
            taskDetail?.submitter?.designation ||
            taskDetail?.assignee?.role ||
            taskDetail?.assignee?.designation ||
            taskDetail?.creator?.role ||
            taskDetail?.creator?.designation ||
            taskDetail?.user?.role ||
            '';

        if (submitterRole) {
            return isRoleSI(submitterRole);
        }

        // Check comments list if any submission / comment was made by an SI
        if (Array.isArray(commentsList) && commentsList.length > 0) {
            const siComment = commentsList.find((c) => c.role && isRoleSI(c.role));
            if (siComment) return true;
        }

        // Default: If task is in submitted/under_review/completed state and submitter is not a reviewer
        const isReviewerAuthor = REVIEWER_ROLES.some(
            (r) =>
                r === String(taskDetail?.created_by?.role || taskDetail?.author?.role || '').toLowerCase()
        );
        return isSubmittedOrCompleted && !isReviewerAuthor;
    }, [taskDetail, isSubmittedOrCompleted, commentsList]);

    // Only the assignee submits. If the API sends no assignee id, fall back to SI-only.
    const assigneeId = taskAssigneeId(taskDetail);
    const isAssignedToMe = assigneeId && currentUser?.id != null
        ? String(currentUser.id) === assigneeId
        : !isReviewer;

    // SI-submitted tasks go to PC/PMO; anything else (e.g. PC-submitted) goes to PMO.
    const canReview = isSubmittedBySI || (isPmo && isSubmittedOrCompleted);

    // Status shown to the assignee in place of "Submit Task" once the task is submitted
    // (null → not submitted yet, or rejected and needs resubmitting).
    const submittedLabel = useMemo(() => {
        if (SUBMITTED_STATUS_LABELS[statusKey]) return SUBMITTED_STATUS_LABELS[statusKey];
        if (statusKey === 'rejected') return null;
        if (taskDetail?.submitted_at || taskDetail?.is_submitted) return 'Submitted';
        return null;
    }, [statusKey, taskDetail]);

    const displayTitle = taskDetail.title || initialTask.title || 'Task Details';
    const displayId = taskDetail.id ? `#${taskDetail.id}` : (initialTask.id || `#${cleanId}`);
    const displayDueDate = taskDetail.due_date ? formatIsoDate(taskDetail.due_date) : (initialTask.due || initialTask.dueDate || '—');
    const displayTower = taskDetail.tower?.name || taskDetail.tower_name || initialTask.tower || '';
    const displayAssignee = taskDetail.assignee?.name || taskDetail.assigned_to || initialTask.assignee || '';
    // GET /api/tasks/:task → creator / submitter / reviewer: { id, name, designation }
    // (created_by / submitted_by / reviewed_by are now bare ids, so only the objects are read)
    const displayCreator = personLabel(taskDetail.creator);
    const displaySubmitter = personLabel(taskDetail.submitter);
    const displayReviewer = personLabel(taskDetail.reviewer);
    const displaySeen = seenLabel(taskDetail);
    const displayPriority = taskDetail.priority || initialTask.priority || '';

    return (
        <SafeAreaView
            style={styles.safe}
            edges={['top', 'left', 'right']}
        >
            <StatusBar
                barStyle="light-content"
                backgroundColor={HEADER_COLOR}
            />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                    <Ionicons
                        name="chevron-back"
                        size={25}
                        color={colors.white}
                    />
                </TouchableOpacity>

                <Text style={styles.headerTitle}>
                    Task Detail
                </Text>

                <TouchableOpacity
                    style={styles.headerButton}
                    activeOpacity={0.7}
                    onPress={onRefresh}
                >
                    <Ionicons
                        name="refresh"
                        size={20}
                        color={colors.white}
                    />
                </TouchableOpacity>
            </View>

            <View style={styles.body}>
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={onRefresh}
                            colors={[colors.blue]}
                            tintColor={colors.blue}
                        />
                    }
                >
                    {loading && !refreshing && (
                        <View style={styles.loaderWrap}>
                            <ActivityIndicator size="large" color={colors.blue} />
                            <Text style={styles.loaderText}>Loading task details...</Text>
                        </View>
                    )}

                    {error && !loading && (
                        <View style={styles.errorBox}>
                            <Ionicons name="alert-circle-outline" size={24} color={colors.red} />
                            <Text style={styles.errorText}>{error}</Text>
                            <TouchableOpacity style={styles.retryBtn} onPress={() => fetchTaskDetails()}>
                                <Text style={styles.retryBtnText}>Retry</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {!loading && !error && (
                        <>
                            {/* Task Summary */}
                            <Text style={styles.taskTitle}>
                                {displayTitle}
                            </Text>

                            <Text style={styles.taskMeta}>
                                Task ID: {displayId}
                            </Text>

                            <Text style={styles.taskMeta}>
                                Due Date: {displayDueDate}
                            </Text>

                            {!!displayTower && (
                                <Text style={styles.taskMeta}>
                                    Tower: {displayTower}
                                </Text>
                            )}

                            {!!displayAssignee && (
                                <Text style={styles.taskMeta}>
                                    Assigned To: {displayAssignee}
                                </Text>
                            )}

                            {!!displaySeen && (
                                <Text style={styles.taskMeta}>
                                    {displaySeen}
                                </Text>
                            )}

                            {!!displayCreator && (
                                <Text style={styles.taskMeta}>
                                    Created By: {displayCreator}
                                </Text>
                            )}

                            {!!displaySubmitter && (
                                <Text style={styles.taskMeta}>
                                    Submitted By: {displaySubmitter}
                                </Text>
                            )}

                            {!!displayReviewer && (
                                <Text style={styles.taskMeta}>
                                    Reviewed By: {displayReviewer}
                                </Text>
                            )}

                            {!!displayPriority && (
                                <Text style={styles.taskMeta}>
                                    Priority: {String(displayPriority).toUpperCase()}
                                </Text>
                            )}

                            {/* Status (read-only, from API) + Update Date */}
                            <View style={styles.fieldRow}>
                                <View style={styles.fieldHalf}>
                                    <Text style={styles.fieldLabel}>
                                        Status
                                    </Text>

                                    <View style={[styles.fieldBox, styles.readOnlyContainer]}>
                                        <Text
                                            style={styles.fieldValue}
                                            numberOfLines={1}
                                        >
                                            {status}
                                        </Text>
                                    </View>
                                </View>

                                <View style={styles.fieldHalf}>
                                    <Text style={styles.fieldLabel}>
                                        Update Date{' '}
                                        <Text style={styles.required}>*</Text>
                                    </Text>

                                    <TouchableOpacity
                                        style={styles.fieldBox}
                                        activeOpacity={0.7}
                                        onPress={openDatePicker}
                                    >
                                        <Text
                                            style={styles.fieldValue}
                                            numberOfLines={1}
                                        >
                                            {formatDate(updateDate)}
                                        </Text>

                                        <Ionicons
                                            name="calendar-outline"
                                            size={17}
                                            color={colors.blue}
                                        />
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Remarks (Non-editable) */}
                            <Text style={styles.blockLabel}>
                                Remarks
                            </Text>

                            <View style={[styles.remarksContainer, styles.readOnlyContainer]}>
                                <TextInput
                                    value={remarks || 'No remarks provided.'}
                                    editable={false}
                                    multiline
                                    textAlignVertical="top"
                                    style={[styles.remarksInput, styles.readOnlyInput]}
                                />
                            </View>

                            {/* Photos / Evidence */}
                            <Text style={styles.blockLabel}>
                                Photos / Evidence
                            </Text>

                            <View style={styles.photosRow}>
                                {photos.map((photo, index) => (
                                    <View
                                        key={`${photo}-${index}`}
                                        style={styles.photoWrapper}
                                    >
                                        <Image
                                            source={{ uri: photo }}
                                            style={styles.photo}
                                        />

                                        <TouchableOpacity
                                            style={styles.removePhoto}
                                            activeOpacity={0.8}
                                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                                            onPress={() => handleRemovePhoto(index)}
                                        >
                                            <Ionicons
                                                name="close"
                                                size={13}
                                                color={colors.textPrimary}
                                            />
                                        </TouchableOpacity>
                                    </View>
                                ))}

                                <TouchableOpacity
                                    style={styles.addPhotoBox}
                                    activeOpacity={0.7}
                                    onPress={handleAddPhoto}
                                >
                                    <Ionicons
                                        name="add"
                                        size={26}
                                        color={colors.blue}
                                    />

                                    <Text style={styles.addPhotoText}>
                                        Add
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            {/* Comments Section (Bottom) */}
                            <Text style={styles.blockLabel}>
                                Comments {commentsList.length > 0 ? `(${commentsList.length})` : ''}
                            </Text>

                            <View style={styles.commentInputContainer}>
                                <TextInput
                                    value={newComment}
                                    onChangeText={setNewComment}
                                    placeholder="Type a comment or note..."
                                    placeholderTextColor={colors.textMuted}
                                    multiline
                                    maxLength={250}
                                    textAlignVertical="top"
                                    style={styles.commentTextInput}
                                />

                                <View style={styles.commentInputFooter}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                        <TouchableOpacity
                                            style={styles.commentAttachBtn}
                                            activeOpacity={0.7}
                                            onPress={handleAddPhoto}
                                        >
                                            <Ionicons name="camera-outline" size={17} color={colors.blue} />
                                            <Text style={styles.commentAttachBtnText}>Attach Image</Text>
                                        </TouchableOpacity>
                                        <Text style={styles.characterCountInline}>
                                            {newComment.length}/250
                                        </Text>
                                    </View>

                                    <TouchableOpacity
                                        style={[
                                            styles.postCommentBtn,
                                            (!newComment.trim() && photos.length === 0 || postingComment) && styles.postCommentBtnDisabled,
                                        ]}
                                        activeOpacity={0.7}
                                        onPress={handleAddComment}
                                        disabled={(!newComment.trim() && photos.length === 0) || postingComment}
                                    >
                                        {postingComment ? (
                                            <ActivityIndicator size="small" color={colors.white} />
                                        ) : (
                                            <>
                                                <Ionicons name="send" size={13} color={colors.white} style={{ marginRight: 5 }} />
                                                <Text style={styles.postCommentBtnText}>Add Comment</Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            </View>

                            {/* Comments List */}
                            {commentsList.length > 0 && (
                                <View style={styles.commentsListWrapper}>
                                    {commentsList.map((item) => (
                                        <View key={item.id} style={styles.commentCard}>
                                            <View style={styles.commentHeader}>
                                                <View style={styles.commentAuthorRow}>
                                                    <View style={styles.avatarCircle}>
                                                        <Ionicons name="person" size={13} color={colors.blue} />
                                                    </View>
                                                    <View style={{ flex: 1, minWidth: 0 }}>
                                                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                                                            <Text style={styles.commentAuthorName} numberOfLines={1}>{item.author}</Text>
                                                            {!!item.role && (
                                                                <View style={styles.roleBadge}>
                                                                    <Text style={styles.roleBadgeText}>{item.role}</Text>
                                                                </View>
                                                            )}
                                                        </View>
                                                    </View>
                                                </View>
                                                <Text style={styles.commentDateText}>{item.dateTime}</Text>
                                            </View>
                                            <Text style={styles.commentBodyText}>{item.text}</Text>

                                            {/* Attachments if any */}
                                            {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                                                <View style={styles.commentAttachmentsRow}>
                                                    {item.attachments.map((att, attIdx) => {
                                                        const rawPath = typeof att === 'string' ? att : (att.download_url || att.url || att.uri || att.path || att.file_path);
                                                        if (!rawPath) return null;
                                                        const attUrl = rawPath.startsWith('http://') || rawPath.startsWith('https://') || rawPath.startsWith('file://') || rawPath.startsWith('content://')
                                                            ? rawPath
                                                            : (rawPath.startsWith('/') ? `${BASE_URL}${rawPath}` : `${BASE_URL}/${rawPath}`);
                                                        return (
                                                            <Image
                                                                key={`att-${attIdx}`}
                                                                source={{
                                                                    uri: attUrl,
                                                                    headers: (!attUrl.startsWith('file:') && !attUrl.startsWith('content:') && authToken) ? { Authorization: `${tokenType} ${authToken}` } : undefined
                                                                }}
                                                                style={styles.commentAttachmentImage}
                                                            />
                                                        );
                                                    })}
                                                </View>
                                            )}
                                        </View>
                                    ))}
                                </View>
                            )}

                            {/* Action area:
                                  Assignee (SI or PC) → submitted/review status once submitted, otherwise "Submit Task"
                                  Other PC/PMO        → "Review Task" once submitted, never "Submit Task"
                                  Other SI            → submitted/review status only */}
                            {roleChecked && (
                                isReviewer && !isAssignedToMe ? (
                                    !isCompletedStatus && statusKey !== 'approved' && canReview && (
                                    <TouchableOpacity
                                        style={[styles.saveButton, styles.reviewButton]}
                                        activeOpacity={0.85}
                                        onPress={() => {
                                            setReviewComment('');
                                            setReviewDecision('approved');
                                            setShowReviewModal(true);
                                        }}
                                    >
                                        <Ionicons
                                            name="shield-checkmark"
                                            size={18}
                                            color={colors.white}
                                            style={{ marginRight: 8 }}
                                        />
                                        <Text style={styles.saveButtonText}>Review Task</Text>
                                    </TouchableOpacity>
                                    )
                                ) : submittedLabel ? (
                                    <View style={styles.submittedStatus}>
                                        <Ionicons
                                            name={submittedLabel === 'Pending for Review' ? 'time-outline' : 'checkmark-circle'}
                                            size={18}
                                            color={submittedLabel === 'Pending for Review' ? '#B45309' : '#16A34A'}
                                            style={{ marginRight: 8 }}
                                        />
                                        <Text
                                            style={[
                                                styles.submittedStatusText,
                                                submittedLabel === 'Pending for Review' && { color: '#B45309' },
                                            ]}
                                        >
                                            {submittedLabel}
                                        </Text>
                                    </View>
                                ) : isAssignedToMe && (
                                    <TouchableOpacity
                                        style={[
                                            styles.saveButton,
                                            savingUpdate && { opacity: 0.7 }
                                        ]}
                                        activeOpacity={0.85}
                                        onPress={handleSubmitTask}
                                        disabled={savingUpdate}
                                    >
                                        {savingUpdate ? (
                                            <ActivityIndicator size="small" color={colors.white} />
                                        ) : (
                                            <Text style={styles.saveButtonText}>Submit Task</Text>
                                        )}
                                    </TouchableOpacity>
                                )
                            )}

                        </>
                    )}
                </ScrollView>
            </View>

            {/* Bottom Navigation */}
            <BottomTabBar
                active="Home"
                onNavigate={(route) => navigation?.navigate?.(route)}
            />

            {/* Review Task Modal (PC & PMO) */}
            <Modal
                visible={showReviewModal}
                transparent={true}
                animationType="fade"
                statusBarTranslucent={true}
                onRequestClose={() => {
                    if (!reviewSubmitting) setShowReviewModal(false);
                }}
            >
                <TouchableOpacity
                    style={styles.reviewModalOverlay}
                    activeOpacity={1}
                    onPress={() => {
                        if (!reviewSubmitting) setShowReviewModal(false);
                    }}
                >
                    <TouchableOpacity
                        style={styles.reviewModalCard}
                        activeOpacity={1}
                    >
                        <View style={styles.reviewModalHeader}>
                            <View style={{ flex: 1 }}>
                                <Text style={styles.reviewModalTitle}>Review Task</Text>
                                <Text style={styles.reviewModalSubtitle} numberOfLines={1}>
                                    {displayTitle} {displayId ? `(${displayId})` : ''}
                                </Text>
                            </View>

                            <TouchableOpacity
                                onPress={() => {
                                    if (!reviewSubmitting) setShowReviewModal(false);
                                }}
                                activeOpacity={0.7}
                                disabled={reviewSubmitting}
                            >
                                <Ionicons
                                    name="close-circle"
                                    size={24}
                                    color={colors.textSecondary ?? '#64748B'}
                                />
                            </TouchableOpacity>
                        </View>

                        {/* Decision selector (Approved vs Rejected) */}
                        <Text style={styles.reviewFieldLabel}>Review Decision</Text>
                        <View style={styles.decisionRow}>
                            <TouchableOpacity
                                style={[
                                    styles.decisionOption,
                                    reviewDecision === 'approved' && styles.decisionOptionApprovedSelected,
                                ]}
                                activeOpacity={0.8}
                                onPress={() => setReviewDecision('approved')}
                            >
                                <Ionicons
                                    name={reviewDecision === 'approved' ? 'checkmark-circle' : 'checkmark-circle-outline'}
                                    size={18}
                                    color={reviewDecision === 'approved' ? '#16A34A' : '#64748B'}
                                    style={{ marginRight: 6 }}
                                />
                                <Text
                                    style={[
                                        styles.decisionOptionText,
                                        reviewDecision === 'approved' && styles.decisionOptionTextApproved,
                                    ]}
                                >
                                    Approve
                                </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[
                                    styles.decisionOption,
                                    reviewDecision === 'rejected' && styles.decisionOptionRejectedSelected,
                                ]}
                                activeOpacity={0.8}
                                onPress={() => setReviewDecision('rejected')}
                            >
                                <Ionicons
                                    name={reviewDecision === 'rejected' ? 'close-circle' : 'close-circle-outline'}
                                    size={18}
                                    color={reviewDecision === 'rejected' ? '#DC2626' : '#64748B'}
                                    style={{ marginRight: 6 }}
                                />
                                <Text
                                    style={[
                                        styles.decisionOptionText,
                                        reviewDecision === 'rejected' && styles.decisionOptionTextRejected,
                                    ]}
                                >
                                    Reject
                                </Text>
                            </TouchableOpacity>
                        </View>

                        {/* Comment Input */}
                        <Text style={styles.reviewFieldLabel}>Review Comment / Remarks</Text>
                        <TextInput
                            style={styles.reviewTextInput}
                            placeholder={
                                reviewDecision === 'approved'
                                    ? 'Add approval remarks (optional, e.g. Work quality verified)'
                                    : 'Add reason for rejection (required feedback)...'
                            }
                            placeholderTextColor={colors.textSecondary ?? '#94A3B8'}
                            value={reviewComment}
                            onChangeText={setReviewComment}
                            multiline
                            numberOfLines={4}
                            textAlignVertical="top"
                            editable={!reviewSubmitting}
                        />

                        {/* Modal Action Buttons */}
                        <View style={styles.reviewModalActions}>
                            <TouchableOpacity
                                style={styles.reviewCancelBtn}
                                activeOpacity={0.7}
                                onPress={() => setShowReviewModal(false)}
                                disabled={reviewSubmitting}
                            >
                                <Text style={styles.reviewCancelBtnText}>Cancel</Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                                style={[
                                    styles.reviewSubmitBtn,
                                    reviewDecision === 'rejected' && { backgroundColor: '#DC2626' },
                                    reviewSubmitting && { opacity: 0.7 },
                                ]}
                                activeOpacity={0.85}
                                onPress={handleReviewSubmit}
                                disabled={reviewSubmitting}
                            >
                                {reviewSubmitting ? (
                                    <ActivityIndicator size="small" color={colors.white} />
                                ) : (
                                    <Text style={styles.reviewSubmitBtnText}>
                                        {reviewDecision === 'approved' ? 'Submit Approval' : 'Submit Rejection'}
                                    </Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    </TouchableOpacity>
                </TouchableOpacity>
            </Modal>

            {/* Date Picker Modal */}
            {showDatePicker && Platform.OS === 'android' && (
                <DateTimePicker
                    value={updateDate}
                    mode="date"
                    display="calendar"
                    onChange={onDateChange}
                />
            )}

            {Platform.OS === 'ios' && (
                <Modal
                    visible={showDatePicker}
                    transparent={true}
                    animationType="slide"
                    onRequestClose={() => setShowDatePicker(false)}
                >
                    <View style={styles.sheetOverlay}>
                        <View style={styles.sheet}>
                            <View style={styles.sheetHeader}>
                                <TouchableOpacity
                                    onPress={() => setShowDatePicker(false)}
                                    activeOpacity={0.7}
                                >
                                    <Text style={styles.sheetCancel}>
                                        Cancel
                                    </Text>
                                </TouchableOpacity>

                                <Text style={styles.sheetTitle}>
                                    Update Date
                                </Text>

                                <TouchableOpacity
                                    onPress={confirmDate}
                                    activeOpacity={0.7}
                                >
                                    <Text style={styles.sheetDone}>
                                        Done
                                    </Text>
                                </TouchableOpacity>
                            </View>

                            <DateTimePicker
                                value={tempDate}
                                mode="date"
                                display="inline"
                                onChange={onDateChange}
                                style={styles.iosPicker}
                            />
                        </View>
                    </View>
                </Modal>
            )}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1,
        backgroundColor: HEADER_COLOR,
    },

    body: {
        flex: 1,
        backgroundColor: colors.white,
    },

    scrollContent: {
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 40,
    },

    /* Header */
    header: {
        height: 56,
        backgroundColor: HEADER_COLOR,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
    },

    headerButton: {
        width: 34,
        height: 34,
        alignItems: 'center',
        justifyContent: 'center',
    },

    headerTitle: {
        fontSize: 17,
        fontWeight: '800',
        color: colors.white,
    },

    /* Task Summary */
    taskTitle: {
        fontSize: 19,
        lineHeight: 26,
        fontWeight: '800',
        color: colors.textPrimary,
        marginBottom: 10,
    },

    taskMeta: {
        fontSize: 13.5,
        color: colors.textSecondary,
        marginBottom: 4,
    },

    /* Loader & Error styles */
    loaderWrap: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 40,
    },
    loaderText: {
        fontSize: 13.5,
        color: colors.textSecondary,
        marginTop: 10,
        fontWeight: '500',
    },
    errorBox: {
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FDECEC',
        marginHorizontal: 4,
        marginTop: 16,
        borderRadius: 12,
        padding: 20,
    },
    errorText: {
        fontSize: 13.5,
        color: colors.red,
        textAlign: 'center',
        marginTop: 8,
        fontWeight: '600',
    },
    retryBtn: {
        marginTop: 12,
        paddingVertical: 8,
        paddingHorizontal: 16,
        backgroundColor: colors.red,
        borderRadius: 8,
    },
    retryBtnText: {
        color: '#FFF',
        fontSize: 12.5,
        fontWeight: '700',
    },

    /* Status + Date row */
    fieldRow: {
        flexDirection: 'row',
        marginTop: 20,
        gap: 12,
    },

    fieldHalf: {
        flex: 1,
    },

    fieldLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        marginBottom: 8,
    },

    required: {
        color: colors.red,
        fontWeight: '700',
    },

    fieldBox: {
        height: 46,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 11,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },

    fieldValue: {
        flex: 1,
        fontSize: 13.5,
        fontWeight: '600',
        color: colors.textPrimary,
        paddingRight: 6,
    },

    /* Section labels */
    blockLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
        marginTop: 22,
        marginBottom: 8,
    },

    /* Remarks */
    remarksContainer: {
        height: 96,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        position: 'relative',
    },

    readOnlyContainer: {
        backgroundColor: '#F1F5F9',
        borderColor: '#E2E8F0',
    },

    remarksInput: {
        flex: 1,
        paddingHorizontal: 12,
        paddingTop: 11,
        paddingBottom: 24,
        fontSize: 13.5,
        lineHeight: 19,
        color: colors.textPrimary,
    },

    readOnlyInput: {
        color: colors.textSecondary,
    },

    /* Photos */
    photosRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        columnGap: 14,
        rowGap: 16,
        marginTop: 4,
    },

    photoWrapper: {
        width: 92,
        height: 92,
        borderRadius: 10,
    },

    photo: {
        width: '100%',
        height: '100%',
        borderRadius: 10,
    },

    removePhoto: {
        position: 'absolute',
        top: -6,
        right: -6,
        width: 20,
        height: 20,
        borderRadius: 10,
        backgroundColor: colors.white,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10,
        elevation: 6,
        shadowOpacity: 0.15,
        shadowRadius: 3,
        shadowOffset: {
            width: 0,
            height: 1,
        },
    },

    addPhotoBox: {
        width: 92,
        height: 92,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: colors.blue,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },

    addPhotoText: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.blue,
        marginTop: 2,
    },

    /* Comments Section */
    commentInputContainer: {
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 10,
        backgroundColor: colors.white,
        padding: 12,
    },

    commentTextInput: {
        minHeight: 72,
        fontSize: 13.5,
        lineHeight: 19,
        color: colors.textPrimary,
        textAlignVertical: 'top',
        paddingVertical: 0,
    },

    commentInputFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 8,
        paddingTop: 8,
        borderTopWidth: 1,
        borderTopColor: '#F1F5F9',
    },

    characterCountInline: {
        fontSize: 11,
        color: colors.textMuted,
    },

    commentAttachBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 4,
        paddingHorizontal: 8,
        borderRadius: 6,
        backgroundColor: '#EFF6FF',
    },

    commentAttachBtnText: {
        fontSize: 12,
        fontWeight: '600',
        color: colors.blue,
    },

    postCommentBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.blue,
        paddingHorizontal: 14,
        paddingVertical: 7,
        borderRadius: 6,
    },

    postCommentBtnDisabled: {
        opacity: 0.5,
    },

    postCommentBtnText: {
        color: colors.white,
        fontSize: 12.5,
        fontWeight: '700',
    },

    commentsListWrapper: {
        marginTop: 14,
        gap: 10,
    },

    commentCard: {
        backgroundColor: '#F8FAFC',
        borderWidth: 1,
        borderColor: '#E2E8F0',
        borderRadius: 10,
        padding: 12,
    },

    commentHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },

    commentAuthorRow: {
        flex: 1,
        minWidth: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginRight: 8,
    },

    avatarCircle: {
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: '#E2E8F0',
        alignItems: 'center',
        justifyContent: 'center',
    },

    commentAuthorName: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary,
    },

    roleBadge: {
        backgroundColor: '#E8F0FE',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 4,
    },

    roleBadgeText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: colors.blue,
    },

    commentDateText: {
        flexShrink: 0,
        maxWidth: '45%',
        textAlign: 'right',
        fontSize: 11,
        color: colors.textMuted,
    },

    commentBodyText: {
        fontSize: 13,
        lineHeight: 18,
        color: colors.textSecondary,
    },

    commentAttachmentsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 8,
        marginTop: 8,
    },

    commentAttachmentImage: {
        width: 60,
        height: 60,
        borderRadius: 8,
        backgroundColor: colors.border,
    },

    /* Save */
    saveButton: {
        height: 52,
        borderRadius: 8,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 28,
    },

    saveButtonText: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.white,
    },

    /* iOS date sheet */
    sheetOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        justifyContent: 'flex-end',
    },

    sheet: {
        backgroundColor: colors.white,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        paddingBottom: 24,
    },

    sheetHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
    },

    sheetTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.textPrimary,
    },

    sheetCancel: {
        fontSize: 15,
        fontWeight: '600',
        color: colors.textSecondary,
    },

    sheetDone: {
        fontSize: 15,
        fontWeight: '700',
        color: colors.blue,
    },

    iosPicker: {
        alignSelf: 'center',
    },

    /* Review Task Button & Modal Styles */
    submittedStatus: {
        height: 52,
        borderRadius: 8,
        marginTop: 28,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F1F5F9',
        borderWidth: 1,
        borderColor: '#E2E8F0',
    },

    submittedStatusText: {
        fontSize: 15,
        fontWeight: '800',
        color: '#16A34A',
    },

    reviewButton: {
        backgroundColor: '#0F2A5C',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 4,
        shadowColor: '#0F2A5C',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
    },

    reviewModalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
    },

    reviewModalCard: {
        width: '100%',
        maxWidth: 440,
        backgroundColor: colors.white,
        borderRadius: 20,
        padding: 20,
        elevation: 12,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 24,
    },

    reviewModalHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingBottom: 14,
        borderBottomWidth: 1,
        borderBottomColor: colors.border ?? '#E2E8F0',
        marginBottom: 16,
    },

    reviewModalTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: colors.textPrimary ?? '#1E293B',
    },

    reviewModalSubtitle: {
        fontSize: 13,
        color: colors.textSecondary ?? '#64748B',
        marginTop: 2,
    },

    reviewFieldLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: colors.textPrimary ?? '#334155',
        marginBottom: 8,
    },

    decisionRow: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: 16,
    },

    decisionOption: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 12,
        borderWidth: 1.5,
        borderColor: colors.border ?? '#E2E8F0',
        backgroundColor: colors.background ?? '#F8FAFC',
    },

    decisionOptionApprovedSelected: {
        borderColor: '#16A34A',
        backgroundColor: '#F0FDF4',
    },

    decisionOptionRejectedSelected: {
        borderColor: '#DC2626',
        backgroundColor: '#FEF2F2',
    },

    decisionOptionText: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textSecondary ?? '#64748B',
    },

    decisionOptionTextApproved: {
        color: '#16A34A',
    },

    decisionOptionTextRejected: {
        color: '#DC2626',
    },

    reviewTextInput: {
        backgroundColor: colors.background ?? '#F8FAFC',
        borderWidth: 1,
        borderColor: colors.border ?? '#CBD5E1',
        borderRadius: 12,
        padding: 12,
        fontSize: 14,
        color: colors.textPrimary ?? '#1E293B',
        minHeight: 90,
        marginBottom: 18,
    },

    reviewModalActions: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 10,
    },

    reviewCancelBtn: {
        paddingVertical: 12,
        paddingHorizontal: 16,
        borderRadius: 10,
        backgroundColor: colors.background ?? '#F1F5F9',
    },

    reviewCancelBtnText: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.textSecondary ?? '#64748B',
    },

    reviewSubmitBtn: {
        flex: 1,
        paddingVertical: 12,
        paddingHorizontal: 18,
        borderRadius: 10,
        backgroundColor: '#16A34A',
        alignItems: 'center',
        justifyContent: 'center',
        elevation: 2,
    },

    reviewSubmitBtnText: {
        fontSize: 14,
        fontWeight: '800',
        color: colors.white,
    },
});