import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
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
  RefreshControl,
  Linking,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { colors, shadow } from '../theme';
import { isImage, getFileUrl, openRemoteFile, fetchAuthenticatedDataUrl } from '../utils/fileUtils';
import { getPrimaryRole, ROLES, normalizeRole } from '../auth/roles';

import { BASE_URL } from '../config';
import useRefreshOnFocus from '../utils/useRefreshOnFocus';
const HEADER_BG = colors.navy ?? '#16296B';
const ACCENT = colors.orange ?? colors.blue;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const CARD_PADDING = 16;
const GAP = 10;
// Two tiles per row inside a card
const HALF_TILE = Math.floor((SCREEN_WIDTH - 40 - CARD_PADDING * 2 - GAP) / 2);

const PICKER_OPTIONS = { mediaTypes: ['images'], quality: 0.7 };

// =====================================================
// STATUS & SEVERITY MAPS
// =====================================================

const STATUS_MAP = {
  uploaded: { label: 'Uploaded', color: colors.blue, bg: colors.blueLight, icon: 'file-upload-outline' },
  scheduled: { label: 'Scheduled', color: colors.amber, bg: colors.amberBg, icon: 'calendar-clock' },
  overdue: { label: 'Overdue', color: colors.red, bg: colors.redBg, icon: 'alert-circle-outline' },
  submitted: { label: 'Submitted', color: colors.blue, bg: colors.blueLight, icon: 'checkbox-marked-circle-outline' },
  completed: { label: 'Completed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
  approved: { label: 'Approved', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
  passed: { label: 'Passed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
  closed: { label: 'Closed', color: colors.green, bg: colors.greenBg, icon: 'check-circle-outline' },
  in_progress: { label: 'In Progress', color: colors.blue, bg: colors.blueLight, icon: 'progress-clock' },
  work_done: { label: 'Work Done', color: colors.green, bg: colors.greenBg, icon: 'check-all' },
  pending: { label: 'Pending', color: colors.amber, bg: colors.amberBg, icon: 'clock-outline' },
  open: { label: 'Open', color: colors.amber, bg: colors.amberBg, icon: 'clock-outline' },
  non_compliant: { label: 'Non-Compliant', color: colors.red, bg: colors.redBg, icon: 'alert-circle-outline' },
  rejected: { label: 'Rejected', color: colors.red, bg: colors.redBg, icon: 'close-circle-outline' },
};

const DEFAULT_STATUS = STATUS_MAP.pending;

const SEVERITY_MAP = {
  critical: { label: 'Critical', bg: '#FEE2E2', color: '#DC2626', border: '#FECACA' },
  high: { label: 'High', bg: '#FFEDD5', color: '#EA580C', border: '#FED7AA' },
  medium: { label: 'Medium', bg: '#FEF3C7', color: '#D97706', border: '#FDE68A' },
  low: { label: 'Low', bg: '#E0F2FE', color: '#0284C7', border: '#BAE6FD' },
};

// =====================================================
// HELPERS
// =====================================================

function formatDate(val) {
  if (!val) return '—';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const [y, m, d] = val.trim().split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(val) {
  if (!val) return '—';
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return '—';
  }
  const d = new Date(val);
  if (isNaN(d.getTime())) return '—';
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${suffix}`;
}

function resolveImageUrl(item, currentAuditId) {
  if (!item) return null;
  if (typeof item === 'object') {
    // Check if item has a file id & safetyAudit id to construct:
    // GET {{base_url}}/api/safety-audits/:safetyAudit/files/:file
    const auditIdVal = currentAuditId || item.safety_audit_id || item.safetyAudit || item.audit_id;
    if (item.id && auditIdVal) {
      return `${BASE_URL}/api/safety-audits/${auditIdVal}/files/${item.id}`;
    }
    return resolveImageUrl(
      item.download_url || item.url || item.uri || item.path || item.file_url || item.file_path,
      currentAuditId
    );
  }
  if (typeof item === 'string') {
    let url = item.trim();
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i.test(url)) {
        return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, BASE_URL);
      }
      return url;
    }
    const cleanPath = url.startsWith('/') ? url : `/${url}`;
    return `${BASE_URL}${cleanPath}`;
  }
  return null;
}

// =====================================================
// PROOF DOCUMENTS: BEFORE / AFTER PAIRING
// Audit documents (audit_files) are a plain list. Proof documents (proof_files)
// hold a before and an after photo per point, but the API stores no point
// number, so uploads are named "point-3-before.jpg" / "point-3-after.jpg".
// Older proof photos without that name fill the slots in upload order
// (point 1 before, point 1 after, point 2 before…), the order they were sent in.
// =====================================================

const POINT_NAME_RE = /point[-_ ]?(\d+)[-_ ]?(before|after)/i;

function fileNameOf(file) {
  return file?.display_name || file?.original_name || file?.name || file?.file_name || '';
}

function byUploadOrder(a, b) {
  const ta = new Date(a?.created_at ?? 0).getTime() || 0;
  const tb = new Date(b?.created_at ?? 0).getTime() || 0;
  if (ta !== tb) return ta - tb;
  return (Number(a?.id) || 0) - (Number(b?.id) || 0);
}

/**
 * Groups proof files into { points: [{ no, before, after }], documents: [file] }.
 * Non-image files (PDF, DOC…) aren't part of a point and go to `documents`.
 */
function buildProofPoints(proofFiles) {
  const byNo = new Map();
  const slot = (no) => {
    if (!byNo.has(no)) byNo.set(no, { no, before: null, after: null });
    return byNo.get(no);
  };
  const documents = [];
  const unnamed = [];

  [...proofFiles].sort(byUploadOrder).forEach((file) => {
    if (!isImage(file)) {
      documents.push(file);
      return;
    }
    const match = POINT_NAME_RE.exec(fileNameOf(file));
    const side = match?.[2]?.toLowerCase();
    if (match && !slot(Number(match[1]))[side]) slot(Number(match[1]))[side] = file;
    else unnamed.push(file);
  });

  // Older uploads: next free slot, before then after, point by point
  unnamed.forEach((file) => {
    let no = 1;
    while (byNo.get(no)?.before && byNo.get(no)?.after) no++;
    const p = slot(no);
    p[p.before ? 'after' : 'before'] = file;
  });

  const points = [...byNo.values()].sort((a, b) => a.no - b.no);
  return { points, documents };
}

function fileExtension(asset) {
  const fromName = /\.(\w+)$/.exec(asset?.fileName || asset?.uri || '')?.[1];
  if (fromName) return fromName.toLowerCase();
  const fromMime = /image\/(\w+)/.exec(asset?.mimeType || '')?.[1];
  return fromMime === 'jpeg' ? 'jpg' : fromMime || 'jpg';
}

// =====================================================
// STYLES (Declared before components to prevent TDZ errors)
// =====================================================

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: HEADER_BG },

  /* Header */
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    backgroundColor: HEADER_BG,
  },
  headerTextWrap: { flex: 1, marginLeft: 14 },
  headerTitle: { fontSize: 18, fontWeight: '800', color: colors.white },
  headerSub: { fontSize: 12, color: 'rgba(255, 255, 255, 0.75)', marginTop: 1 },
  readOnlyHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    gap: 4,
  },
  readOnlyHeaderBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },

  centerLoading: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  centerLoadingText: {
    fontSize: 13.5,
    color: colors.textSecondary,
    marginTop: 10,
    fontWeight: '500',
  },

  /* Body */
  scroll: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { padding: 20, paddingBottom: 32 },

  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: CARD_PADDING,
    marginBottom: 16,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  cardHeaderInline: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  cardHint: { fontSize: 12.5, color: colors.textSecondary, marginTop: 6, lineHeight: 18 },
  countText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },

  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  sectionHeading: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  auditIdText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusText: {
    fontSize: 11.5,
    fontWeight: '700',
    marginLeft: 4,
  },
  infoMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  infoMetaText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginLeft: 6,
  },
  infoMetaBold: {
    fontWeight: '700',
    color: colors.textPrimary,
  },

  remarksText: {
    fontSize: 13.5,
    color: colors.textPrimary,
    lineHeight: 20,
  },

  /* Findings */
  findingItem: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  findingTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  findingAreaWrap: {
    flex: 1,
  },
  findingAreaLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  findingAreaValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 1,
  },
  severityBadge: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  severityText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  observationWrap: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 10,
    marginTop: 8,
  },
  observationLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 2,
  },
  observationText: {
    fontSize: 13,
    color: colors.textPrimary,
    lineHeight: 18,
  },

  /* Date & time */
  dateCard: { flexDirection: 'row', alignItems: 'center' },
  dateItem: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  dateIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  dateLabel: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  dateValue: { fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: 1 },
  cycleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blueLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  cycleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.blue,
    marginLeft: 4,
  },

  /* Audit images & files */
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP, marginTop: 12 },
  auditImage: {
    width: HALF_TILE,
    height: HALF_TILE,
    borderRadius: 12,
    backgroundColor: colors.border,
  },

  fileCard: {
    width: HALF_TILE,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F8FAFC',
  },
  fileThumb: {
    width: '100%',
    height: HALF_TILE * 0.72,
    backgroundColor: colors.border,
  },
  fileDocBox: {
    width: '100%',
    height: HALF_TILE * 0.72,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileInfoWrap: {
    padding: 8,
    backgroundColor: colors.white,
  },
  fileNameText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  fileSizeText: {
    fontSize: 10,
    color: colors.textMuted,
    marginTop: 2,
  },
  emptyFilesBox: {
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFilesText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 6,
  },

  /* Points */
  pointsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pointRow: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pointRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  pointTitle: { fontSize: 13.5, fontWeight: '700', color: colors.textPrimary },
  slotsRow: { flexDirection: 'row', gap: GAP },

  slotWrap: { width: HALF_TILE },
  slotLabel: { fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 6 },
  slot: { width: HALF_TILE, height: HALF_TILE, borderRadius: 12 },
  slotImage: { width: '100%', height: '100%', borderRadius: 12, backgroundColor: colors.border },
  slotEmpty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.blue,
    backgroundColor: colors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotEmptyText: { fontSize: 11, fontWeight: '600', color: colors.blue, marginTop: 2 },
  slotPending: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotPendingText: { fontSize: 11, fontWeight: '600', color: colors.textMuted, marginTop: 4 },
  removeBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  addPointBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.blue,
  },
  addPointText: { fontSize: 14, fontWeight: '700', color: colors.blue, marginLeft: 6 },

  /* Footer */
  footer: {
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  submitClientBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 50,
    borderRadius: 12,
    backgroundColor: colors.green ?? '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  submitClientBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
  },
  markDoneBtn: {
    flex: 1,
    flexDirection: 'row',
    height: 50,
    borderRadius: 12,
    backgroundColor: colors.blue ?? '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  markDoneBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.white,
  },
  secondaryBtn: {
    height: 50,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  primaryBtn: {
    flexDirection: 'row',
    height: 50,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnDisabled: { opacity: 0.45 },
  primaryBtnText: { fontSize: 15, fontWeight: '700', color: colors.white },

  /* Picker popup */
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
  modalTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  optionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  optionIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  optionText: { flex: 1, fontSize: 14.5, fontWeight: '600', color: colors.textPrimary },

  /* Preview */
  previewBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  previewTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
    marginRight: 12,
  },
  previewCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  previewImage: {
    width: SCREEN_WIDTH - 20,
    height: SCREEN_HEIGHT * 0.78,
  },
  previewCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 10,
  },
  previewLoadingText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 13,
    marginTop: 10,
    fontWeight: '600',
  },
  previewErrorText: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 16,
  },
  previewActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.blue ?? '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  previewActionBtnText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },
});

// =====================================================
// BEFORE / AFTER SLOT
// =====================================================

function PhotoSlot({ label, image, onAdd, onClear }) {
  return (
    <View style={styles.slotWrap}>
      <Text style={styles.slotLabel}>{label}</Text>

      {image ? (
        <View style={styles.slot}>
          <Image source={{ uri: image.uri }} style={styles.slotImage} />
          <TouchableOpacity
            style={styles.removeBtn}
            onPress={onClear}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="close" size={14} color={colors.white} />
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.slot, styles.slotEmpty]}
          activeOpacity={0.7}
          onPress={onAdd}
        >
          <Ionicons name="add" size={30} color={colors.blue} />
          <Text style={styles.slotEmptyText}>Add photo</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// =====================================================
// UPLOADED BEFORE / AFTER SLOT (Proof Documents)
// =====================================================

function UploadedSlot({ label, file, fileUrl, authToken, uploading, canAdd, onOpen, onAdd }) {
  return (
    <View style={styles.slotWrap}>
      <Text style={styles.slotLabel}>{label}</Text>

      {file ? (
        <TouchableOpacity style={styles.slot} activeOpacity={0.8} onPress={onOpen}>
          <AuthenticatedImage uri={fileUrl} authToken={authToken} style={styles.slotImage} resizeMode="cover" />
        </TouchableOpacity>
      ) : uploading ? (
        <View style={[styles.slot, styles.slotEmpty]}>
          <ActivityIndicator size="small" color={colors.blue} />
          <Text style={styles.slotEmptyText}>Uploading…</Text>
        </View>
      ) : canAdd ? (
        <TouchableOpacity style={[styles.slot, styles.slotEmpty]} activeOpacity={0.7} onPress={onAdd}>
          <Ionicons name="add" size={30} color={colors.blue} />
          <Text style={styles.slotEmptyText}>Add {label.toLowerCase()}</Text>
        </TouchableOpacity>
      ) : (
        <View style={[styles.slot, styles.slotPending]}>
          <MaterialCommunityIcons name="clock-outline" size={24} color={colors.textMuted} />
          <Text style={styles.slotPendingText}>Pending</Text>
        </View>
      )}
    </View>
  );
}

// =====================================================
// AUTHENTICATED IMAGE FETCHER & COMPONENT
// =====================================================


function AuthenticatedImage({ uri, authToken, tokenType = 'Bearer', style, resizeMode, onError }) {
  const [dataUrl, setDataUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    if (!uri) {
      setLoading(false);
      setError(true);
      return;
    }

    if (uri.startsWith('data:') || uri.startsWith('file://')) {
      setDataUrl(uri);
      setLoading(false);
      return;
    }

    (async () => {
      try {
        setLoading(true);
        setError(false);
        const token = authToken || (await SecureStore.getItemAsync('auth_token'));
        const type = tokenType || (await SecureStore.getItemAsync('token_type')) || 'Bearer';
        const result = await fetchAuthenticatedDataUrl(uri, token, type);
        if (isMounted) {
          setDataUrl(result);
          setLoading(false);
        }
      } catch (err) {
        console.warn('[AuthenticatedImage] Error loading:', uri, err.message);
        if (isMounted) {
          setError(true);
          setLoading(false);
          onError?.();
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [uri, authToken, tokenType]);

  if (loading) {
    return (
      <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueLight }]}>
        <ActivityIndicator size="small" color={colors.blue} />
      </View>
    );
  }

  if (error || !dataUrl) {
    return (
      <View style={[style, { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.blueLight }]}>
        <MaterialCommunityIcons name="image-outline" size={32} color={colors.blue} />
      </View>
    );
  }

  return <Image source={{ uri: dataUrl }} style={style} resizeMode={resizeMode} />;
}

// =====================================================
// SCREEN
// =====================================================

export default function AuditDetails({ navigation, route }) {
  // Reload when coming back to this screen (e.g. after creating or editing something)
  useRefreshOnFocus(() => onRefresh());

  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);

  const initialAudit = route?.params?.audit ?? {};
  const auditId = initialAudit?.id ?? route?.params?.id;

  const [auditData, setAuditData] = useState(initialAudit);
  const [authToken, setAuthToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(null);

  const [showPoints, setShowPoints] = useState(false);
  const [points, setPoints] = useState([]);
  const [previewUri, setPreviewUri] = useState(null);
  const [previewDataUrl, setPreviewDataUrl] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [previewFileName, setPreviewFileName] = useState('');
  const [failedImages, setFailedImages] = useState({});

  // Which slot the picker is filling: { rowId, side: 'before' | 'after' }
  const [pickerTarget, setPickerTarget] = useState(null);
  const [proofRemarks, setProofRemarks] = useState('');
  const [updating, setUpdating] = useState(false);
  const [submittingToClient, setSubmittingToClient] = useState(false);
  const [canSubmit, setCanSubmit] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync('auth_token').then((t) => setAuthToken(t)).catch(() => { });

    SecureStore.getItemAsync('auth_user')
      .then((raw) => {
        if (!raw) return;
        const user = JSON.parse(raw);
        const role = getPrimaryRole(user) || normalizeRole(user?.roles?.[0]) || normalizeRole(user?.role);
        const rawRole = (
          user?.roles?.[0] ??
          user?.role ??
          user?.designation ??
          ''
        ).toLowerCase().trim();
        const restricted = ['pmo', 'pmo_head', 'pmo-head', 'pmo head', 'pc', 'project_coordinator', 'project-coordinator', 'project coordinator'];
        const isRestrictedRole = restricted.includes(rawRole) || role === ROLES.PMO || role === ROLES.PC;
        setCanSubmit(!isRestrictedRole);
      })
      .catch(() => setCanSubmit(false));
  }, []);

  // --------------------------------------------------
  // API CALL: GET /api/safety-audits/:safetyAudit
  // --------------------------------------------------
  const fetchAuditDetail = useCallback(async (isRefresh = false) => {
    if (!auditId) {
      setLoading(false);
      return;
    }

    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setFetchError(null);

    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
      setAuthToken(token);

      console.log(`[AuditDetails] Fetching safety audit ID: ${auditId}`);
      const res = await fetch(`${BASE_URL}/api/safety-audits/${auditId}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
        },
      });

      const json = await res.json();
      console.log('[AuditDetails] API response:', res.status, JSON.stringify(json));
      if (!res.ok) {
        throw new Error(json?.message || `Failed to fetch audit details (Status ${res.status})`);
      }

      const raw = json?.data || json?.safetyAudit || json?.audit || json;
      setAuditData((prev) => ({
        ...prev,
        ...raw,
        serial_no: raw.serial_no || raw.serial_number || raw.audit_no || raw.reference || raw.code || (raw.id ? `SA-${raw.id}` : prev.serial_no),
        audited_at: raw.scheduled_date || raw.audited_at || raw.audit_date || raw.uploaded_at || raw.created_at || prev.audited_at,
        time_stamp: raw.uploaded_at || raw.created_at || raw.work_done_at || raw.audited_at || raw.updated_at || prev.time_stamp,
        status: (raw.status || prev.status || 'pending').toLowerCase(),
      }));
    } catch (err) {
      console.warn('[AuditDetails] Fetch error:', err);
      setFetchError(err.message || 'Failed to load safety audit details.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [auditId]);

  useEffect(() => {
    fetchAuditDetail();
  }, [fetchAuditDetail]);

  const onRefresh = () => {
    fetchAuditDetail(true);
  };

  // --------------------------------------------------
  // REAL IMAGES & FINDINGS EXTRACTION (NO DUMMY DATA)
  // --------------------------------------------------
  const auditFiles = Array.isArray(auditData?.audit_files)
    ? auditData.audit_files
    : Array.isArray(auditData?.data?.audit_files)
      ? auditData.data.audit_files
      : Array.isArray(auditData?.files)
        ? auditData.files
        : Array.isArray(auditData?.attachments)
          ? auditData.attachments
          : Array.isArray(auditData?.documents)
            ? auditData.documents
            : Array.isArray(auditData?.images)
              ? auditData.images
              : Array.isArray(auditData?.photos)
                ? auditData.photos
                : [];

  const proofFiles = Array.isArray(auditData?.proof_files)
    ? auditData.proof_files
    : Array.isArray(auditData?.data?.proof_files)
      ? auditData.data.proof_files
      : [];

  // Proof documents grouped by point: before photo | after photo
  const { points: proofPoints, documents: otherProofDocuments } = buildProofPoints(proofFiles);
  const nextPointNo = (proofPoints.length ? proofPoints[proofPoints.length - 1].no : 0) + 1;

  // Stage: audit documents first (scheduled / overdue), proof documents after.
  // The backend only accepts proof files once the audit has audit files.
  const auditStatus = (auditData?.status || '').toLowerCase();
  const isAuditStage = ['scheduled', 'overdue', 'pending'].includes(auditStatus) || auditFiles.length === 0;
  // Once submitted to the client the backend refuses new files
  const LOCKED_STATUSES = ['submitted', 'completed', 'approved', 'passed', 'closed', 'rejected'];
  const canAddProof = canSubmit && !isAuditStage && !LOCKED_STATUSES.includes(auditStatus);
  // "3-after" while that slot's photo is uploading
  const [uploadingSlot, setUploadingSlot] = useState(null);

  const findings = Array.isArray(auditData?.findings) ? auditData.findings : [];
  const statusInfo = STATUS_MAP[auditData?.status] ?? DEFAULT_STATUS;
  const auditDate = auditData?.scheduled_date || auditData?.audited_at || auditData?.uploaded_at || auditData?.created_at;
  const auditTime = auditData?.time_stamp || auditData?.uploaded_at || auditData?.created_at || auditData?.work_done_at || auditData?.audited_at;

  const handleOpenFile = async (file) => {
    const currentAuditId = auditData?.id || auditId;
    const fileUrl = getFileUrl(file, currentAuditId);
    console.log('[AuditDetails] handleOpenFile:', {
      fileId: file?.id,
      fileName: file?.display_name || file?.original_name,
      currentAuditId,
      fileUrl,
      isImg: isImage(file),
    });

    if (!fileUrl) {
      Alert.alert('File Error', 'Unable to resolve file link.');
      return;
    }

    if (!isImage(file)) {
      // PDF or Document: download with token & open with system viewer (Rule 5)
      await openRemoteFile(file, currentAuditId);
    } else {
      setPreviewLoading(true);
      setPreviewError(false);
      setPreviewFileName(file?.display_name || file?.original_name || file?.name || 'Image Preview');
      setPreviewUri(fileUrl);
      setPreviewDataUrl(null);

      try {
        const token = authToken || (await SecureStore.getItemAsync('auth_token'));
        const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
        const dataUrl = await fetchAuthenticatedDataUrl(fileUrl, token, tokenType);
        setPreviewDataUrl(dataUrl);
        setPreviewLoading(false);
      } catch (err) {
        console.warn('[AuditDetails] Preview fetch error:', err);
        setPreviewLoading(false);
        setPreviewError(true);
      }
    }
  };

  // Tile grid of files (thumbnail for images, PDF icon otherwise)
  const renderFileGrid = (files, keyPrefix) => (
    <View style={styles.imageGrid}>
      {files.map((file, i) => {
        const fileUrl = getFileUrl(file, auditData?.id || auditId);
        const isImg = isImage(file);
        const fileName = fileNameOf(file) || `File #${i + 1}`;
        const fileSize = file?.size_bytes ? `${(file.size_bytes / 1024).toFixed(0)} KB` : null;

        return (
          <TouchableOpacity
            key={`${keyPrefix}-${file.id || i}`}
            style={styles.fileCard}
            activeOpacity={0.8}
            onPress={() => handleOpenFile(file)}
          >
            {!isImg ? (
              <View style={styles.fileDocBox}>
                <MaterialCommunityIcons name="file-pdf-box" size={38} color={colors.red ?? '#EF4444'} />
              </View>
            ) : (
              <AuthenticatedImage uri={fileUrl} authToken={authToken} style={styles.fileThumb} resizeMode="cover" />
            )}
            <View style={styles.fileInfoWrap}>
              <Text style={styles.fileNameText} numberOfLines={1}>
                {fileName}
              </Text>
              {!!fileSize && <Text style={styles.fileSizeText}>{fileSize}</Text>}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  // =====================================================
  // POINTS
  // =====================================================

  const handleNext = () => {
    if (!canSubmit) return;
    setShowPoints(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
  };

  const addPoint = () => {
    if (!canSubmit) return;
    setPoints((prev) => [...prev, { id: `${Date.now()}`, before: null, after: null }]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
  };

  const removePoint = (id) => {
    setPoints((prev) => prev.filter((p) => p.id !== id));
  };

  const setSlot = (rowId, side, image) => {
    setPoints((prev) => prev.map((p) => (p.id === rowId ? { ...p, [side]: image } : p)));
  };

  // =====================================================
  // IMAGE PICKING
  // =====================================================

  const handleResult = (result, target) => {
    if (result.canceled || !result.assets?.length) return;
    const a = result.assets[0];
    const image = { uri: a.uri, fileName: a.fileName, mimeType: a.mimeType };
    if (target.pointNo) {
      // Missing photo of an already uploaded point: upload it straight away
      uploadExistingSlot(target.pointNo, target.side, image);
    } else {
      setSlot(target.rowId, target.side, image);
    }
  };

  const takePhoto = async (target) => {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert('Camera access needed', 'Allow camera access in Settings to capture photos.');
      return;
    }
    handleResult(await ImagePicker.launchCameraAsync(PICKER_OPTIONS), target);
  };

  const pickFromGallery = async (target) => {
    const { granted } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) {
      Alert.alert('Photo access needed', 'Allow photo access in Settings to choose images.');
      return;
    }
    handleResult(await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS), target);
  };

  // Close the popup before launching; iOS ignores the picker
  // while a Modal is still animating out.
  const choose = (action) => {
    const target = pickerTarget;
    setPickerTarget(null);
    setTimeout(() => action(target), 350);
  };

/** Send FormData via native XMLHttpRequest (required by React Native for multipart file objects) */
const sendFormDataViaXHR = (url, formData, token, tokenType = 'Bearer') => {
  return new Promise((resolve, reject) => {
    console.log('[AuditDetails] [XHR] Starting upload to:', url);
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
      console.log('[AuditDetails] [XHR] Response:', xhr.status, JSON.stringify(json, null, 2));
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        data: json,
      });
    };

    xhr.onerror = (err) => {
      console.error('[AuditDetails] [XHR] Network Error:', err);
      reject(new Error('Network error during file upload'));
    };

    xhr.send(formData);
  });
};

  // =====================================================
  // UPDATE / UPLOAD FILES
  // Audit stage (scheduled / overdue): photos -> POST /api/safety-audits/{id}/audit-files
  //   plain audit documents, status becomes uploaded.
  // Proof stage: before + after photos per point -> POST /api/safety-audits/{id}/proof-files
  //   named point-{n}-{before|after}.{ext} so they pair up again, status becomes in_progress.
  // =====================================================

  // kind: 'audit' | 'proof'; entries: [{ name, image }]
  const uploadFiles = async (kind, entries, remarks) => {
    const targetAuditId = auditData?.id || auditId;
    const token = await SecureStore.getItemAsync('auth_token');
    const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

    const form = new FormData();
    entries.forEach(({ name, image }) => {
      form.append('files[]', {
        uri: String(image.uri).trim(),
        name,
        type: String(image.mimeType || image.type || 'image/jpeg'),
      });
    });
    if (remarks) form.append('remarks', remarks);

    const endpoint = `${BASE_URL}/api/safety-audits/${targetAuditId}/${kind === 'audit' ? 'audit-files' : 'proof-files'}`;
    console.log(`[AuditDetails] Uploading ${entries.length} ${kind} file(s) to ${endpoint}`);

    const response = await sendFormDataViaXHR(endpoint, form, token, tokenType);
    if (!response.ok || response.data?.success === false) {
      throw new Error(response.data?.message || `Upload failed with status ${response.status}`);
    }
    return response;
  };

  const proofName = (no, side, image) => `point-${no}-${side}.${fileExtension(image)}`;

  // Adds the missing before/after photo of a proof point that is already uploaded
  const uploadExistingSlot = async (pointNo, side, image) => {
    setUploadingSlot(`${pointNo}-${side}`);
    try {
      await uploadFiles('proof', [{ name: proofName(pointNo, side, image), image }]);
      await fetchAuditDetail(true);
    } catch (e) {
      console.warn('[AuditDetails] Slot upload error:', e);
      Alert.alert('Upload Failed', e.message || 'Check your network connection and try again.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleUpdate = async () => {
    if (!canSubmit || points.length === 0 || updating) return;

    // Audit stage rows only use `before` as the photo slot
    const entries = [];
    if (isAuditStage) {
      points.forEach((p, i) => {
        if (p.before) {
          entries.push({ name: p.before.fileName || `audit-photo-${i + 1}.${fileExtension(p.before)}`, image: p.before });
        }
      });
    } else {
      points.forEach((p, i) => {
        const no = nextPointNo + i;
        if (p.before) entries.push({ name: proofName(no, 'before', p.before), image: p.before });
        if (p.after) entries.push({ name: proofName(no, 'after', p.after), image: p.after });
      });
    }

    if (entries.length === 0) {
      Alert.alert(
        'Photo required',
        isAuditStage ? 'Please add at least one photo.' : 'Please add at least one before or after photo.'
      );
      return;
    }

    setUpdating(true);
    try {
      const response = await uploadFiles(isAuditStage ? 'audit' : 'proof', entries, proofRemarks.trim() || undefined);
      const fileCount = entries.length;

      Alert.alert(
        'Upload Successful',
        response?.data?.message || `${fileCount} file(s) saved successfully.`,
        [
          {
            text: 'OK',
            onPress: () => {
              fetchAuditDetail(true);
              setShowPoints(false);
              setPoints([]);
              setProofRemarks('');
            },
          },
        ]
      );
    } catch (e) {
      console.warn('[AuditDetails] Update error:', e);
      Alert.alert('Upload Failed', e.message || 'Check your network connection and try again.');
    } finally {
      setUpdating(false);
    }
  };

  // =====================================================
  // MARK WORK DONE (POST /api/safety-audits/:safetyAudit/mark-work-done)
  // Required Status: in_progress -> moves status to work_done
  // =====================================================
  const [markingDone, setMarkingDone] = useState(false);

  const handleMarkWorkDone = async () => {
    const targetAuditId = auditData?.id || auditId;
    if (!canSubmit || !targetAuditId || markingDone) return;

    const currentStatus = (auditData?.status || '').toLowerCase();
    if (currentStatus !== 'in_progress') {
      Alert.alert(
        'Action Not Allowed',
        `Mark Work Done is only allowed when status is 'In Progress'. Current status is '${auditData?.status || 'pending'}'. Upload proof files first to move status to 'In Progress'.`
      );
      return;
    }

    Alert.alert(
      'Mark Work Done',
      'Are you sure you want to mark work done for this safety audit?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark Done',
          onPress: async () => {
            setMarkingDone(true);
            try {
              const token = authToken || (await SecureStore.getItemAsync('auth_token'));
              const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

              console.log(`[AuditDetails] Calling POST /api/safety-audits/${targetAuditId}/mark-work-done`);

              const res = await fetch(`${BASE_URL}/api/safety-audits/${targetAuditId}/mark-work-done`, {
                method: 'POST',
                headers: {
                  Accept: 'application/json',
                  'Content-Type': 'application/json',
                  ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
              });

              const json = await res.json();
              console.log('[AuditDetails] Mark work done response:', res.status, json);

              if (!res.ok || json?.success === false) {
                throw new Error(json?.message || `Marking work done failed with status ${res.status}`);
              }

              Alert.alert(
                'Success',
                json?.message || 'Safety audit work marked as done successfully.',
                [
                  {
                    text: 'OK',
                    onPress: () => {
                      fetchAuditDetail(true);
                    },
                  },
                ]
              );
            } catch (err) {
              console.warn('[AuditDetails] Mark work done error:', err);
              Alert.alert('Action Failed', err.message || 'Failed to mark work done.');
            } finally {
              setMarkingDone(false);
            }
          },
        },
      ]
    );
  };

  // =====================================================
  // SUBMIT TO CLIENT (POST /api/safety-audits/:safetyAudit/submit-to-client)
  // Moves status to submitted
  // =====================================================
  const handleSubmitToClient = async () => {
    const targetAuditId = auditData?.id || auditId;
    if (!canSubmit || !targetAuditId || submittingToClient) return;

    const currentStatus = (auditData?.status || '').toLowerCase();
    if (currentStatus !== 'work_done') {
      Alert.alert(
        'Action Not Allowed',
        `Submit to Client is only allowed after work is marked as done. Current status is '${auditData?.status || 'pending'}'.`
      );
      return;
    }

    const todayStr = new Date().toISOString().split('T')[0];

    Alert.alert(
      'Submit to Client',
      `Submit this safety audit to client?\nSubmission Date: ${todayStr}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Submit',
          onPress: async () => {
            setSubmittingToClient(true);
            try {
              const token = authToken || (await SecureStore.getItemAsync('auth_token'));
              const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';

              console.log(`[AuditDetails] Submitting audit ${targetAuditId} to client with date ${todayStr}`);

              const res = await fetch(`${BASE_URL}/api/safety-audits/${targetAuditId}/submit-to-client`, {
                method: 'POST',
                headers: {
                  Accept: 'application/json',
                  'Content-Type': 'application/json',
                  ...(token ? { Authorization: `${tokenType} ${token}` } : {}),
                },
                body: JSON.stringify({
                  submitted_to_client_date: todayStr,
                }),
              });

              const json = await res.json();
              console.log('[AuditDetails] Submit to client response:', res.status, json);

              if (!res.ok || json?.success === false) {
                throw new Error(json?.message || `Submission failed with status ${res.status}`);
              }

              Alert.alert(
                'Success',
                json?.message || 'Safety audit submitted to client successfully.',
                [
                  {
                    text: 'OK',
                    onPress: () => {
                      fetchAuditDetail(true);
                    },
                  },
                ]
              );
            } catch (err) {
              console.warn('[AuditDetails] Submit to client error:', err);
              Alert.alert('Submission Failed', err.message || 'Failed to submit safety audit to client.');
            } finally {
              setSubmittingToClient(false);
            }
          },
        },
      ]
    );
  };

  const canUpdate = points.length > 0 && !updating;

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
          <Text style={styles.headerTitle}>Audit Details</Text>
          {!!(auditData?.serial_no || auditData?.id) && (
            <Text style={styles.headerSub} numberOfLines={1}>
              {auditData.serial_no ?? `SA-${auditData.id}`}
            </Text>
          )}
        </View>

        {!canSubmit && (
          <View style={styles.readOnlyHeaderBadge}>
            <Ionicons name="eye-outline" size={13} color={colors.white} />
            <Text style={styles.readOnlyHeaderBadgeText}>View Only</Text>
          </View>
        )}
      </View>

      {loading && !refreshing ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color={colors.navy ?? '#16296B'} />
          <Text style={styles.centerLoadingText}>Loading audit details...</Text>
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blue} />
          }
        >
          {/* Status, Tower & Auditor Card */}
          <View style={[styles.card, shadow]}>
            <View style={styles.statusRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.sectionHeading}>Audit Number</Text>
                <Text style={styles.auditIdText}>
                  {auditData?.serial_no ?? `SA-${auditData?.id ?? '0000'}`}
                </Text>
                {!!auditData?.audit_cycle && (
                  <View style={styles.cycleBadge}>
                    <Ionicons name="repeat-outline" size={13} color={colors.blue} />
                    <Text style={styles.cycleBadgeText}>Cycle: {auditData.audit_cycle}</Text>
                  </View>
                )}
              </View>

              <View style={[styles.statusPill, { backgroundColor: statusInfo.bg }]}>
                <MaterialCommunityIcons name={statusInfo.icon} size={14} color={statusInfo.color} />
                <Text style={[styles.statusText, { color: statusInfo.color }]}>
                  {statusInfo.label}
                </Text>
              </View>
            </View>

            {/* Tower info */}
            <View style={styles.infoMetaRow}>
              <MaterialCommunityIcons name="office-building-outline" size={16} color={colors.textMuted} />
              <Text style={styles.infoMetaText}>
                Tower:{' '}
                <Text style={styles.infoMetaBold}>
                  {auditData?.tower?.name || (auditData?.tower_id ? `Tower #${auditData.tower_id}` : '—')}
                </Text>
              </Text>
            </View>

            {/* Auditor info */}
            {!!(auditData?.auditor?.name || auditData?.auditor_id) && (
              <View style={[styles.infoMetaRow, { marginTop: 6, borderTopWidth: 0, paddingTop: 0 }]}>
                <Ionicons name="person-outline" size={16} color={colors.textMuted} />
                <Text style={styles.infoMetaText}>
                  Auditor:{' '}
                  <Text style={styles.infoMetaBold}>
                    {auditData?.auditor?.name || `Auditor #${auditData.auditor_id}`}
                  </Text>
                </Text>
              </View>
            )}
          </View>

          {/* Date & Time */}
          <View style={[styles.card, styles.dateCard, shadow]}>
            <View style={styles.dateItem}>
              <View style={[styles.dateIcon, { backgroundColor: colors.blueLight }]}>
                <Ionicons name="calendar-outline" size={18} color={colors.blue} />
              </View>
              <View>
                <Text style={styles.dateLabel}>Date</Text>
                <Text style={styles.dateValue}>{formatDate(auditDate)}</Text>
              </View>
            </View>

            <View style={styles.dateDivider} />

            <View style={styles.dateItem}>
              <View style={[styles.dateIcon, { backgroundColor: colors.purpleBg }]}>
                <Ionicons name="time-outline" size={18} color={colors.purple} />
              </View>
              <View>
                <Text style={styles.dateLabel}>Time</Text>
                <Text style={styles.dateValue}>{formatTime(auditTime)}</Text>
              </View>
            </View>
          </View>

          {/* Remarks (if available) */}
          {!!auditData?.remarks && (
            <View style={[styles.card, shadow]}>
              <View style={styles.cardHeaderInline}>
                <Ionicons name="document-text-outline" size={18} color={colors.blue} />
                <Text style={[styles.cardTitle, { marginLeft: 8 }]}>Remarks</Text>
              </View>
              <Text style={styles.remarksText}>{auditData.remarks}</Text>
            </View>
          )}

          {/* Completion Remarks (if available) */}
          {!!auditData?.completion_remarks && (
            <View style={[styles.card, shadow]}>
              <View style={styles.cardHeaderInline}>
                <Ionicons name="checkmark-done-circle-outline" size={18} color={colors.green ?? '#10B981'} />
                <Text style={[styles.cardTitle, { marginLeft: 8 }]}>Completion Remarks</Text>
              </View>
              <Text style={styles.remarksText}>{auditData.completion_remarks}</Text>
            </View>
          )}

          {/* Findings (from API) */}
          {findings.length > 0 && (
            <View style={[styles.card, shadow]}>
              <View style={styles.pointsHeader}>
                <Text style={styles.cardTitle}>Findings ({findings.length})</Text>
              </View>

              {findings.map((finding, idx) => {
                const sevKey = (finding.severity || 'medium').toLowerCase();
                const sevStyle = SEVERITY_MAP[sevKey] ?? SEVERITY_MAP.medium;

                return (
                  <View key={`finding-${idx}`} style={styles.findingItem}>
                    <View style={styles.findingTopRow}>
                      <View style={styles.findingAreaWrap}>
                        <Text style={styles.findingAreaLabel}>Area</Text>
                        <Text style={styles.findingAreaValue}>{finding.area || '—'}</Text>
                      </View>

                      <View style={[styles.severityBadge, { backgroundColor: sevStyle.bg, borderColor: sevStyle.border }]}>
                        <Text style={[styles.severityText, { color: sevStyle.color }]}>
                          {sevStyle.label}
                        </Text>
                      </View>
                    </View>

                    {!!finding.observation && (
                      <View style={styles.observationWrap}>
                        <Text style={styles.observationLabel}>Observation:</Text>
                        <Text style={styles.observationText}>{finding.observation}</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {/* Audit Documents & Photos: the audit's own files, a plain list */}
          <View style={[styles.card, shadow]}>
            <View style={styles.cardHeaderInline}>
              <Ionicons name="images-outline" size={18} color={colors.blue} />
              <Text style={[styles.cardTitle, { marginLeft: 8 }]}>Audit Documents & Photos</Text>
              {auditFiles.length > 0 && (
                <Text style={[styles.countText, { marginLeft: 'auto' }]}>
                  {auditFiles.length} {auditFiles.length === 1 ? 'file' : 'files'}
                </Text>
              )}
            </View>

            {auditFiles.length > 0 ? (
              renderFileGrid(auditFiles, 'audit-file')
            ) : (
              <View style={styles.emptyFilesBox}>
                <MaterialCommunityIcons name="image-off-outline" size={36} color={colors.textMuted} />
                <Text style={styles.emptyFilesText}>No audit documents or photos uploaded.</Text>
              </View>
            )}
          </View>

          {/* Proof Documents: one row per point, before photo | after photo */}
          {proofFiles.length > 0 && (
            <View style={[styles.card, shadow]}>
              <View style={styles.cardHeaderInline}>
                <Ionicons name="shield-checkmark-outline" size={18} color={colors.green ?? '#10B981'} />
                <Text style={[styles.cardTitle, { marginLeft: 8 }]}>Proof Documents</Text>
                {proofPoints.length > 0 && (
                  <Text style={[styles.countText, { marginLeft: 'auto' }]}>
                    {proofPoints.length} {proofPoints.length === 1 ? 'point' : 'points'}
                  </Text>
                )}
              </View>

              {proofPoints.map((p) => (
                <View key={`proof-point-${p.no}`} style={styles.pointRow}>
                  <View style={styles.pointRowHeader}>
                    <Text style={styles.pointTitle}>Point {p.no}</Text>
                    {!p.after && <Text style={styles.countText}>After photo pending</Text>}
                  </View>
                  <View style={styles.slotsRow}>
                    {['before', 'after'].map((side) => {
                      const file = p[side];
                      return (
                        <UploadedSlot
                          key={side}
                          label={side === 'before' ? 'Before photo' : 'After photo'}
                          file={file}
                          fileUrl={file ? getFileUrl(file, auditData?.id || auditId) : null}
                          authToken={authToken}
                          uploading={uploadingSlot === `${p.no}-${side}`}
                          canAdd={canAddProof && !uploadingSlot}
                          onOpen={() => handleOpenFile(file)}
                          onAdd={() => setPickerTarget({ pointNo: p.no, side })}
                        />
                      );
                    })}
                  </View>
                </View>
              ))}

              {/* PDFs and other proof files aren't part of a point */}
              {otherProofDocuments.length > 0 && (
                <>
                  <Text style={[styles.slotLabel, { marginTop: 14 }]}>Other documents</Text>
                  {renderFileGrid(otherProofDocuments, 'proof-doc')}
                </>
              )}
            </View>
          )}

          {/* Points — only shown for authorized non-PMO/PC roles after Next */}
          {canSubmit && showPoints && (
            <View style={[styles.card, shadow]}>
              <View style={styles.pointsHeader}>
                <Text style={styles.cardTitle}>{isAuditStage ? 'Audit Photos' : 'Proof Points'}</Text>
                {points.length > 0 && (
                  <Text style={styles.countText}>
                    {points.length}{' '}
                    {isAuditStage
                      ? points.length === 1 ? 'photo' : 'photos'
                      : points.length === 1 ? 'point' : 'points'}
                  </Text>
                )}
              </View>

              {points.length === 0 && (
                <Text style={styles.cardHint}>
                  {isAuditStage
                    ? 'Add the photos taken during the audit.'
                    : 'Add a point for each issue, with a photo before and after it was fixed. The after photo can be added later.'}
                </Text>
              )}

              {points.map((p, i) => (
                <View key={p.id} style={styles.pointRow}>
                  <View style={styles.pointRowHeader}>
                    {/* Proof points continue after the points already uploaded */}
                    <Text style={styles.pointTitle}>
                      {isAuditStage ? `Photo ${i + 1}` : `Point ${nextPointNo + i}`}
                    </Text>
                    <TouchableOpacity
                      onPress={() => removePoint(p.id)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons name="trash-can-outline" size={19} color={colors.red} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.slotsRow}>
                    {/* Audit photos are plain: one slot, stored in `before` */}
                    <PhotoSlot
                      label={isAuditStage ? 'Photo' : 'Before image'}
                      image={p.before}
                      onAdd={() => setPickerTarget({ rowId: p.id, side: 'before' })}
                      onClear={() => setSlot(p.id, 'before', null)}
                    />
                    {!isAuditStage && (
                      <PhotoSlot
                        label="After image"
                        image={p.after}
                        onAdd={() => setPickerTarget({ rowId: p.id, side: 'after' })}
                        onClear={() => setSlot(p.id, 'after', null)}
                      />
                    )}
                  </View>
                </View>
              ))}

              {points.length > 0 && (
                <View style={{ marginTop: 14 }}>
                  <Text style={styles.slotLabel}>Remarks (Optional)</Text>
                  <TextInput
                    style={{
                      borderWidth: 1,
                      borderColor: colors.border,
                      borderRadius: 10,
                      paddingHorizontal: 12,
                      paddingVertical: 10,
                      fontSize: 13.5,
                      color: colors.textPrimary,
                      backgroundColor: colors.bg,
                      marginTop: 4,
                    }}
                    value={proofRemarks}
                    onChangeText={setProofRemarks}
                    placeholder="e.g. Edge nets re-tensioned"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>
              )}

              <TouchableOpacity style={styles.addPointBtn} activeOpacity={0.7} onPress={addPoint}>
                <Ionicons name="add-circle-outline" size={20} color={colors.blue} />
                <Text style={styles.addPointText}>{isAuditStage ? 'Add Photo' : 'Add Point'}</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      )}

      {/* Footer: Hidden for PMO & PC roles since they can only view safety audits */}
      {canSubmit && (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {showPoints ? (
            <View style={styles.footerBtnRow}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                activeOpacity={0.8}
                onPress={() => setShowPoints(false)}
                disabled={updating}
              >
                <Text style={styles.secondaryBtnText}>Back</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1 }, !canUpdate && styles.primaryBtnDisabled]}
                activeOpacity={0.8}
                onPress={handleUpdate}
                disabled={!canUpdate}
              >
                {updating ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {isAuditStage ? 'Upload Audit Files' : 'Upload Proof Files'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.footerBtnRow}>
              {/* When status is in_progress, show Mark as Done button */}
              {(auditData?.status || '').toLowerCase() === 'in_progress' && (
                <TouchableOpacity
                  style={[styles.markDoneBtn, markingDone && { opacity: 0.7 }]}
                  activeOpacity={0.85}
                  onPress={handleMarkWorkDone}
                  disabled={markingDone}
                >
                  {markingDone ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <>
                      <Ionicons name="checkmark-done" size={16} color={colors.white} style={{ marginRight: 6 }} />
                      <Text style={styles.markDoneBtnText}>Mark as Done</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {/* Submit button only comes after "Mark as done" (status === 'work_done') */}
              {(auditData?.status || '').toLowerCase() === 'work_done' && (
                <TouchableOpacity
                  style={[styles.submitClientBtn, submittingToClient && { opacity: 0.7 }]}
                  activeOpacity={0.85}
                  onPress={handleSubmitToClient}
                  disabled={submittingToClient}
                >
                  {submittingToClient ? (
                    <ActivityIndicator size="small" color={colors.white} />
                  ) : (
                    <>
                      <Ionicons name="send" size={16} color={colors.white} style={{ marginRight: 6 }} />
                      <Text style={styles.submitClientBtnText}>Submit</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.primaryBtn, { flex: 1 }]}
                activeOpacity={0.8}
                onPress={handleNext}
              >
                <Text style={styles.primaryBtnText}>Next</Text>
                <Ionicons name="arrow-forward" size={18} color={colors.white} style={{ marginLeft: 6 }} />
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* Choose image popup */}
      <Modal
        visible={!!pickerTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerTarget(null)}>
          <Pressable
            style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}
            onPress={() => { }}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {isAuditStage && !pickerTarget?.pointNo
                  ? 'Choose photo'
                  : pickerTarget?.side === 'after' ? 'Choose after image' : 'Choose before image'}
              </Text>
              <TouchableOpacity
                onPress={() => setPickerTarget(null)}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.optionRow} activeOpacity={0.7} onPress={() => choose(takePhoto)}>
              <View style={[styles.optionIcon, { backgroundColor: colors.blueLight }]}>
                <MaterialCommunityIcons name="camera-outline" size={22} color={colors.blue} />
              </View>
              <Text style={styles.optionText}>Capture image</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <TouchableOpacity style={styles.optionRow} activeOpacity={0.7} onPress={() => choose(pickFromGallery)}>
              <View style={[styles.optionIcon, { backgroundColor: colors.purpleBg }]}>
                <MaterialCommunityIcons name="image-outline" size={22} color={colors.purple} />
              </View>
              <Text style={styles.optionText}>Choose from gallery</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Full-screen image preview */}
      <Modal
        visible={!!previewUri}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewUri(null)}
      >
        <View style={styles.previewBackdrop}>
          {/* Top Bar with file title & close button */}
          <View style={[styles.previewHeader, { paddingTop: insets.top + 8 }]}>
            <Text style={styles.previewTitle} numberOfLines={1}>
              {previewFileName || 'Image Preview'}
            </Text>
            <TouchableOpacity
              style={styles.previewCloseBtn}
              onPress={() => setPreviewUri(null)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={24} color={colors.white} />
            </TouchableOpacity>
          </View>

          {/* Image Container with loading & error fallbacks */}
          <View style={styles.previewContent}>
            {previewLoading && (
              <View style={styles.previewCenter}>
                <ActivityIndicator size="large" color={colors.white} />
                <Text style={styles.previewLoadingText}>Loading image...</Text>
              </View>
            )}

            {previewError ? (
              <View style={styles.previewCenter}>
                <MaterialCommunityIcons name="image-broken-variant" size={48} color="rgba(255,255,255,0.7)" />
                <Text style={styles.previewErrorText}>Unable to display image preview directly.</Text>
                {!!previewUri && (
                  <TouchableOpacity
                    style={styles.previewActionBtn}
                    activeOpacity={0.8}
                    onPress={() => Linking.openURL(previewUri).catch(() => {})}
                  >
                    <Ionicons name="open-outline" size={18} color={colors.white} />
                    <Text style={styles.previewActionBtnText}>Open in Browser</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}

            {!!(previewDataUrl || previewUri) && !previewError && (
              <Image
                source={{
                  uri: previewDataUrl || previewUri,
                  headers: (!previewDataUrl && authToken)
                    ? { Authorization: authToken.startsWith('Bearer ') ? authToken : `Bearer ${authToken}` }
                    : undefined,
                }}
                style={styles.previewImage}
                resizeMode="contain"
                onLoadStart={() => {
                  if (!previewDataUrl) setPreviewLoading(true);
                }}
                onLoadEnd={() => setPreviewLoading(false)}
                onError={(e) => {
                  console.warn('[AuditDetails] Preview image failed to load:', previewUri, e.nativeEvent);
                  setPreviewLoading(false);
                  setPreviewError(true);
                }}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}