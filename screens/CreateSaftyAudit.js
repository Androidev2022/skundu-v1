import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Modal,
  Pressable,
  StatusBar,
  Alert,
  ActivityIndicator,
  Dimensions,
  TextInput,
  FlatList,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as SecureStore from 'expo-secure-store';

import { colors, shadow } from '../theme';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';
import { getPrimaryRole, ROLES, normalizeRole } from '../auth/roles';

import { BASE_URL } from '../config';
const HEADER_BG = colors.navy ?? '#16296B';
const ACCENT = colors.orange ?? colors.blue;

/** Send FormData via native XMLHttpRequest (required by React Native for multipart file objects) */
const sendFormDataViaXHR = (url, formData, token, tokenType = 'Bearer') => {
  return new Promise((resolve, reject) => {
    console.log('[CreateSafetyAudit] [XHR] Starting upload to:', url);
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
      console.log('[CreateSafetyAudit] [XHR] Response:', xhr.status, JSON.stringify(json, null, 2));
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        data: json,
      });
    };

    xhr.onerror = (err) => {
      console.error('[CreateSafetyAudit] [XHR] Network Error:', err);
      reject(new Error('Network error during XHR upload'));
    };
    xhr.ontimeout = () => {
      console.error('[CreateSafetyAudit] [XHR] Timeout');
      reject(new Error('XHR upload request timed out'));
    };

    xhr.send(formData);
  });
};

/* =====================================================
   MAIN COMPONENT
   ===================================================== */
const { width: SCREEN_WIDTH } = Dimensions.get('window');
const GAP = 10;
const CARD_PADDING = 16;
const TILE = Math.floor((SCREEN_WIDTH - 40 - CARD_PADDING * 2 - GAP * 2) / 3);

const PICKER_OPTIONS = {
  mediaTypes: ['images'],
  quality: 0.7,
};

// =====================================================
// HELPERS
// =====================================================

const getTodayFormatted = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDefaultAuditCycle = () => {
  const d = new Date();
  const year = d.getFullYear();
  const half = d.getMonth() < 6 ? 'H1' : 'H2';
  return `${year}-${half}`;
};

