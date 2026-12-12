import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

import { colors, shadow } from '../theme';

// =====================================================
// MODES  (Top / Bottom performers)
// =====================================================

const MODES = {
  top: {
    label: 'Top Performers',
    icon: 'trophy',
    color: colors.green,
    soft: colors.greenBg,
    // Gold, silver, bronze
    ranks: ['#F5B400', '#9AA5B1', '#CD7F32'],
    firstIcon: 'crown',
  },
  bottom: {
    label: 'Bottom Performers',
    icon: 'trending-down',
    color: colors.red,
    soft: colors.redBg,
    ranks: [colors.red, '#F97066', '#FDA29B'],
    firstIcon: 'arrow-down-bold',
  },
};

// =====================================================
// CATEGORY TABS
// =====================================================

const TABS = [
  { key: 'safety', label: 'Safety', icon: 'shield-check-outline', color: colors.purple, bg: colors.purpleBg },
  { key: 'quality', label: 'Quality', icon: 'star-check-outline', color: colors.blue, bg: colors.blueLight },
  { key: 'time', label: 'Time', icon: 'clock-check-outline', color: colors.amber, bg: colors.amberBg },
];

// Each list shows this many people
const MAX_PEOPLE = 3;

// =====================================================
// SAMPLE DATA
// Shape: { safety: [...], quality: [...], time: [...] }
// Each person: { id, name, project, score }
// Top lists best first, bottom lists worst first.
// Replace with your API response.
// =====================================================

export const SAMPLE_TOP_PERFORMERS = {
  safety: [
    { id: 's1', name: 'Rahul Verma', project: 'Skyline Towers', score: 98 },
    { id: 's2', name: 'Anita Sharma', project: 'Green Valley', score: 95 },
    { id: 's3', name: 'Imran Khan', project: 'Riverfront Phase 2', score: 93 },
  ],
  quality: [
    { id: 'q1', name: 'Priya Nair', project: 'Green Valley', score: 97 },
    { id: 'q2', name: 'Sandeep Das', project: 'Skyline Towers', score: 94 },
    { id: 'q3', name: 'Kavita Rao', project: 'Metro Heights', score: 91 },
  ],
  time: [
    { id: 't1', name: 'Arjun Mehta', project: 'Metro Heights', score: 99 },
    { id: 't2', name: 'Rahul Verma', project: 'Skyline Towers', score: 96 },
    { id: 't3', name: 'Neha Gupta', project: 'Riverfront Phase 2', score: 92 },
  ],
};

export const SAMPLE_BOTTOM_PERFORMERS = {
  safety: [
    { id: 's1', name: 'Vikas Yadav', project: 'Metro Heights', score: 61 },
    { id: 's2', name: 'Manoj Singh', project: 'Riverfront Phase 2', score: 66 },
    { id: 's3', name: 'Ramesh Kumar', project: 'Green Valley', score: 69 },
  ],
  quality: [
    { id: 'q1', name: 'Deepak Joshi', project: 'Riverfront Phase 2', score: 58 },
    { id: 'q2', name: 'Vikas Yadav', project: 'Metro Heights', score: 64 },
    { id: 'q3', name: 'Alok Mishra', project: 'Skyline Towers', score: 67 },
  ],
  time: [
    { id: 't1', name: 'Suresh Pal', project: 'Green Valley', score: 55 },
    { id: 't2', name: 'Manoj Singh', project: 'Riverfront Phase 2', score: 63 },
    { id: 't3', name: 'Deepak Joshi', project: 'Riverfront Phase 2', score: 68 },
  ],
};

// =====================================================
// HELPERS
// =====================================================

// Avatar colours, picked per name so a person keeps the same colour
const AVATAR_PALETTE = [
  { fg: colors.blue, bg: colors.blueLight },
  { fg: colors.purple, bg: colors.purpleBg },
  { fg: colors.amber, bg: colors.amberBg },
  { fg: colors.green, bg: colors.greenBg },
  { fg: colors.orange ?? colors.red, bg: colors.amberBg },
];

