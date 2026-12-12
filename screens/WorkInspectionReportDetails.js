import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather as Icon } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';

import BottomTabBar from '../components/BottomTabBar';
import { getPrimaryRole, ROLES } from '../auth/roles';
import { fetchAuthenticatedDataUrl, getFileUrl } from '../utils/fileUtils';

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
  primaryTint: '#EFF6FF',
  screen: '#FFFFFF',
  card: '#FFFFFF',
  border: '#E5E7EB',
  title: '#111827',
  body: '#374151',
  muted: '#9CA3AF',
  green: '#16A34A',
  greenBg: '#DCFCE7',
  red: '#DC2626',
  redBg: '#FEE2E2',
  redTint: '#FEF2F2',
  amber: '#D97706',
  amberBg: '#FEF3C7',
};

const STATUS = {
  pending:     { label: 'PENDING',     bg: '#FEF3C7', text: '#B45309' },
  passed:      { label: 'PASSED',      bg: '#DCFCE7', text: '#15803D' },
  approved:    { label: 'APPROVED',    bg: '#DCFCE7', text: '#15803D' },
  rejected:    { label: 'REJECTED',    bg: '#FEE2E2', text: '#DC2626' },
  failed:      { label: 'FAILED',      bg: '#FEE2E2', text: '#DC2626' },
  conditional: { label: 'CONDITIONAL', bg: '#FEF3C7', text: '#B45309' },
};

/* -------------------------------------------------------------------------- */
/*  Fallback data — used when opened without route params                      */
/* -------------------------------------------------------------------------- */

const FALLBACK = {
  id: 'WIR-ST012-0020',
  title: '',
  status: 'pending',
  site: 'Greenfield Business Park',
  tower: 'Tower A',
  inspectionType: 'Unit Installation',
  inspectionDate: '11 Aug 2026',
  raisedBy: '—',
  submittedOn: '11 Aug 2026, 04:20 PM',
  reviewedBy: null,
  reviewedOn: null,
  attachment: null,
  remarks: null,
  reviewComments: null,
  items: [],
  itemSummary: null,
  history: [],
};

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';
const API_URL = `${BASE_URL}/api/wirs`;

/* -------------------------------------------------------------------------- */
/*  Icons                                                                      */
/* -------------------------------------------------------------------------- */

const BackChevron = ({ color = COLORS.title }) => (
  <View style={styles.iconTouch}>
    <View style={[styles.chevronLeft, { borderColor: color }]} />
  </View>
);