// =====================================================
// STYLES (Declared before components to prevent TDZ)
// =====================================================

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: HEADER_BG,
  },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: HEADER_BG,
  },

  headerTextWrap: {
    flex: 1,
    marginLeft: 14,
  },

  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.white,
  },

  headerSub: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.75)',
    marginTop: 1,
  },

  /* Body */
  scroll: {
    flex: 1,
    backgroundColor: colors.bg,
  },

  scrollContent: {
    padding: 20,
    paddingBottom: 32,
  },

  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: CARD_PADDING,
    marginBottom: 16,
  },

  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },

  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  countText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },

  cardHint: {
    fontSize: 12.5,
    color: colors.textSecondary,
    marginBottom: 10,
  },

  /* Form Fields */
  fieldGroup: {
    marginBottom: 16,
  },

  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 6,
  },

  requiredStar: {
    color: colors.red,
  },

  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },

  inputText: {
    flex: 1,
    fontSize: 14,
    color: colors.textPrimary,
    paddingVertical: 0,
  },

  inputTextDisabled: {
    color: colors.textMuted,
  },

  textArea: {
    height: 80,
    alignItems: 'flex-start',
    paddingTop: 10,
  },

  /* Grid */
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
    marginTop: 10,
  },

  tile: {
    width: TILE,
    height: TILE,
    borderRadius: 12,
  },

  tileImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
    backgroundColor: colors.border,
  },

  docTile: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 6,
  },

  docName: {
    fontSize: 9.5,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 4,
    textAlign: 'center',
  },

  removeBtn: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  addTile: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.blue,
    backgroundColor: colors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  addText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.blue,
    marginTop: 2,
  },

  /* Footer */
  footer: {
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },

  submitBtn: {
    height: 50,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },

  submitBtnDisabled: {
    opacity: 0.45,
  },

  submitText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
  },

  /* Popup / Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },

  modalSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
    paddingHorizontal: 20,
    maxHeight: '75%',
  },

  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    marginBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },

  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },

  optionText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.textPrimary,
  },

  towerOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  towerOptionText: {
    fontSize: 14.5,
    color: colors.textPrimary,
    fontWeight: '600',
  },

  towerOptionTextActive: {
    color: colors.blue,
    fontWeight: '700',
  },

  emptyTowersBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },

  emptyTowersText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
});

// =====================================================
// SCREEN
// =====================================================

export default function CreateSaftyAudit({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const project = route?.params?.project ?? null;

  // Form State
  const [selectedTower, setSelectedTower] = useState(null);
  const [auditCycle, setAuditCycle] = useState(getDefaultAuditCycle());
  const [scheduledDate, setScheduledDate] = useState(getTodayFormatted());
  const [remarks, setRemarks] = useState('');
  const [currentUser, setCurrentUser] = useState(null);

  // Towers & Loading
  const [towers, setTowers] = useState([]);
  const [loadingTowers, setLoadingTowers] = useState(false);
  const [towerModalVisible, setTowerModalVisible] = useState(false);

  // Images State
  const [images, setImages] = useState([]);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // =====================================================
  // FETCH TOWERS & USER
  // =====================================================

  const fetchTowers = useCallback(async () => {
    setLoadingTowers(true);
    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
      const selProj = await getSelectedProject(route?.params);
      const projId = selProj?.id;

      const url = projId ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100` : `${BASE_URL}/api/towers?per_page=100`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
        },
      });

      const json = await res.json();
      const rawTowers = Array.isArray(json?.data?.items)
        ? json.data.items
        : Array.isArray(json?.data?.data)
        ? json.data.data
        : Array.isArray(json?.data)
        ? json.data
        : [];

      const filtered = filterTowersByProject(rawTowers, projId);

      const mapped = filtered.map((t) => ({
        id: t.id,
        name: t.name || t.code || `Tower #${t.id}`,
        code: t.code || '',
      }));

      setTowers(mapped);
      if (mapped.length > 0 && !selectedTower) {
        setSelectedTower(mapped[0]);
      }
    } catch (err) {
      console.warn('[CreateSafetyAudit] Fetch towers error:', err);
    } finally {
      setLoadingTowers(false);
    }
  }, [selectedTower, route?.params]);

  useEffect(() => {
    // Load logged in user & check access
    SecureStore.getItemAsync('auth_user')
      .then((raw) => {
        if (raw) {
          try {
            const user = JSON.parse(raw);
            setCurrentUser(user);
            const role = getPrimaryRole(user) || normalizeRole(user?.roles?.[0]) || normalizeRole(user?.role);
            const rawRole = (user?.roles?.[0] ?? user?.role ?? '').toLowerCase().trim();
            const restricted = ['pmo', 'pmo_head', 'pmo-head', 'pmo head', 'pc', 'project_coordinator', 'project-coordinator', 'project coordinator'];
            if (restricted.includes(rawRole) || role === ROLES.PMO || role === ROLES.PC) {
              Alert.alert('Access Restricted', 'PMO and PC roles cannot create safety audits.');
              navigation.goBack();
              return;
            }
          } catch {}
        }
      })
      .catch(() => {});

    fetchTowers();
  }, [fetchTowers, navigation]);

  // =====================================================
  // IMAGE & DOCUMENT PICKING
  // =====================================================

  const addAsset = (result) => {
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    setImages((prev) => [
      ...prev,
      { id: `${Date.now()}_${Math.random()}`, uri: asset.uri, fileName: asset.fileName, mimeType: asset.mimeType },
    ]);
  };

  const takePhoto = async () => {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert('Camera access needed', 'Allow camera access in Settings to capture photos.');
      return;
    }
    addAsset(await ImagePicker.launchCameraAsync(PICKER_OPTIONS));
  };

  const pickFromGallery = async () => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) {
      Alert.alert('Photo access needed', 'Allow photo access in Settings to choose images.');
      return;
    }
    addAsset(await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['*/*'],
        copyToCacheDirectory: true,
        multiple: true,
      });

      if (result.canceled || !result.assets?.length) return;

      const newFiles = result.assets.map((asset) => {
        const uriStr = asset.uri || '';
        const nameStr = asset.name || asset.fileName || `document_${Date.now()}`;
        const isPdf = uriStr.toLowerCase().endsWith('.pdf') || nameStr.toLowerCase().endsWith('.pdf');
        const mime = asset.mimeType || (isPdf ? 'application/pdf' : 'application/octet-stream');
        return {
          id: `${Date.now()}_${Math.random()}`,
          uri: uriStr,
          fileName: nameStr,
          mimeType: mime,
        };
      });

      setImages((prev) => [...prev, ...newFiles]);
    } catch (err) {
      console.warn('Document pick error:', err);
    }
  };

  const choose = (action) => {
    setPickerVisible(false);
    setTimeout(action, 350);
  };

  const removeImage = (id) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  };

  // =====================================================
  // SUBMIT API: POST /api/safety-audits
  // =====================================================

  const handleSubmit = async () => {
    console.log('====================================');
    console.log('[CreateSafetyAudit] CREATE BUTTON CLICKED');
    console.log('Tower:', selectedTower);
    console.log('Audit Cycle:', auditCycle);
    console.log('Scheduled Date:', scheduledDate);
    console.log('Remarks:', remarks);
    console.log('Files count:', images.length);
    console.log('Submitting state:', submitting);
    console.log('====================================');

    if (submitting) {
      console.log('[CreateSafetyAudit] Already submitting, ignoring duplicate click.');
      return;
    }

    if (!selectedTower) {
      console.warn('[CreateSafetyAudit] Validation failed: No tower selected');
      Alert.alert('Tower Required', 'Please select a tower for the safety audit.');
      return;
    }

    if (!auditCycle.trim()) {
      console.warn('[CreateSafetyAudit] Validation failed: No audit cycle provided');
      Alert.alert('Audit Cycle Required', 'Please provide an audit cycle (e.g. 2026-H1).');
      return;
    }

    if (!scheduledDate.trim()) {
      console.warn('[CreateSafetyAudit] Validation failed: No scheduled date provided');
      Alert.alert('Scheduled Date Required', 'Please enter a scheduled date.');
      return;
    }

    setSubmitting(true);

    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
      const auditorId = currentUser?.id ?? 1;

      console.log('[CreateSafetyAudit] Auth Token present:', !!token, 'Auditor ID:', auditorId);

      let res;

      if (images.length > 0) {
        // Send multipart form-data if images/documents are attached
        const formData = new FormData();
        formData.append('tower_id', String(selectedTower.id));
        if (remarks.trim()) {
          formData.append('remarks', remarks.trim());
        }
        if (auditCycle.trim()) {
          formData.append('audit_cycle', auditCycle.trim());
        }
        if (scheduledDate.trim()) {
          formData.append('scheduled_date', scheduledDate.trim());
        }
        if (auditorId) {
          formData.append('auditor_id', String(auditorId));
        }

        images.forEach((img, i) => {
          if (!img || !img.uri) return;
          const uriStr = String(img.uri);
          const fileNameStr = String(img.fileName || img.name || `audit_${i + 1}.jpg`);
          const fileTypeStr = String(
            img.mimeType ||
            img.type ||
            (uriStr.toLowerCase().endsWith('.pdf') || fileNameStr.toLowerCase().endsWith('.pdf')
              ? 'application/pdf'
              : 'image/jpeg')
          );

          // Use 'files[]' key as specified in the Postman collection
          formData.append('files[]', {
            uri: uriStr,
            name: fileNameStr,
            type: fileTypeStr,
          });
        });

        const xhrRes = await sendFormDataViaXHR(`${BASE_URL}/api/safety-audits`, formData, token, tokenType);
        res = {
          ok: xhrRes.ok,
          status: xhrRes.status,
          json: async () => xhrRes.data,
        };
      } else {
        // Send raw JSON payload matching API spec: { tower_id, audit_cycle, scheduled_date, auditor_id }
        const payload = {
          tower_id: Number(selectedTower.id),
          audit_cycle: auditCycle.trim(),
          scheduled_date: scheduledDate.trim(),
          auditor_id: Number(auditorId),
          ...(remarks.trim() ? { remarks: remarks.trim() } : {}),
        };

        res = await fetch(`${BASE_URL}/api/safety-audits`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
          },
          body: JSON.stringify(payload),
        });
      }

      const json = await res.json();
      console.log('====================================');
      console.log('[CreateSafetyAudit] SAFETY AUDIT CREATED / SUBMITTED:');
      console.log('Status Code:', res.status);
      console.log('Response Payload:', JSON.stringify(json, null, 2));
      console.log('====================================');

      if (!res.ok || json?.success === false) {
        console.warn('[CreateSafetyAudit] Creation error returned by API:', json);
        const errorMsg =
          json?.message ||
          (json?.errors ? Object.values(json.errors).flat().join('\n') : 'Failed to create safety audit.');
        Alert.alert('Creation Failed', errorMsg);
        return;
      }

      console.log('[CreateSafetyAudit] Safety audit created successfully:', json?.data || json);

      Alert.alert('Success', 'Safety audit created successfully.', [
        {
          text: 'OK',
          onPress: () => navigation.goBack(),
        },
      ]);
    } catch (err) {
      console.warn('[CreateSafetyAudit] Submission error:', err);
      Alert.alert('Submission Error', err.message || 'Check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit = !submitting;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={24} color={colors.white} />
        </TouchableOpacity>

        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>Create Safety Audit</Text>
          {!!project?.name && (
            <Text style={styles.headerSub} numberOfLines={1}>
              {project.name}
            </Text>
          )}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Form Details Card */}
        <View style={[styles.card, shadow]}>
          <Text style={[styles.cardTitle, { marginBottom: 14 }]}>Audit Information</Text>

          {/* Tower Selector */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Tower <Text style={styles.requiredStar}>*</Text>
            </Text>
            <TouchableOpacity
              style={styles.inputBox}
              activeOpacity={0.7}
              disabled={!loadingTowers && towers.length === 0}
              onPress={() => setTowerModalVisible(true)}
            >
              <MaterialCommunityIcons name="office-building-outline" size={18} color={colors.blue} style={{ marginRight: 8 }} />
              <Text style={[styles.inputText, !selectedTower && styles.inputTextDisabled]}>
                {selectedTower ? selectedTower.name : loadingTowers ? 'Loading towers...' : towers.length === 0 ? 'No towers' : 'Select Tower'}
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          {/* Audit Cycle Input */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Audit Cycle <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.inputBox}>
              <Ionicons name="repeat-outline" size={18} color={colors.blue} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.inputText}
                placeholder="e.g. 2026-H1, 2026-H2"
                placeholderTextColor={colors.textMuted}
                value={auditCycle}
                onChangeText={setAuditCycle}
                autoCapitalize="characters"
              />
            </View>
          </View>

          {/* Scheduled Date Input */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Scheduled Date (YYYY-MM-DD) <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.inputBox}>
              <Ionicons name="calendar-outline" size={18} color={colors.blue} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.inputText}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                value={scheduledDate}
                onChangeText={setScheduledDate}
                keyboardType="numbers-and-punctuation"
              />
            </View>
          </View>

          {/* Remarks */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Remarks (Optional)</Text>
            <View style={[styles.inputBox, styles.textArea]}>
              <TextInput
                style={[styles.inputText, { textAlignVertical: 'top' }]}
                placeholder="Enter audit notes or remarks..."
                placeholderTextColor={colors.textMuted}
                value={remarks}
                onChangeText={setRemarks}
                multiline
                numberOfLines={3}
              />
            </View>
          </View>
        </View>

        {/* Upload Documents / Photos Card */}
        <View style={[styles.card, shadow]}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Audit Documents & Photos</Text>
            {images.length > 0 && (
              <Text style={styles.countText}>
                {images.length} {images.length === 1 ? 'file' : 'files'}
              </Text>
            )}
          </View>

          <Text style={styles.cardHint}>
            Attach site evidence, photos, or documents for this safety audit.
          </Text>

          <View style={styles.grid}>
            {images.map((img) => {
              const uriStr = String(img.uri || '');
              const nameStr = String(img.fileName || img.name || '');
              const isPdf =
                img.mimeType === 'application/pdf' ||
                uriStr.toLowerCase().endsWith('.pdf') ||
                nameStr.toLowerCase().endsWith('.pdf');
              const isDoc =
                isPdf ||
                img.mimeType?.includes('document') ||
                uriStr.toLowerCase().endsWith('.doc') ||
                uriStr.toLowerCase().endsWith('.docx');

              return (
                <View key={img.id} style={styles.tile}>
                  {isDoc ? (
                    <View style={[styles.tileImage, styles.docTile]}>
                      <MaterialCommunityIcons
                        name={isPdf ? 'file-pdf-box' : 'file-document-outline'}
                        size={30}
                        color={isPdf ? (colors.red ?? '#EF4444') : (colors.blue ?? '#2563EB')}
                      />
                      <Text style={styles.docName} numberOfLines={2}>
                        {nameStr || (isPdf ? 'PDF File' : 'Document')}
                      </Text>
                    </View>
                  ) : (
                    <Image source={{ uri: img.uri }} style={styles.tileImage} />
                  )}

                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => removeImage(img.id)}
                    activeOpacity={0.7}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={14} color={colors.white} />
                  </TouchableOpacity>
                </View>
              );
            })}

            {/* Plus tile */}
            <TouchableOpacity
              style={[styles.tile, styles.addTile]}
              activeOpacity={0.7}
              onPress={() => setPickerVisible(true)}
            >
              <Ionicons name="add" size={30} color={colors.blue} />
              <Text style={styles.addText}>Add file</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      {/* Submit Button */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <TouchableOpacity
          style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
          activeOpacity={0.8}
          onPress={handleSubmit}
          disabled={!canSubmit}
        >
          {submitting ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.submitText}>Create Safety Audit</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Choose image / document popup */}
      <Modal
        visible={pickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerVisible(false)}>
          <Pressable
            style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
            onPress={() => { }}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Attach Document / Photo</Text>
              <TouchableOpacity
                onPress={() => setPickerVisible(false)}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.optionRow}
              activeOpacity={0.7}
              onPress={() => choose(takePhoto)}
            >
              <View style={[styles.optionIcon, { backgroundColor: colors.blueLight }]}>
                <MaterialCommunityIcons name="camera-outline" size={22} color={colors.blue} />
              </View>
              <Text style={styles.optionText}>Capture photo</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionRow}
              activeOpacity={0.7}
              onPress={() => choose(pickFromGallery)}
            >
              <View style={[styles.optionIcon, { backgroundColor: colors.purpleBg }]}>
                <MaterialCommunityIcons name="image-outline" size={22} color={colors.purple} />
              </View>
              <Text style={styles.optionText}>Choose photo from gallery</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.optionRow}
              activeOpacity={0.7}
              onPress={() => choose(pickDocument)}
            >
              <View style={[styles.optionIcon, { backgroundColor: '#FEE2E2' }]}>
                <MaterialCommunityIcons name="file-document-outline" size={22} color={colors.red ?? '#EF4444'} />
              </View>
              <Text style={styles.optionText}>Upload document / PDF</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Select Tower Modal */}
      <Modal
        visible={towerModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTowerModalVisible(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setTowerModalVisible(false)}>
          <Pressable
            style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
            onPress={() => { }}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Tower</Text>
              <TouchableOpacity
                onPress={() => setTowerModalVisible(false)}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <FlatList
              data={towers}
              keyExtractor={(item) => String(item.id)}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const isSelected = selectedTower?.id === item.id;
                return (
                  <TouchableOpacity
                    style={styles.towerOptionItem}
                    activeOpacity={0.7}
                    onPress={() => {
                      setSelectedTower(item);
                      setTowerModalVisible(false);
                    }}
                  >
                    <Text style={[styles.towerOptionText, isSelected && styles.towerOptionTextActive]}>
                      {item.name}
                    </Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={colors.blue} />}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyTowersBox}>
                  <Text style={styles.emptyTowersText}>
                    {loadingTowers ? 'Loading towers...' : 'No towers found.'}
                  </Text>
                </View>
              }
            />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}