function avatarColor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function initials(name = '') {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

// =====================================================
// ROW
// =====================================================

function PerformerRow({ person, rank, mode, isLast }) {
  const av = avatarColor(person.name);
  const rankColor = mode.ranks[rank - 1] ?? colors.textMuted;
  const isFirst = rank === 1;
  const score = Math.max(0, Math.min(100, Number(person.score) || 0));

  return (
    <View
      style={[
        styles.row,
        isFirst && { backgroundColor: mode.soft },
        !isLast && !isFirst && styles.rowDivider,
      ]}
    >
      <View style={[styles.rankBadge, { backgroundColor: rankColor }]}>
        {isFirst ? (
          <MaterialCommunityIcons name={mode.firstIcon} size={14} color={colors.white} />
        ) : (
          <Text style={styles.rankText}>{rank}</Text>
        )}
      </View>

      <View style={[styles.avatar, { backgroundColor: av.bg, borderColor: av.fg }]}>
        <Text style={[styles.avatarText, { color: av.fg }]}>{initials(person.name)}</Text>
      </View>

      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1}>
          {person.name}
        </Text>

        {!!person.project && (
          <View style={styles.projectRow}>
            <Ionicons name="business-outline" size={11} color={colors.textMuted} />
            <Text style={styles.project} numberOfLines={1}>
              {person.project}
            </Text>
          </View>
        )}

        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${score}%`, backgroundColor: mode.color }]} />
        </View>
      </View>

      <View style={styles.scoreWrap}>
        <Text style={[styles.score, { color: mode.color }]}>{score}</Text>
        <Text style={styles.scoreUnit}>%</Text>
      </View>
    </View>
  );
}

// =====================================================
// CARD
// One box: Top / Bottom toggle, then Safety / Quality / Time tabs
// =====================================================

export default function PerformersCard({
  title = 'Performers',
  subtitle,
  topData = {},
  bottomData = {},
  style,
}) {
  const [modeKey, setModeKey] = useState('top');
  const [tab, setTab] = useState('safety');

  const mode = MODES[modeKey];
  const source = modeKey === 'top' ? topData : bottomData;
  const people = (source[tab] ?? []).slice(0, MAX_PEOPLE);

  return (
    <View style={[styles.card, shadow, style]}>
      {/* Coloured top edge follows the selected mode */}
      <View style={[styles.topEdge, { backgroundColor: mode.color }]} />

      <View style={styles.inner}>
        {/* Title */}
        <View style={styles.titleRow}>
          <View style={[styles.titleIcon, { backgroundColor: mode.soft }]}>
            <MaterialCommunityIcons name={mode.icon} size={18} color={mode.color} />
          </View>

          <View style={styles.titleText}>
            <Text style={styles.title}>{title}</Text>
            {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
          </View>
        </View>

        {/* Top / Bottom toggle */}
        <View style={styles.modeSwitch}>
          {Object.entries(MODES).map(([key, m]) => {
            const active = key === modeKey;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.modeBtn, active && { backgroundColor: m.color }]}
                activeOpacity={0.8}
                onPress={() => setModeKey(key)}
              >
                <MaterialCommunityIcons
                  name={m.icon}
                  size={16}
                  color={active ? colors.white : m.color}
                />
                <Text style={[styles.modeText, { color: active ? colors.white : m.color }]}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Safety / Quality / Time */}
        <View style={styles.tabs}>
          {TABS.map((t) => {
            const active = t.key === tab;
            return (
              <TouchableOpacity
                key={t.key}
                style={[
                  styles.tab,
                  { borderColor: active ? t.color : colors.border },
                  active && { backgroundColor: t.bg },
                ]}
                activeOpacity={0.7}
                onPress={() => setTab(t.key)}
              >
                <MaterialCommunityIcons
                  name={t.icon}
                  size={15}
                  color={active ? t.color : colors.textMuted}
                />
                <Text style={[styles.tabText, { color: active ? t.color : colors.textSecondary }]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* List */}
        <View style={styles.list}>
          {people.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="people-outline" size={26} color={colors.textMuted} />
              <Text style={styles.emptyText}>No ratings for this month yet.</Text>
            </View>
          ) : (
            people.map((p, i) => (
              <PerformerRow
                key={p.id ?? `${p.name}-${i}`}
                person={p}
                rank={i + 1}
                mode={mode}
                isLast={i === people.length - 1}
              />
            ))
          )}
        </View>
      </View>
    </View>
  );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    marginHorizontal: 20,
    marginTop: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },

  topEdge: {
    height: 4,
  },

  inner: {
    padding: 16,
  },

  /* Title */
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  titleIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },

  titleText: {
    flex: 1,
  },

  title: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  subtitle: {
    fontSize: 11.5,
    color: colors.textSecondary,
    marginTop: 2,
  },

  /* Top / Bottom toggle */
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: colors.bg,
    borderRadius: 12,
    padding: 4,
    marginTop: 14,
  },

  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 9,
  },

  modeText: {
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 6,
  },

  /* Category tabs */
  tabs: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },

  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.5,
  },

  tabText: {
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },

  /* List */
  list: {
    marginTop: 8,
  },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
  },

  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderRadius: 0,
  },

  rankBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  rankText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.white,
  },

  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
    marginRight: 12,
  },

  avatarText: {
    fontSize: 13,
    fontWeight: '800',
  },

  rowBody: {
    flex: 1,
    marginRight: 12,
  },

  name: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  projectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },

  project: {
    fontSize: 11.5,
    color: colors.textSecondary,
    marginLeft: 4,
    flexShrink: 1,
  },

  barTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.border,
    marginTop: 7,
    overflow: 'hidden',
  },

  barFill: {
    height: '100%',
    borderRadius: 3,
  },

  scoreWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },

  score: {
    fontSize: 20,
    fontWeight: '800',
  },

  scoreUnit: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 3,
    marginLeft: 1,
  },

  /* Empty */
  empty: {
    alignItems: 'center',
    paddingVertical: 24,
  },

  emptyText: {
    fontSize: 12.5,
    color: colors.textSecondary,
    marginTop: 6,
  },
});