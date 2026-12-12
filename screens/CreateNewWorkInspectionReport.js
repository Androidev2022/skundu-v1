import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import BottomTabBar from '../components/BottomTabBar';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { getPrimaryRole, ROLES } from '../auth/roles';

/* -------------------------------------------------------------------------- */
/*  API & Config                                                              */
/* -------------------------------------------------------------------------- */

import { BASE_URL as API_BASE_URL } from '../config';
import { getCurrentUser } from '../utils/currentUser';
const API_URL = `${API_BASE_URL}/api/wirs`;

// Form-data key used for each attached file (optional).
// "report[]" sends them as an array if files are attached.
const FILE_FIELD = 'report[]';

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
  body: '#4B5563',
  muted: '#9CA3AF',
  required: '#DC2626',
  blueTint: '#EEF2FF',
  greenTint: '#ECFDF5',
  green: '#16A34A',
  purpleTint: '#F5F0FF',
  purple: '#8B5CF6',
  redTint: '#FEF2F2',
  red: '#DC2626',
};

/* -------------------------------------------------------------------------- */
/*  Options — replace with your master data                                    */
/* -------------------------------------------------------------------------- */

const SITES = [
  'Greenfield Business Park (ST-012)',
  'Riverside Tech Campus (ST-018)',
  'Northgate Residency (ST-004)',
];

// Default tower list — mirrors WorkInspectionReports.js.
// Route params may pass a richer list from the parent screen.
const DEFAULT_TOWERS = [
  { id: '1',        name: 'Tower 1',            meta: 'Residential – 24 floors' },
  { id: '2',        name: 'Tower 2',            meta: 'Residential – 18 floors' },
  { id: 'TWR-A',    name: 'Tower A',            meta: 'Residential – 24 floors' },
  { id: 'TWR-B',    name: 'Tower B',            meta: 'Residential – 18 floors' },
  { id: 'TWR-C',    name: 'Tower C',            meta: 'Commercial – 12 floors' },
  { id: 'PODIUM',   name: 'Podium Block',       meta: 'Amenities – 3 floors' },
  { id: 'BASEMENT', name: 'Basement & Parking', meta: 'B1 – B3 levels' },
];

// Sent as items[0][description] & inspection_type, which the API requires.
const DEFAULT_INSPECTION_TYPE = 'unit_installation';

const MAX_TITLE = 100;
const MAX_REMARKS = 250;

/* -------------------------------------------------------------------------- */
/*  File helpers                                                               */
/* -------------------------------------------------------------------------- */

const formatSize = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const isPdf = (file) =>
  file?.type === 'application/pdf' || file?.name?.toLowerCase().endsWith('.pdf');

let fileCounter = 0;

/** Normalise a picked asset into the shape this screen keeps. */
const toAttachment = ({ uri, name, size, type }) => {
  fileCounter += 1;
  return {
    id: `${Date.now()}-${fileCounter}`,
    uri,
    name,
    size: formatSize(size),
    type,
  };
};

/* -------------------------------------------------------------------------- */
/*  Icons (pure View based, no extra packages)                                 */
/* -------------------------------------------------------------------------- */

const BackChevron = ({ color = COLORS.title }) => (
  <View style={styles.iconTouch}>
    <View style={[styles.chevronLeft, { borderColor: color }]} />
  </View>
);

const ChevronDown = ({ color = COLORS.body }) => (
  <View style={[styles.chevronDown, { borderColor: color }]} />
);

const CalendarIcon = ({ color = COLORS.primary }) => (
  <View style={styles.calBox}>
    <View style={[styles.calBody, { borderColor: color }]} />
    <View style={[styles.calHeader, { backgroundColor: color }]} />
    <View style={[styles.calPin, { backgroundColor: color, left: 3 }]} />
    <View style={[styles.calPin, { backgroundColor: color, right: 3 }]} />
  </View>
);

const FolderIcon = ({ color = COLORS.primary }) => (
  <View style={styles.tileIconBox}>
    <View style={[styles.folderTab, { backgroundColor: color }]} />
    <View style={[styles.folderBody, { borderColor: color }]} />
  </View>
);

const CameraIcon = ({ color = COLORS.green }) => (
  <View style={styles.tileIconBox}>
    <View style={[styles.cameraBump, { backgroundColor: color }]} />
    <View style={[styles.cameraBody, { borderColor: color }]}>
      <View style={[styles.cameraLens, { borderColor: color }]} />
    </View>
  </View>
);

