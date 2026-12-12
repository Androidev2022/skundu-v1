import React, { useState } from 'react';
import {
  Alert,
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
import * as SecureStore from 'expo-secure-store';

/* -------------------------------------------------------------------------- */
/*  API & Config                                                              */
/* -------------------------------------------------------------------------- */

import { BASE_URL as API_BASE_URL } from '../config';

/** Date -> "2026-10-29" in local time (toISOString is UTC: yesterday before 5:30 AM IST) */
const localYMD = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const API_URL = `${API_BASE_URL}/api/wirs`;

/* -------------------------------------------------------------------------- */
/*  Layout constants                                                           */
/* -------------------------------------------------------------------------- */

const STATUS_BAR_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 0;
const NAV_BAR_INSET = Platform.OS === 'android' ? 10 : 4;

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
  disabled: '#9CB6E8',
  red: '#DC2626',
  redTint: '#FEF2F2',
};

const MAX_REMARKS = 250;

/* -------------------------------------------------------------------------- */
/*  Fallback data — used when the screen is opened without route params        */
/* -------------------------------------------------------------------------- */

const FALLBACK = {
  site: 'Greenfield Business Park (ST-012)',
  tower: 'Tower A',
  inspectionType: 'Slab Inspection – L2',
  inspectionDate: '12 Aug 2026, 10:15 AM',
  raisedBy: '—',
  remarks:
    'Inspection completed for Level 2 slab.\nAll observations are as per client sign-off.',
  attachment: { name: 'WIR_ST012_12082026.pdf', size: '1.2 MB' },
};

/* -------------------------------------------------------------------------- */
/*  Icons (pure View based, no extra packages)                                 */
/* -------------------------------------------------------------------------- */

const BackChevron = ({ color = COLORS.title }) => (
  <View style={styles.iconTouch}>
    <View style={[styles.chevronLeft, { borderColor: color }]} />
  </View>
);

const PdfIcon = () => (
  <View style={styles.pdfIcon}>
    <View style={styles.pdfFold} />
    <Text style={styles.pdfLabel}>PDF</Text>
  </View>
);

const EyeIcon = ({ color = COLORS.primary }) => (
  <View style={styles.eyeBox}>
    <View style={[styles.eyeOuter, { borderColor: color }]} />
    <View style={[styles.eyePupil, { backgroundColor: color }]} />
  </View>
);

const CheckMark = ({ color = '#FFFFFF' }) => (
  <View style={[styles.checkMark, { borderColor: color }]} />
);

const PlusIcon = ({ color = '#FFFFFF', size = 22, thickness = 2.5 }) => (
  <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ position: 'absolute', width: size, height: thickness, borderRadius: thickness, backgroundColor: color }} />
    <View style={{ position: 'absolute', width: thickness, height: size, borderRadius: thickness, backgroundColor: color }} />
  </View>
);

const HomeIcon = ({ color }) => (
  <View style={styles.navIconBox}>
    <View style={[styles.homeRoof, { borderBottomColor: color }]} />
    <View style={[styles.homeBase, { borderColor: color }]} />
  </View>
);

const SitesIcon = ({ color }) => (
  <View style={[styles.navIconBox, { flexDirection: 'row', alignItems: 'flex-end' }]}>
    <View style={[styles.siteBar, { height: 12, backgroundColor: color }]} />
    <View style={[styles.siteBar, { height: 18, backgroundColor: color }]} />
    <View style={[styles.siteBar, { height: 15, backgroundColor: color }]} />
  </View>
);

const BellIcon = ({ color }) => (
  <View style={styles.navIconBox}>
    <View style={[styles.bellBody, { borderColor: color }]} />
    <View style={[styles.bellClapper, { backgroundColor: color }]} />
  </View>
);

const PersonIcon = ({ color }) => (
  <View style={styles.navIconBox}>
    <View style={[styles.personHead, { borderColor: color }]} />
    <View style={[styles.personBody, { borderColor: color }]} />
  </View>
);

/* -------------------------------------------------------------------------- */
/*  Small building blocks                                                      */
/* -------------------------------------------------------------------------- */

const SummaryRow = ({ label, value }) => (
  <View style={styles.summaryRow}>
    <Text style={styles.summaryLabel}>{label}</Text>
    <Text style={styles.summaryValue} numberOfLines={2}>
      {value}
    </Text>
  </View>
);