const KebabIcon = ({ color = COLORS.title }) => (
  <View style={[styles.iconTouch, { justifyContent: 'space-between', paddingVertical: 3 }]}>
    {[0, 1, 2].map((i) => (
      <View key={i} style={[styles.kebabDot, { backgroundColor: color }]} />
    ))}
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

const CheckCircle = ({ done }) => (
  <View style={[styles.checkCircle, done ? styles.checkCircleDone : styles.checkCirclePending]}>
    {done ? <View style={styles.checkTick} /> : null}
  </View>
);

/* -------------------------------------------------------------------------- */
/*  Small building blocks                                                      */
/* -------------------------------------------------------------------------- */

const SummaryRow = ({ label, value }) =>
  value ? (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  ) : null;

const ReadOnlyBox = ({ children }) => (
  <View style={styles.readOnlyBox}>
    <Text style={styles.readOnlyText}>{children}</Text>
  </View>
);

const ResultBadge = ({ result }) => {
  const r = String(result || '').toLowerCase();
  let bg = COLORS.border;
  let text = COLORS.body;

  if (r === 'pass' || r === 'passed') {
    bg = COLORS.greenBg;
    text = COLORS.green;
  } else if (r === 'fail' || r === 'failed') {
    bg = COLORS.redBg;
    text = COLORS.red;
  } else if (r === 'na' || r === 'n/a') {
    bg = '#F3F4F6';
    text = COLORS.muted;
  }

  return (
    <View style={[styles.resultBadge, { backgroundColor: bg }]}>
      <Text style={[styles.resultBadgeText, { color: text }]}>{String(result || 'N/A').toUpperCase()}</Text>
    </View>
  );
};

/* -------------------------------------------------------------------------- */
/*  Screen                                                                     */
/* -------------------------------------------------------------------------- */

const WorkInspectionReportDetails = ({ navigation, route }) => {
  // Reload when coming back to this screen (e.g. after creating or editing something)
  useRefreshOnFocus(() => onRefresh());

  const initialParams = route?.params || {};
  const rawWIR = initialParams.wir || initialParams.raw || {};
  const wirId =
    initialParams.rawId ||
    rawWIR.id ||
    (String(initialParams.id).match(/^\d+$/) ? initialParams.id : null) ||
    String(initialParams.id || '1').replace(/^WIR-/i, '').split('-').pop() ||
    '1';

  const [wir, setWir] = useState({ ...FALLBACK, ...initialParams });
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [authToken, setAuthToken] = useState(null);
  const [tokenType, setTokenType] = useState('Bearer');
  const [previewImage, setPreviewImage] = useState(null);
  const [imageLoadError, setImageLoadError] = useState(false);

  // Load auth token
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        let token = await SecureStore.getItemAsync('auth_token');
        if (!token) token = await SecureStore.getItemAsync('token');
        const type = (await SecureStore.getItemAsync('token_type')) || 'Bearer';
        if (mounted && token) {
          setAuthToken(token.trim().replace(/^bearer\s+/i, '').trim());
          setTokenType(type);
        }
      } catch (_) {}
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Signed report image, downloaded as a data URL. Android's Image loader
  // ignores the Authorization header on protected URLs, so a plain
  // <Image source={{ uri, headers }}> comes back 401 and shows nothing.
  const reportImageUrl = wir.attachment?.isImage
    ? getFileUrl(wir.attachment?.uri || wir.reportUrl)
    : null;
  const [reportImage, setReportImage] = useState(null);

  useEffect(() => {
    let mounted = true;
    setReportImage(null);
    setImageLoadError(false);
    if (!reportImageUrl || !authToken) return undefined;

    (async () => {
      try {
        const result = await fetchAuthenticatedDataUrl(reportImageUrl, authToken, tokenType);
        if (mounted) setReportImage(result);
      } catch (err) {
        console.warn('[WorkInspectionReportDetails] Image load error on:', reportImageUrl, err?.message);
        if (mounted) setImageLoadError(true);
      }
    })();

    return () => { mounted = false; };
  }, [reportImageUrl, authToken, tokenType]);

  const fetchDetails = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      let token = await SecureStore.getItemAsync('auth_token');
      if (!token) token = await SecureStore.getItemAsync('token');
      const type = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
      const cleanToken = token ? token.trim().replace(/^bearer\s+/i, '').trim() : null;

      const targetId =
        initialParams.rawId ||
        initialParams.raw?.id ||
        initialParams.wir?.id ||
        (String(initialParams.id).match(/^\d+$/) ? initialParams.id : null) ||
        String(initialParams.id || wirId).replace(/^WIR-/i, '').split('-').pop() ||
        '1';

      const response = await fetch(`${API_URL}/${targetId}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          ...(cleanToken ? { Authorization: `${type} ${cleanToken}` } : {}),
        },
      });

      const json = await response.json();

      if (json?.success && json?.data) {
        const item = json.data;
        const isReportImage =
          (item.report_url && /\.(jpg|jpeg|png|webp|gif)($|\?)/i.test(item.report_url)) ||
          (item.report_path && /\.(jpg|jpeg|png|webp|gif)($|\?)/i.test(item.report_path));

        const reportFileName = item.report_path
          ? item.report_path.split('/').pop()
          : `${item.wir_number || 'WIR_Document'}.${isReportImage ? 'jpg' : 'pdf'}`;

        const formatDate = (dStr) => {
          if (!dStr) return null;
          try {
            const d = new Date(dStr);
            if (isNaN(d.getTime())) return dStr;
            return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          } catch (_) {
            return dStr;
          }
        };

        const formatDateTime = (dStr) => {
          if (!dStr) return null;
          try {
            const d = new Date(dStr);
            if (isNaN(d.getTime())) return dStr;
            return d.toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            });
          } catch (_) {
            return dStr;
          }
        };

        const mappedData = {
          ...FALLBACK,
          ...initialParams,
          rawId: item.id,
          id: item.wir_number || `WIR-${String(item.id).padStart(4, '0')}`,
          title: item.title || '',
          status: String(item.status || wir.status || 'pending').toLowerCase(),
          site: item.project?.name || (item.tower?.site?.name ? `${item.tower.site.name}` : (wir.site || FALLBACK.site)),
          tower: item.tower?.name || wir.tower || FALLBACK.tower,
          inspectionType:
            item.inspection_type_label ||
            (item.inspection_type ? item.inspection_type.replace(/_/g, ' ') : (item.items?.[0]?.description || wir.inspectionType || FALLBACK.inspectionType)),
          inspectionDate: formatDate(item.date) || wir.inspectionDate || FALLBACK.inspectionDate,
          raisedBy: item.inspector?.name || wir.raisedBy || FALLBACK.raisedBy,
          submittedOn: formatDateTime(item.created_at) || (wir.submittedOn || FALLBACK.submittedOn),
          reviewedBy: item.reviewer?.name || wir.reviewedBy || null,
          reviewedOn: item.updated_at && item.status !== 'pending' ? formatDateTime(item.updated_at) : (wir.reviewedOn || null),
          remarks: item.remarks || wir.remarks || null,
          reviewComments: item.review_comments || wir.reviewComments || null,
          items: item.items || [],
          itemSummary: item.item_summary || null,
          reportUrl: item.report_url || null,
          reportPath: item.report_path || null,
          attachment: item.report_url
            ? {
                name: reportFileName,
                size: '1.2 MB',
                uri: item.report_url,
                url: item.report_url,
                isImage: isReportImage,
              }
            : wir.attachment,
          history: item.history || [
            {
              time: formatDateTime(item.created_at) || '—',
              text: item.inspector?.name ? `Submitted by ${item.inspector.name}` : 'WIR Submitted',
              done: true,
            },
            ...(item.status === 'passed' || item.status === 'approved' || item.status === 'rejected' || item.status === 'failed'
              ? [
                  {
                    time: formatDateTime(item.updated_at) || '—',
                    text: item.reviewer?.name
                      ? `Reviewed by ${item.reviewer.name} (${item.status.toUpperCase()})`
                      : `Inspection ${item.status.toUpperCase()}`,
                    done: true,
                  },
                ]
              : []),
          ],
        };
        setWir(mappedData);
      }
    } catch (error) {
      console.warn('Error fetching WIR details from API:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [wirId, initialParams]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  const onRefresh = useCallback(() => {
    fetchDetails(true);
  }, [fetchDetails]);

  const status = STATUS[wir.status] || STATUS.pending;

  const goBack = () => navigation?.goBack?.();
  const openDocument = () => {
    if (wir.attachment?.isImage) {
      if (reportImage) setPreviewImage(reportImage);
    } else {
      navigation?.navigate?.('DocumentViewer', { file: wir.attachment });
    }
  };

  const [userRole, setUserRole] = useState(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await SecureStore.getItemAsync('auth_user');
        if (raw) {
          const user = JSON.parse(raw);
          setUserRole(getPrimaryRole(user));
        }
      } catch (_) {}
    })();
  }, []);

  const isPcOrPmo = userRole === ROLES.PC || userRole === ROLES.PMO;

  const menuActions = [
    { key: 'share', label: 'Share WIR' },
    ...(!isPcOrPmo ? [{ key: 'duplicate', label: 'Duplicate as new WIR' }] : []),
  ];

  const handleMenuAction = async (key) => {
    setMenuOpen(false);
    if (key === 'duplicate') {
      navigation?.navigate?.('CreateNewWorkInspectionReport', {
        site: wir.site,
        tower: wir.tower,
      });
    } else if (key === 'share') {
      try {
        await Share.share({
          message: `Work Inspection Report: ${wir.id}\nTitle: ${wir.title || wir.inspectionType}\nSite: ${wir.site}\nTower: ${wir.tower}\nStatus: ${wir.status?.toUpperCase()}`,
        });
      } catch (_) {}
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
        <TouchableOpacity hitSlop={hit} onPress={goBack}>
          <BackChevron />
        </TouchableOpacity>
        <Text style={styles.appTitle}>WIR Details</Text>
        <TouchableOpacity hitSlop={hit} onPress={() => setMenuOpen(true)}>
          <KebabIcon />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[COLORS.primary]} />
        }
      >
        {loading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color={COLORS.primary} style={{ marginBottom: 12 }} />
            <Text style={{ fontSize: 13, color: COLORS.body }}>Loading WIR details...</Text>
          </View>
        ) : (
          <>
            {/* Status + ID */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
                <Text style={[styles.statusText, { color: status.text }]}>{status.label}</Text>
              </View>
              {wir.rawId ? (
                <Text style={{ fontSize: 12, color: COLORS.muted, fontWeight: '500' }}>#{wir.rawId}</Text>
              ) : null}
            </View>

            <Text style={styles.wirId}>{wir.id}</Text>
            <Text style={[styles.wirTitle, !wir.title && styles.wirTitleEmpty]}>{wir.title || 'Untitled'}</Text>

            {/* Summary */}
            <View style={styles.summaryBlock}>
              <SummaryRow label="Site / Project" value={wir.site} />
              <SummaryRow label="Tower / Unit" value={wir.tower} />
              <SummaryRow label="Inspection Type" value={wir.inspectionType} />
              <SummaryRow label="Inspection Date" value={wir.inspectionDate} />
              <SummaryRow label="Raised by" value={wir.raisedBy} />
              <SummaryRow label="Submitted on" value={wir.submittedOn} />
              {wir.reviewedBy ? <SummaryRow label="Reviewed by" value={wir.reviewedBy} /> : null}
              {wir.reviewedOn ? <SummaryRow label="Reviewed on" value={wir.reviewedOn} /> : null}
            </View>
          </>
        )}

        {/* Inspection Items & Results */}
        {wir.items && wir.items.length > 0 && (
          <View style={styles.sectionSpacing}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={styles.sectionTitleWithoutMargin}>Inspection Checklist</Text>
              {wir.itemSummary && (
                <View style={styles.summaryChips}>
                  <View style={[styles.chip, { backgroundColor: COLORS.primaryTint }]}>
                    <Text style={[styles.chipText, { color: COLORS.primary }]}>Total: {wir.itemSummary.total ?? wir.items.length}</Text>
                  </View>
                  {wir.itemSummary.pass !== undefined && (
                    <View style={[styles.chip, { backgroundColor: COLORS.greenBg }]}>
                      <Text style={[styles.chipText, { color: COLORS.green }]}>Pass: {wir.itemSummary.pass}</Text>
                    </View>
                  )}
                  {wir.itemSummary.fail > 0 && (
                    <View style={[styles.chip, { backgroundColor: COLORS.redBg }]}>
                      <Text style={[styles.chipText, { color: COLORS.red }]}>Fail: {wir.itemSummary.fail}</Text>
                    </View>
                  )}
                </View>
              )}
            </View>

            <View style={styles.checklistCard}>
              {wir.items.map((item, idx) => (
                <View
                  key={`item-${idx}`}
                  style={[
                    styles.checklistItemRow,
                    idx < wir.items.length - 1 && styles.checklistItemBorder,
                  ]}
                >
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={styles.checklistDescription}>
                      {item.description ? item.description.replace(/_/g, ' ') : `Checklist Item ${idx + 1}`}
                    </Text>
                  </View>
                  <ResultBadge result={item.result} />
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Document / Attached Report */}
        <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Client Signed WIR Document</Text>
        {wir.attachment || wir.reportUrl ? (
          wir.attachment?.isImage ? (
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.imageAttachmentCard}
              onPress={() => reportImage && setPreviewImage(reportImage)}
            >
              {reportImage ? (
                <Image
                  source={{ uri: reportImage }}
                  style={styles.reportThumbnail}
                  resizeMode="cover"
                  onError={() => setImageLoadError(true)}
                />
              ) : !imageLoadError ? (
                <View style={styles.imageFallbackBox}>
                  <ActivityIndicator size="small" color={COLORS.primary} />
                </View>
              ) : (
                <View style={styles.imageFallbackBox}>
                  <Icon name="image" size={28} color={COLORS.muted} />
                  <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 4 }}>Signed Report Image</Text>
                </View>
              )}
              <View style={styles.imageAttachmentInfo}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {wir.attachment?.name || 'Client_Signed_Report.jpg'}
                  </Text>
                  <Text style={styles.attachmentSize}>Tap to view full image</Text>
                </View>
                <View style={styles.viewBadge}>
                  <Icon name="maximize-2" size={14} color={COLORS.primary} />
                  <Text style={styles.viewBadgeText}>View</Text>
                </View>
              </View>
            </TouchableOpacity>
          ) : (
            <View style={styles.attachment}>
              <PdfIcon />
              <View style={styles.attachmentText}>
                <Text style={styles.attachmentName} numberOfLines={1}>
                  {wir.attachment?.name || 'WIR_Document.pdf'}
                </Text>
                <Text style={styles.attachmentSize}>{wir.attachment?.size || 'Document'}</Text>
              </View>
              <TouchableOpacity hitSlop={hit} onPress={openDocument}>
                <EyeIcon />
              </TouchableOpacity>
            </View>
          )
        ) : (
          <Text style={styles.emptyText}>No document attached.</Text>
        )}

        {/* Remarks */}
        <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Remarks</Text>
        <ReadOnlyBox>{wir.remarks?.trim() ? wir.remarks : 'No remarks added.'}</ReadOnlyBox>

        {/* Review comments */}
        {wir.reviewComments ? (
          <>
            <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Review Comments</Text>
            <ReadOnlyBox>{wir.reviewComments}</ReadOnlyBox>
          </>
        ) : null}

        {/* History */}
        {wir.history && wir.history.length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, styles.sectionSpacing]}>History</Text>
            {wir.history.map((entry, index) => (
              <View key={`${entry.time}-${index}`} style={styles.historyRow}>
                <CheckCircle done={entry.done} />
                <View style={styles.historyText}>
                  <Text style={styles.historyTime}>{entry.time}</Text>
                  <Text style={styles.historyLabel}>{entry.text}</Text>
                </View>
              </View>
            ))}
          </>
        ) : null}
      </ScrollView>

      {/* Bottom navigation */}
      <BottomTabBar
        active="Sites"
        onNavigate={(route) => navigation?.navigate?.(route)}
      />

      {/* Overflow menu */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.menu}>
            {menuActions.map((action, index) => (
              <TouchableOpacity
                key={action.key}
                activeOpacity={0.7}
                style={[styles.menuRow, index > 0 && styles.menuRowDivider]}
                onPress={() => handleMenuAction(action.key)}
              >
                <Text style={styles.menuText}>{action.label}</Text>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Fullscreen Image Preview Modal */}
      <Modal
        visible={!!previewImage}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setPreviewImage(null)}
      >
        <View style={styles.modalBg}>
          <TouchableOpacity
            style={styles.modalCloseBtn}
            onPress={() => setPreviewImage(null)}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Icon name="x" size={24} color="#FFFFFF" />
          </TouchableOpacity>
          {previewImage && (
            <Image
              source={{ uri: previewImage }}
              style={styles.modalImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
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
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  appTitle: { fontSize: 17, fontWeight: '700', color: COLORS.title },

  content: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 32 },

  /* Status + id */
  statusBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4.5, borderRadius: 5 },
  statusText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  wirId: { fontSize: 20, fontWeight: '700', color: COLORS.title, marginTop: 10 },
  wirTitle: { fontSize: 15, fontWeight: '600', color: COLORS.title, marginTop: 3 },
  wirTitleEmpty: { fontWeight: '500', fontStyle: 'italic', color: COLORS.muted },

  /* Summary */
  summaryBlock: {
    marginTop: 14,
    backgroundColor: COLORS.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  summaryLabel: { fontSize: 13, color: COLORS.muted, fontWeight: '600', marginRight: 16 },
  summaryValue: { flex: 1, fontSize: 13.5, color: COLORS.title, fontWeight: '500', textAlign: 'right' },

  sectionTitle: { fontSize: 14, fontWeight: '700', color: COLORS.title, marginTop: 20, marginBottom: 11 },
  sectionTitleWithoutMargin: { fontSize: 14, fontWeight: '700', color: COLORS.title },
  sectionSpacing: { marginTop: 22 },

  /* Summary chips */
  summaryChips: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 },
  chipText: { fontSize: 11, fontWeight: '700' },

  /* Checklist items */
  checklistCard: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    overflow: 'hidden',
  },
  checklistItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  checklistItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  checklistDescription: {
    fontSize: 13.5,
    fontWeight: '500',
    color: COLORS.title,
    textTransform: 'capitalize',
  },
  resultBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 5,
  },
  resultBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  /* Image Attachment Card */
  imageAttachmentCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    backgroundColor: COLORS.card,
    overflow: 'hidden',
  },
  reportThumbnail: {
    width: '100%',
    height: 160,
    backgroundColor: '#F3F4F6',
  },
  imageFallbackBox: {
    width: '100%',
    height: 120,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageAttachmentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  viewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primaryTint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 4,
  },
  viewBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },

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
  attachmentSize: { fontSize: 12, color: COLORS.muted, marginTop: 3 },
  emptyText: { fontSize: 13, color: COLORS.muted },

  /* Read-only text boxes */
  readOnlyBox: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: COLORS.card,
  },
  readOnlyText: { fontSize: 13.5, color: COLORS.body, lineHeight: 22 },

  /* History */
  historyRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 16 },
  historyText: { flex: 1, marginLeft: 11 },
  historyTime: { fontSize: 12.5, color: COLORS.muted },
  historyLabel: { fontSize: 13.5, color: COLORS.title, marginTop: 3, fontWeight: '500' },
  checkCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkCircleDone: { backgroundColor: COLORS.green },
  checkCirclePending: { borderWidth: 1.6, borderColor: COLORS.muted },
  checkTick: {
    width: 8,
    height: 4,
    borderLeftWidth: 1.8,
    borderBottomWidth: 1.8,
    borderColor: '#FFFFFF',
    transform: [{ rotate: '-45deg' }],
    marginTop: -2,
  },

  /* Overflow menu */
  backdrop: { flex: 1, backgroundColor: 'rgba(17,24,39,0.35)' },
  menu: {
    position: 'absolute',
    top: STATUS_BAR_HEIGHT + 52,
    right: 14,
    minWidth: 200,
    backgroundColor: COLORS.card,
    borderRadius: 10,
    paddingVertical: 4,
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  menuRow: { paddingHorizontal: 16, paddingVertical: 13 },
  menuRowDivider: { borderTopWidth: 1, borderTopColor: COLORS.border },
  menuText: { fontSize: 14, color: COLORS.title },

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
  kebabDot: { width: 3.5, height: 3.5, borderRadius: 2 },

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
  eyeOuter: { width: 22, height: 14, borderWidth: 1.8, borderRadius: 10 },
  eyePupil: { position: 'absolute', width: 6, height: 6, borderRadius: 3 },

  /* Modal preview */
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: STATUS_BAR_HEIGHT + 16,
    right: 20,
    zIndex: 10,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalImage: {
    width: '94%',
    height: '80%',
  },
});

export default WorkInspectionReportDetails;