const GalleryIcon = ({ color = COLORS.purple }) => (
  <View style={styles.tileIconBox}>
    <View style={[styles.galleryFrame, { borderColor: color }]}>
      <View style={[styles.gallerySun, { backgroundColor: color }]} />
      <View style={[styles.galleryHill, { borderBottomColor: color }]} />
    </View>
  </View>
);

/** File badge — red "PDF" for documents, purple "IMG" for images. */
const FileIcon = ({ pdf }) => {
  const color = pdf ? COLORS.red : COLORS.purple;
  const tint = pdf ? COLORS.redTint : COLORS.purpleTint;

  return (
    <View style={[styles.pdfIcon, { borderColor: color, backgroundColor: tint }]}>
      <View style={[styles.pdfFold, { borderTopColor: color }]} />
      <Text style={[styles.pdfLabel, { color }]}>{pdf ? 'PDF' : 'IMG'}</Text>
    </View>
  );
};

const CloseIcon = ({ color = COLORS.title, size = 14, thickness = 1.8 }) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View
      style={{
        position: 'absolute',
        width: size,
        height: thickness,
        backgroundColor: color,
        borderRadius: thickness,
        transform: [{ rotate: '45deg' }],
      }}
    />
    <View
      style={{
        position: 'absolute',
        width: size,
        height: thickness,
        backgroundColor: color,
        borderRadius: thickness,
        transform: [{ rotate: '-45deg' }],
      }}
    />
  </View>
);

/* -------------------------------------------------------------------------- */
/*  Small building blocks                                                      */
/* -------------------------------------------------------------------------- */

const FieldLabel = ({ children, required, optional }) => (
  <Text style={styles.label}>
    {children}
    {required ? <Text style={styles.asterisk}> *</Text> : null}
    {optional ? <Text style={styles.optional}> (Optional)</Text> : null}
  </Text>
);

const SelectField = ({ value, placeholder, onPress, error }) => {
  const displayValue = typeof value === 'object' && value !== null ? value.name : value;
  return (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      style={[styles.field, error && styles.fieldError]}
    >
      <Text style={[styles.fieldText, !displayValue && styles.fieldPlaceholder]} numberOfLines={1}>
        {displayValue || placeholder}
      </Text>
      <ChevronDown />
    </TouchableOpacity>
  );
};

const UploadTile = ({ icon: Icon, tint, color, label, onPress }) => (
  <TouchableOpacity activeOpacity={0.8} style={styles.tile} onPress={onPress}>
    <View style={[styles.tileIcon, { backgroundColor: tint }]}>
      <Icon color={color} />
    </View>
    <Text style={styles.tileLabel}>{label}</Text>
  </TouchableOpacity>
);