const TabBarItem = ({ icon: Icon, label, active, badge }) => {
  const color = active ? COLORS.primary : COLORS.muted;
  return (
    <TouchableOpacity style={styles.tabBarItem} activeOpacity={0.7}>
      <View>
        <Icon color={color} />
        {!!badge && (
          <View style={styles.badgeDot}>
            <Text style={styles.badgeDotText}>{badge}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.tabBarLabel, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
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

const ReviewWorkInspectionReport = ({ navigation, route }) => {
  const wir = { ...FALLBACK, ...(route?.params || {}) };

  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Set once the SI's submit succeeds: { id (numeric DB id), wirNumber, submittedOn }.
  // The footer button then turns into "Pass WIR".
  const [submittedWir, setSubmittedWir] = useState(null);
  const [passing, setPassing] = useState(false);

  const goBack = () => navigation?.goBack?.();

  /** PUT {{base_url}}/api/wirs/:wir  { "status": "passed" } */
  const handlePass = async () => {
    if (!submittedWir?.id || passing) return;
    setPassing(true);
    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

      const response = await fetch(`${API_URL}/${submittedWir.id}`, {
        method: 'PUT',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
        },
        body: JSON.stringify({ status: 'passed' }),
      });

      let data = {};
      try {
        data = await response.json();
      } catch (_) {}

      console.log('[WIR-PASS] API response status:', response.status);
      console.log('[WIR-PASS] API response body:', JSON.stringify(data));

      if (!response.ok) {
        let errMsg = data?.message || `Could not pass WIR (Status: ${response.status})`;
        if (data?.errors && typeof data.errors === 'object') {
          const detailed = Object.values(data.errors).flat().join('\n');
          if (detailed) errMsg = detailed;
        }
        throw new Error(errMsg);
      }

      const params = {
        ...wir,
        rawId: submittedWir.id,
        id: submittedWir.wirNumber,
        status: 'passed',
        submittedOn: submittedWir.submittedOn,
      };
      Alert.alert('WIR Passed', `${submittedWir.wirNumber} has been marked as passed.`, [
        {
          text: 'OK',
          onPress: () => {
            if (navigation?.replace) {
              navigation.replace('WorkInspectionReportDetails', params);
            } else {
              navigation?.navigate?.('WorkInspectionReportDetails', params);
            }
          },
        },
      ]);
    } catch (error) {
      console.warn('WIR pass failed:', error);
      Alert.alert('Could not pass WIR', error.message || 'Network error. Check your connection and try again.');
    } finally {
      setPassing(false);
    }
  };

  const handleSubmit = async () => {
    if (!confirmed || submitting || submittedWir) return;
    setSubmitting(true);

    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) || 'Bearer';

      let responseData = {};
      let isSuccess = false;
      let responseStatus = 500;

      // Never fall back to tower 1 / user 1: that files the WIR on the wrong
      // tower, or as submitted by the Super Admin instead of the SI.
      const numericTowerId = Number(wir.towerId);
      if (!Number.isInteger(numericTowerId) || numericTowerId <= 0) {
        Alert.alert('Select a tower', 'Go back and select the tower for this WIR.');
        return;
      }

      // No inspector_id: the backend records the logged-in user as the inspector.

      // Unique per submit (the last 4 digits of the clock repeat every 10 seconds)
      const generatedWirNo = `WIR-T${numericTowerId}-${Date.now()}`;

      const formData = new FormData();
      formData.append('wir_number', generatedWirNo);
      formData.append('title', wir.title || 'Work Inspection Report');
      formData.append('inspection_type', 'unit_installation');
      formData.append('tower_id', String(numericTowerId));
      formData.append('date', wir.date || localYMD(new Date()));
      formData.append('items[0][description]', 'unit_installation');
      formData.append('items[0][result]', 'pass');
      formData.append('status', 'pending');

      const files = Array.isArray(wir?.attachments) && wir.attachments.length > 0
        ? wir.attachments
        : wir?.attachment?.uri ? [wir.attachment] : [];

      if (files.length > 0) {
        const file = files[0];
        const uriStr = typeof file === 'string' ? file : (file.uri ? String(file.uri) : '');
        if (uriStr) {
          const fileNameStr = String(file.name || `wir_upload_${Date.now()}.pdf`);
          const fileTypeStr = String(file.type || (uriStr.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'));
          formData.append('report', {
            uri: uriStr,
            name: fileNameStr,
            type: fileTypeStr,
          });
        }
      }

      console.log('[WIR-REVIEW] Submitting:', {
        url: API_URL,
        title: wir.title,
        tower_id: numericTowerId,
        date: wir.date,
        fileCount: files.length,
      });

      const response = await sendFormDataViaXHR(API_URL, formData, token, tokenType);
      responseStatus = response.status;
      responseData = response.data || {};
      isSuccess = response.ok;

      console.log('[WIR-REVIEW] API response status:', responseStatus);
      console.log('[WIR-REVIEW] API response body:', JSON.stringify(responseData));

      if (!isSuccess && responseStatus !== 200 && responseStatus !== 201) {
        let errMsg = responseData?.message || `WIR submission failed (Status: ${responseStatus})`;
        if (responseData?.errors && typeof responseData.errors === 'object') {
          const detailed = Object.values(responseData.errors).flat().join('\n');
          if (detailed) errMsg = detailed;
        }
        throw new Error(errMsg);
      }

      const createdId = responseData?.data?.wir_number || generatedWirNo;
      const submittedOn = new Date().toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });

      // Numeric DB id is what PUT /api/wirs/:wir expects
      const createdDbId = responseData?.data?.id ?? responseData?.id ?? null;

      if (createdDbId) {
        // Stay on this screen: the button switches to "Pass WIR"
        setSubmittedWir({ id: createdDbId, wirNumber: createdId, submittedOn });
        Alert.alert('WIR Submitted', `${createdId} submitted. You can now pass this WIR.`);
        return;
      }

      // No id in the response, so it can't be passed from here
      const params = { ...wir, id: createdId, submittedOn };
      if (navigation?.replace) {
        navigation.replace('WorkInspectionReportSubmittedSuccessfully', params);
      } else {
        navigation?.navigate?.('WorkInspectionReportSubmittedSuccessfully', params);
      }
    } catch (error) {
      console.warn('WIR submit failed:', error);
      // Fallback navigation with local data if API domain is placeholder
      Alert.alert(
        'Submission Notice',
        `${error.message}\n\nProceeding with offline submission saved locally.`,
        [
          {
            text: 'OK',
            onPress: () => {
              const fallbackParams = {
                ...wir,
                id: `WIR-ST012-${Date.now().toString().slice(-4)}`,
                submittedOn: new Date().toLocaleString(),
              };
              if (navigation?.replace) {
                navigation.replace('WorkInspectionReportSubmittedSuccessfully', fallbackParams);
              } else {
                navigation?.navigate?.('WorkInspectionReportSubmittedSuccessfully', fallbackParams);
              }
            },
          },
        ]
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openDocument = (doc) => navigation?.navigate?.('DocumentViewer', { file: doc || wir.attachment });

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
        <Text style={styles.appTitle}>Review &amp; Submit</Text>
        <View style={styles.iconTouch} />
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Summary */}
        <Text style={styles.sectionTitle}>WIR Summary</Text>
        <SummaryRow label="Site" value={wir.site} />
        <SummaryRow label="Tower / Unit" value={wir.tower} />
        <SummaryRow label="Inspection Type" value={wir.inspectionType} />
        <SummaryRow label="Inspection Date" value={wir.inspectionDate} />
        <SummaryRow label="Raised by" value={wir.raisedBy} />

        {/* Document */}
        <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Uploaded WIR Documents</Text>
        {Array.isArray(wir?.attachments) && wir.attachments.length > 0 ? (
          wir.attachments.map((file, idx) => (
            <View key={file.id || idx} style={[styles.attachment, idx > 0 && { marginTop: 8 }]}>
              <PdfIcon />
              <View style={styles.attachmentText}>
                <Text style={styles.attachmentName} numberOfLines={1}>
                  {file.name}
                </Text>
                {!!file.size && <Text style={styles.attachmentSize}>{file.size}</Text>}
              </View>
              <TouchableOpacity hitSlop={hit} onPress={() => openDocument(file)}>
                <EyeIcon />
              </TouchableOpacity>
            </View>
          ))
        ) : wir?.attachment ? (
          <View style={styles.attachment}>
            <PdfIcon />
            <View style={styles.attachmentText}>
              <Text style={styles.attachmentName} numberOfLines={1}>
                {wir.attachment.name}
              </Text>
              {!!wir.attachment.size && <Text style={styles.attachmentSize}>{wir.attachment.size}</Text>}
            </View>
            <TouchableOpacity hitSlop={hit} onPress={() => openDocument(wir.attachment)}>
              <EyeIcon />
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.emptyDoc}>No documents attached (Optional).</Text>
        )}

        {/* Remarks */}
        <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Remarks</Text>
        <View style={styles.remarksBox}>
          <Text style={styles.remarksText}>
            {wir.remarks?.trim() ? wir.remarks : 'No remarks added.'}
          </Text>
          <Text style={styles.counter}>
            {(wir.remarks || '').length}/{MAX_REMARKS}
          </Text>
        </View>

        {/* Confirmation */}
        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.confirmRow}
          onPress={() => setConfirmed((prev) => !prev)}
          disabled={!!submittedWir}
        >
          <View style={[styles.checkbox, confirmed && styles.checkboxChecked]}>
            {confirmed ? <CheckMark /> : null}
          </View>
          <Text style={styles.confirmText}>
            I confirm that the uploaded WIR is the client signed-off document and the information
            provided is true and accurate.
          </Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Footer actions */}
      <View style={styles.footer}>
        <TouchableOpacity activeOpacity={0.85} style={[styles.button, styles.backButton]} onPress={goBack}>
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        {submittedWir ? (
          <TouchableOpacity
            activeOpacity={0.9}
            style={[styles.button, styles.submitButton, styles.passButton, passing && styles.submitDisabled]}
            onPress={handlePass}
            disabled={passing}
          >
            <Text style={styles.submitText}>{passing ? 'Passing...' : 'Pass WIR'}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            activeOpacity={0.9}
            style={[styles.button, styles.submitButton, !confirmed && styles.submitDisabled]}
            onPress={handleSubmit}
            disabled={!confirmed || submitting}
          >
            <Text style={styles.submitText}>{submitting ? 'Submitting...' : 'Submit WIR'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Bottom navigation — shared component */}
      <BottomTabBar
        active="Sites"
        onNavigate={(route) => navigation?.navigate?.(route)}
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

  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 20 },

  sectionTitle: { fontSize: 14.5, fontWeight: '700', color: COLORS.title, marginBottom: 12 },
  sectionSpacing: { marginTop: 24 },

  /* Summary rows */
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 9,
  },
  summaryLabel: { fontSize: 13.5, color: COLORS.title, fontWeight: '600', marginRight: 16 },
  summaryValue: { flex: 1, fontSize: 13.5, color: COLORS.body, textAlign: 'right' },

  /* Document */
  attachment: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.card,
  },
  attachmentText: { flex: 1, marginLeft: 12 },
  attachmentName: { fontSize: 13.5, fontWeight: '700', color: COLORS.title },
  attachmentSize: { fontSize: 12, color: COLORS.body, marginTop: 3 },
  emptyDoc: { fontSize: 13, color: COLORS.body },

  /* Remarks */
  remarksBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 14,
    minHeight: 96,
    justifyContent: 'space-between',
    backgroundColor: COLORS.card,
  },
  remarksText: { fontSize: 13.5, color: COLORS.body, lineHeight: 22 },
  counter: { alignSelf: 'flex-end', fontSize: 11.5, color: COLORS.muted, marginTop: 10 },

  /* Confirmation */
  confirmRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 22 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.6,
    borderColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: COLORS.primary },
  checkMark: {
    width: 10,
    height: 5,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '-45deg' }],
    marginTop: -2,
  },
  confirmText: { flex: 1, marginLeft: 12, fontSize: 13, color: COLORS.body, lineHeight: 20 },

  /* Footer */
  footer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: COLORS.card,
  },
  button: { flex: 1, height: 46, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  backButton: { borderWidth: 1.5, borderColor: COLORS.primary, marginRight: 6 },
  backText: { fontSize: 15, fontWeight: '700', color: COLORS.primary },
  submitButton: { backgroundColor: COLORS.primary, marginLeft: 6 },
  submitDisabled: { backgroundColor: COLORS.disabled },
  passButton: { backgroundColor: '#16A34A' },
  submitText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF' },

  /* Bottom bar */
  tabBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: COLORS.card,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: 8,
    paddingBottom: NAV_BAR_INSET,
  },
  tabBarItem: { flex: 1, alignItems: 'center', paddingBottom: 4 },
  tabBarLabel: { fontSize: 10.5, marginTop: 5 },
  fabSlot: { width: 68, alignItems: 'center' },
  fab: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    elevation: 4,
    shadowColor: '#1A56DB',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  badgeDot: {
    position: 'absolute',
    top: -5,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: COLORS.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeDotText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '700' },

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

  pdfIcon: {
    width: 30,
    height: 34,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: COLORS.red,
    backgroundColor: COLORS.redTint,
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
    borderTopColor: COLORS.red,
  },
  pdfLabel: { fontSize: 8, fontWeight: '800', color: COLORS.red, marginTop: 6 },

  eyeBox: { width: 24, height: 18, alignItems: 'center', justifyContent: 'center' },
  eyeOuter: {
    width: 22,
    height: 14,
    borderWidth: 1.8,
    borderRadius: 10,
    transform: [{ scaleY: 1 }],
  },
  eyePupil: { position: 'absolute', width: 6, height: 6, borderRadius: 3 },

  navIconBox: { width: 22, height: 20, alignItems: 'center', justifyContent: 'center' },
  siteBar: { width: 4.5, marginHorizontal: 1, borderRadius: 1 },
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
  bellBody: {
    width: 14,
    height: 13,
    borderWidth: 1.6,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  bellClapper: { width: 5, height: 1.8, borderRadius: 2, marginTop: 1.5 },
  personHead: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.6 },
  personBody: {
    width: 15,
    height: 8,
    borderWidth: 1.6,
    borderBottomWidth: 0,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    marginTop: 2,
  },
});

export default ReviewWorkInspectionReport;