const OptionSheet = ({ visible, title, options, selected, onSelect, onClose, loading }) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable style={styles.sheet}>
        <Text style={styles.sheetTitle}>{title}</Text>
        {loading ? (
          <View style={{ paddingVertical: 24, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={COLORS.primary} />
            <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 8 }}>Loading towers...</Text>
          </View>
        ) : (
          <ScrollView bounces={false}>
            {(options || []).map((option) => {
              const isObj = typeof option === 'object' && option !== null;
              const optValue = isObj ? option.name : option;
              const optKey = isObj ? (option.id || option.name) : option;
              const selValue = typeof selected === 'object' && selected !== null ? selected.name : selected;
              const active = optValue === selValue;
              return (
                <TouchableOpacity
                  key={optKey}
                  activeOpacity={0.7}
                  style={styles.sheetRow}
                  onPress={() => {
                    onSelect(option);
                    onClose();
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sheetText, active && styles.sheetTextActive]}>{optValue}</Text>
                    {isObj && option.meta ? (
                      <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 2 }}>{option.meta}</Text>
                    ) : null}
                  </View>
                  {active ? <View style={styles.sheetCheck} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}
      </Pressable>
    </Pressable>
  </Modal>
);

import { getSelectedProject } from '../utils/projectHelper';

/** Fetch towers list from backend API: GET /api/towers */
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
    ? `${API_BASE_URL}/api/towers?project_id=${projectId}&per_page=100`
    : `${API_BASE_URL}/api/towers?per_page=100`;

  const res = await fetch(url, {
    method: 'GET',
    headers,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || `Failed to fetch towers (Status ${res.status})`);
  }

  const rawList = Array.isArray(json?.data?.items)
    ? json.data.items
    : Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.data?.data)
        ? json.data.data
        : Array.isArray(json)
          ? json
          : [];

  let filtered = rawList;
  if (projectId) {
    const pIdStr = String(projectId).trim();
    const matches = rawList.filter((t) => {
      const tProjId = t.project_id ?? t.projectId ?? t.project?.id;
      return tProjId != null ? String(tProjId).trim() === pIdStr : true;
    });
    if (matches.length > 0) {
      filtered = matches;
    }
  }

  return filtered.map((t) => ({
    id: String(t.id),
    name: t.name || t.code || `Tower #${t.id}`,
    meta: t.code ? `Code: ${t.code}` : (t.system_type ? `Type: ${t.system_type}` : ''),
    raw: t,
  }));
};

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

/* -------------------------------------------------------------------------- */
/*  Screen                                                                     */
/* -------------------------------------------------------------------------- */

const CreateNewWorkInspectionReport = ({ navigation, route }) => {
  useEffect(() => {
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync('auth_user');
        if (raw) {
          const user = JSON.parse(raw);
          const role = getPrimaryRole(user);
          if (role === ROLES.PC || role === ROLES.PMO) {
            Alert.alert(
              'Access Restricted',
              'Project Coordinators and PMO members are not authorized to create Work Inspection Reports.',
              [{ text: 'OK', onPress: () => navigation?.goBack?.() }]
            );
          }
        }
      } catch (_) {}
    })();
  }, [navigation]);

  const [apiTowers, setApiTowers] = useState([]);
  const [loadingTowers, setLoadingTowers] = useState(false);

  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        setLoadingTowers(true);
        const selProj = await getSelectedProject(route?.params);
        const list = await fetchTowersApi(selProj?.id);
        if (isMounted && list.length > 0) {
          setApiTowers(list);
        }
      } catch (err) {
        console.warn('Failed to fetch towers from /api/towers:', err);
      } finally {
        if (isMounted) setLoadingTowers(false);
      }
    })();
    return () => {
      isMounted = false;
    };
  }, [route?.params]);

  // Tower list: uses API towers first, then route params towerList, then DEFAULT_TOWERS fallback.
  // Always excludes 'All Towers' (not valid for a single WIR).
  const towerList = useMemo(() => {
    const raw = apiTowers.length > 0
      ? apiTowers
      : (Array.isArray(route?.params?.towerList) && route.params.towerList.length > 0
          ? route.params.towerList
          : DEFAULT_TOWERS);
    return raw.filter((t) => String(t.id) !== 'ALL' && t.name !== 'All Towers');
  }, [apiTowers, route?.params?.towerList]);

  // Pre-select the tower from the WIR list screen, if a specific one was chosen.
  const initialTower = useMemo(() => {
    const passedId   = route?.params?.towerId;
    const passedName = route?.params?.tower;
    if (passedId === 'ALL' || (!passedId && !passedName)) return null; // force manual selection
    return (
      towerList.find((t) => String(t.id) === String(passedId)) ??
      towerList.find((t) => t.name === passedName) ??
      null
    );
  }, [towerList, route?.params?.towerId, route?.params?.tower]);

  const [site, setSite] = useState(route?.params?.site || SITES[0]);
  const [tower, setTower] = useState(initialTower); // object: {id, name, meta}

  // Update tower selection when towerList dynamically loads from API
  useEffect(() => {
    if (!tower) {
      if (initialTower) {
        setTower(initialTower);
      } else {
        const passedId = route?.params?.towerId;
        const passedName = route?.params?.tower;
        if (passedId && passedId !== 'ALL') {
          const found = towerList.find((t) => String(t.id) === String(passedId)) || towerList.find((t) => t.name === passedName);
          if (found) setTower(found);
        } else if (passedName && passedName !== 'All Towers') {
          const found = towerList.find((t) => t.name === passedName);
          if (found) setTower(found);
        }
      }
    }
  }, [towerList, initialTower, route?.params?.towerId, route?.params?.tower]);
  const [title, setTitle] = useState('');
  // Fixed value for the API's required items[0][description] field
  const inspectionType = DEFAULT_INSPECTION_TYPE;
  const [inspectionDate] = useState(
    new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
  );
  const [remarks, setRemarks] = useState('');
  // File attachments are optional. Users can create and submit WIR without files.
  const [attachments, setAttachments] = useState([]);
  const [sheet, setSheet] = useState(null); // 'site' | 'tower'
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Logged-in user (the SI raising this WIR)
  const [currentUser, setCurrentUser] = useState({ id: null, name: null });
  useEffect(() => {
    getCurrentUser().then(setCurrentUser);
  }, []);

  // A specific tower must be selected (id present and not 'ALL') and title entered
  const isValid = !!(tower?.id && title.trim());

  /* ---------------------------- attachments ------------------------------ */

  // Adds files, skipping any already attached (same uri).
  const addAttachments = (files) => {
    setAttachments((current) => {
      const known = new Set(current.map((f) => f.uri));
      const fresh = files.filter((f) => f.uri && !known.has(f.uri));
      return [...current, ...fresh];
    });
  };

  const removeAttachment = (id) => {
    setAttachments((current) => current.filter((f) => f.id !== id));
  };

  const handlePickDocument = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/*'],
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (!res.canceled && res.assets?.length) {
        addAttachments(
          res.assets.map((file, i) =>
            toAttachment({
              uri: file.uri,
              name: file.name || `WIR_Document_${Date.now()}_${i + 1}.pdf`,
              size: file.size,
              type: file.mimeType || (file.uri?.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
            })
          )
        );
      }
    } catch (e) {
      console.warn('Document picker error:', e);
    }
  };

  const handleTakePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return;
      const res = await ImagePicker.launchCameraAsync({
        quality: 0.8,
      });
      if (!res.canceled && res.assets?.length) {
        const img = res.assets[0];
        addAttachments([
          toAttachment({
            uri: img.uri,
            name: img.fileName || `WIR_Photo_${Date.now()}.jpg`,
            size: img.fileSize,
            type: img.mimeType || 'image/jpeg',
          }),
        ]);
      }
    } catch (e) {
      console.warn('Camera error:', e);
    }
  };

  const handleChooseGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const res = await ImagePicker.launchImageLibraryAsync({
        quality: 0.8,
        allowsMultipleSelection: true,
      });
      if (!res.canceled && res.assets?.length) {
        addAttachments(
          res.assets.map((img, i) =>
            toAttachment({
              uri: img.uri,
              name: img.fileName || `WIR_Gallery_${Date.now()}_${i + 1}.jpg`,
              size: img.fileSize,
              type: img.mimeType || 'image/jpeg',
            })
          )
        );
      }
    } catch (e) {
      console.warn('Gallery picker error:', e);
    }
  };

  /**
   * API Submission Handler:
   * POST {{base_url}}/api/wirs (multipart/form-data)
   * Keys:
   * - wir_number
   * - title
   * - tower_id
   * - date
   * - items[0][description]
   * - items[0][result]
   * - status
   * - report[] (one entry per file)
   */
  const submitWirApi = async () => {
    if (!isValid) {
      setShowErrors(true);
      return;
    }

    try {
      setSubmitting(true);
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

      // No inspector_id: the backend records the logged-in user as the inspector.
      // The name is only used for "Raised by" on the success screen.
      const me = await getCurrentUser();

      // ── Resolve tower_id: must be a real tower from GET /api/towers ─────────
      // (never fall back to tower 1 — that would file the WIR on the wrong tower)
      const numericTowerId = Number(tower?.id ?? route?.params?.towerId);
      if (!Number.isInteger(numericTowerId) || numericTowerId <= 0) {
        Alert.alert(
          'Select a tower',
          'Towers could not be loaded from the server. Go back, check your connection and select the tower again.'
        );
        return;
      }
      const towerIdStr = String(numericTowerId);


      // Unique per submit (the last 4 digits of the clock repeat every 10 seconds)
      const generatedWirNo = `WIR-T${towerIdStr}-${Date.now()}`;
      // Local date, not UTC (toISOString gives yesterday before 5:30 AM IST)
      const now = new Date();
      const apiDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

      const formData = new FormData();
      formData.append('wir_number', generatedWirNo);
      formData.append('title', title.trim());
      formData.append('inspection_type', 'unit_installation');
      formData.append('tower_id', towerIdStr);
      formData.append('date', apiDate);
      formData.append('items[0][description]', 'unit_installation');
      formData.append('items[0][result]', 'pass');
      formData.append('status', 'pending');
      if (remarks.trim()) formData.append('remarks', remarks.trim());

      // Files go in 'report[]', one entry per file (React Native FormData file objects)
      attachments.forEach((file, i) => {
        const uriStr = typeof file === 'string' ? file : (file.uri ? String(file.uri) : '');
        if (!uriStr) return;
        const fileNameStr = String(file.name || `WIR_Document_${Date.now()}_${i + 1}.pdf`);
        const fileTypeStr = String(file.type || (uriStr.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'));
        formData.append('report[]', {
          uri: uriStr,
          name: fileNameStr,
          type: fileTypeStr,
        });
      });

      console.log('[WIR-CREATE] Submitting:', {
        url: API_URL,
        title: title.trim(),
        tower_id: towerIdStr,
        wir_number: generatedWirNo,
        date: apiDate,
        'items[0][description]': inspectionType,
        fileCount: attachments.length,
      });

      const response = await sendFormDataViaXHR(API_URL, formData, token, tokenType);
      const responseStatus = response.status;
      const responseData = response.data || {};
      const isSuccess = response.ok;

      console.log('[WIR-CREATE] API response status:', responseStatus);
      console.log('[WIR-CREATE] API response body:', JSON.stringify(responseData));

      if (isSuccess && (responseData?.success || responseData?.data || responseData?.id || responseStatus === 200 || responseStatus === 201)) {
        const submittedOn = new Date().toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        });

        Alert.alert('Success', 'Work Inspection Report submitted successfully!', [
          {
            text: 'OK',
            onPress: () => {
              navigation?.navigate?.('WorkInspectionReportSubmittedSuccessfully', {
                id: responseData?.data?.wir_number || generatedWirNo,
                title: title.trim(),
                site,
                tower,
                inspectionType,
                inspectionDate,
                date: apiDate,
                raisedBy: me.name ?? '—',
                remarks,
                attachments,
                attachment: attachments[0], // kept for screens that expect one file
                submittedOn,
              });
            },
          },
        ]);
      } else {
        // Laravel validation errors come as { message, errors: { field: [msg, ...] } }
        const fieldErrors = responseData?.errors && typeof responseData.errors === 'object'
          ? Object.values(responseData.errors).flat().filter(Boolean)
          : [];
        const detail = fieldErrors.length
          ? fieldErrors.join('\n')
          : responseData?.message || `Server returned status ${responseStatus}.`;
        throw new Error(detail);
      }
    } catch (error) {
      console.warn('[WIR-CREATE] Submission error:', error);
      // The WIR was NOT saved, so don't offer to continue as if it was.
      Alert.alert(
        'Could not submit WIR',
        error.message || 'Network error. Check your connection and try again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Try again', onPress: () => submitWirApi() },
        ]
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    if (!isValid) {
      setShowErrors(true);
      return;
    }
    const now = new Date();
    const apiDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    navigation?.navigate?.('ReviewWorkInspectionReport', {
      title: title.trim(),
      site,
      tower: typeof tower === 'object' && tower !== null ? tower.name : tower,
      towerId: tower?.id ? String(tower.id) : '',
      inspectionType,
      inspectionDate,
      date: apiDate,
      raisedBy: currentUser.name ?? '—',
      remarks,
      attachments,
      attachment: attachments[0], // kept for screens that expect one file
      submitApiUrl: API_URL,
    });
  };

  const goBack = () => navigation?.goBack?.();

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar
        barStyle="dark-content"
        backgroundColor="transparent"
        translucent={Platform.OS === 'android'}
      />

      {/* App bar */}
      <View style={styles.appBar}>
        <TouchableOpacity hitSlop={hit} onPress={goBack}>
          <BackChevron />
        </TouchableOpacity>
        <Text style={styles.appTitle}>Create WIR</Text>
        <TouchableOpacity hitSlop={hit} onPress={submitWirApi} disabled={submitting}>
          {submitting ? (
            <ActivityIndicator size="small" color={COLORS.primary} />
          ) : (
            <Text style={styles.saveDraft}></Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FieldLabel required>Project</FieldLabel>
        <SelectField
          value={site}
          placeholder="Select Site"
          onPress={() => setSheet('site')}
          error={showErrors && !site}
        />

        <FieldLabel required>Tower / Unit</FieldLabel>
        <SelectField
          value={tower}
          placeholder={loadingTowers ? 'Loading towers...' : 'Select Tower / Unit'}
          onPress={() => setSheet('tower')}
          error={showErrors && !tower}
        />

        <FieldLabel required>Title</FieldLabel>
        <TextInput
          style={[styles.field, styles.input, showErrors && !title.trim() && styles.fieldError]}
          placeholder="Enter WIR title"
          placeholderTextColor={COLORS.muted}
          value={title}
          onChangeText={setTitle}
          maxLength={MAX_TITLE}
          returnKeyType="done"
        />
        {showErrors && !title.trim() ? (
          <Text style={styles.errorText}>Enter a title for this WIR.</Text>
        ) : null}

        <FieldLabel required>Inspection Date</FieldLabel>
        <TouchableOpacity activeOpacity={0.75} style={styles.field}>
          <CalendarIcon />
          <Text style={[styles.fieldText, styles.dateText]}>{inspectionDate}</Text>
        </TouchableOpacity>

        <FieldLabel optional>Client Signed WIR Documents</FieldLabel>
        <Text style={styles.helper}>
          Upload client signed-off WIR (PDF / Image). You can attach more than one.
        </Text>

        <View style={styles.tileRow}>
          <UploadTile icon={FolderIcon} tint={COLORS.blueTint} color={COLORS.primary} label={'Upload\nfrom Device'} onPress={handlePickDocument} />
          <UploadTile icon={CameraIcon} tint={COLORS.greenTint} color={COLORS.green} label={'Take\nPhoto'} onPress={handleTakePhoto} />
          {/* <UploadTile icon={GalleryIcon} tint={COLORS.purpleTint} color={COLORS.purple} label={'Choose\nfrom Gallery'} onPress={handleChooseGallery} /> */}
        </View>

        {attachments.length > 0 ? (
          <>
            <Text style={styles.attachCount}>
              {attachments.length} {attachments.length === 1 ? 'file' : 'files'} attached
            </Text>

            {attachments.map((file) => (
              <View key={file.id} style={styles.attachment}>
                <FileIcon pdf={isPdf(file)} />
                <View style={styles.attachmentText}>
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {file.name}
                  </Text>
                  {!!file.size && <Text style={styles.attachmentSize}>{file.size}</Text>}
                </View>
                <TouchableOpacity hitSlop={hit} onPress={() => removeAttachment(file.id)}>
                  <CloseIcon size={16} />
                </TouchableOpacity>
              </View>
            ))}
          </>
        ) : null}

        <FieldLabel optional>Remarks</FieldLabel>
        <View style={styles.textAreaWrap}>
          <TextInput
            style={styles.textArea}
            placeholder="Enter remarks..."
            placeholderTextColor={COLORS.muted}
            value={remarks}
            onChangeText={setRemarks}
            maxLength={MAX_REMARKS}
            multiline
            textAlignVertical="top"
          />
          <Text style={styles.counter}>
            {remarks.length}/{MAX_REMARKS}
          </Text>
        </View>
      </ScrollView>

      {/* Footer actions */}
      <View style={styles.footer}>
        <TouchableOpacity disabled={submitting} activeOpacity={0.85} style={[styles.button, styles.cancelButton]} onPress={goBack}>
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={submitting} activeOpacity={0.9} style={[styles.button, styles.nextButton]} onPress={handleNext}>
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.nextText}>Submit</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Bottom navigation — shared component */}
      <BottomTabBar
        active="Sites"
        onNavigate={(route) => navigation?.navigate?.(route)}
      />

      <OptionSheet
        visible={sheet === 'site'}
        title="Select Site"
        options={SITES}
        selected={site}
        onSelect={setSite}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'tower'}
        title="Select Tower / Unit"
        options={towerList}
        selected={tower}
        onSelect={setTower}
        onClose={() => setSheet(null)}
        loading={loadingTowers}
      />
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
  saveDraft: { fontSize: 14, fontWeight: '600', color: COLORS.primary },

  content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24 },

  /* Fields */
  label: { fontSize: 13, fontWeight: '700', color: COLORS.title, marginTop: 18, marginBottom: 7 },
  asterisk: { color: COLORS.required, fontWeight: '700' },
  optional: { color: COLORS.body, fontWeight: '400' },
  helper: { fontSize: 12.5, color: COLORS.primary, marginTop: -3, marginBottom: 10 },

  field: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    backgroundColor: COLORS.card,
  },
  input: { fontSize: 14, color: COLORS.title, paddingVertical: 0 },
  fieldError: { borderColor: COLORS.required },
  fieldText: { flex: 1, fontSize: 14, color: COLORS.title },
  fieldPlaceholder: { color: COLORS.muted },
  dateText: { marginLeft: 10 },
  errorText: { fontSize: 12, color: COLORS.required, marginTop: 8 },

  /* Upload tiles */
  tileRow: { flexDirection: 'row', justifyContent: 'space-between' },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    marginHorizontal: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.card,
  },
  tileIcon: {
    width: 42,
    height: 42,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    marginTop: 9,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.title,
    textAlign: 'center',
    lineHeight: 16,
  },

  /* Attachments */
  attachCount: { fontSize: 12, fontWeight: '600', color: COLORS.body, marginTop: 14 },
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.card,
  },
  attachmentText: { flex: 1, marginLeft: 12, marginRight: 8 },
  attachmentName: { fontSize: 13.5, fontWeight: '700', color: COLORS.title },
  attachmentSize: { fontSize: 12, color: COLORS.body, marginTop: 3 },

  /* Remarks */
  textAreaWrap: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 12,
    backgroundColor: COLORS.card,
  },
  textArea: { height: 64, fontSize: 14, color: COLORS.title, padding: 0 },
  counter: { alignSelf: 'flex-end', fontSize: 11.5, color: COLORS.muted, marginTop: 6 },

  /* Footer */
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
  },
  button: { flex: 1, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { borderWidth: 1.5, borderColor: COLORS.primary, marginRight: 6 },
  cancelText: { fontSize: 15, fontWeight: '700', color: COLORS.primary },
  nextButton: { backgroundColor: COLORS.primary, marginLeft: 6 },
  nextText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },

  /* Option sheet */
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.45)', justifyContent: 'center', padding: 28 },
  sheet: { backgroundColor: COLORS.card, borderRadius: 14, paddingVertical: 8, maxHeight: '65%' },
  sheetTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.title,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  sheetText: { fontSize: 14, color: COLORS.body, flex: 1 },
  sheetTextActive: { color: COLORS.primary, fontWeight: '700' },
  sheetCheck: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary, marginLeft: 12 },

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
  chevronDown: {
    width: 9,
    height: 9,
    borderRightWidth: 1.8,
    borderBottomWidth: 1.8,
    transform: [{ rotate: '45deg' }],
    marginBottom: 4,
  },

  calBox: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  calBody: { width: 16, height: 15, borderWidth: 1.5, borderRadius: 3, marginTop: 2 },
  calHeader: { position: 'absolute', top: 2, width: 16, height: 3.5, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  calPin: { position: 'absolute', top: 0, width: 2, height: 4, borderRadius: 1 },

  tileIconBox: { width: 22, height: 20, alignItems: 'center', justifyContent: 'center' },
  folderTab: { position: 'absolute', top: 1, left: 2, width: 8, height: 3, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  folderBody: { width: 19, height: 13, borderWidth: 1.6, borderRadius: 3, marginTop: 4 },
  cameraBump: { position: 'absolute', top: 1, width: 7, height: 3, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  cameraBody: {
    width: 19,
    height: 14,
    borderWidth: 1.6,
    borderRadius: 3,
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraLens: { width: 7, height: 7, borderRadius: 4, borderWidth: 1.5 },
  galleryFrame: {
    width: 19,
    height: 16,
    borderWidth: 1.6,
    borderRadius: 3,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  gallerySun: { position: 'absolute', top: 2.5, left: 3, width: 3.5, height: 3.5, borderRadius: 2 },
  galleryHill: {
    width: 0,
    height: 0,
    alignSelf: 'center',
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
  },

  pdfIcon: {
    width: 30,
    height: 34,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfFold: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
  },
  pdfLabel: { fontSize: 8, fontWeight: '800', marginTop: 6 },
});

export default CreateNewWorkInspectionReport;