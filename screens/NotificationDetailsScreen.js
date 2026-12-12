import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';

import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Ionicons,
  Feather,
} from '@expo/vector-icons';

import { colors, shadow } from '../theme';

export default function NotificationDetailsScreen({
  route,
  navigation,
}) {
  // Keeps bottom content above the Android navigation bar / iOS home indicator
  const insets = useSafeAreaInsets();

  const notification =
    route?.params?.notification || {
      id: 'n1',
      type: 'urgent',
      icon: 'warning',
      iconColor: colors.red,
      iconBg: colors.redBg,
      accent: colors.red,
      title: 'Urgent Action Required',
      subtitle:
        'Safety rail replacement overdue',
      time: '10m ago',
      description:
        'Action #AC-2458 is now 2 days overdue and requires immediate attention.',
      primaryAction: 'Take Action',
      secondaryAction: 'Dismiss',
      primaryColor: colors.red,
    };

  const isUrgent =
    notification.type === 'urgent';

  const isReminder =
    notification.type === 'reminder';

  const isAssignment =
    notification.type === 'assignment';

  const getStatusText = () => {
    if (isUrgent) return 'URGENT';
    if (isReminder) return 'UPCOMING';
    if (isAssignment) return 'NEW ASSIGNMENT';

    return 'NOTIFICATION';
  };

  const getStatusColor = () => {
    if (isUrgent) return colors.red;
    if (isReminder) return colors.blue;
    if (isAssignment) return colors.green;

    return colors.blue;
  };

  const getStatusBackground = () => {
    if (isUrgent) return colors.redBg;
    if (isReminder) return colors.blueLight;
    if (isAssignment) return colors.greenBg;

    return colors.bg;
  };

  const handlePrimaryAction = () => {
    if (isUrgent) {
      // Navigate to your action/task screen here.
      console.log(
        'Take action:',
        notification.id
      );
      return;
    }

    if (isReminder) {
      console.log(
        'Open inspection:',
        notification.id
      );
      return;
    }

    if (isAssignment) {
      console.log(
        'Open assigned task:',
        notification.id
      );
    }
  };

  const handleSecondaryAction = () => {
    console.log(
      'Secondary action:',
      notification.id
    );
  };

  return (
    <SafeAreaView
      style={styles.safe}
      edges={['top', 'left', 'right']}
    >
      {/* =================================================
          HEADER
      ================================================= */}

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          activeOpacity={0.7}
        >
          <Ionicons
            name="chevron-back"
            size={24}
            color={colors.textPrimary}
          />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>
          Notification Details
        </Text>

        <TouchableOpacity
          style={styles.moreButton}
          activeOpacity={0.7}
        >
          <Feather
            name="more-vertical"
            size={21}
            color={colors.textPrimary}
          />
        </TouchableOpacity>
      </View>

      {/* =================================================
          CONTENT
      ================================================= */}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {/* =================================================
            STATUS CARD
        ================================================= */}

        <View
          style={[
            styles.statusCard,
            shadow,
            {
              backgroundColor:
                getStatusBackground(),
            },
          ]}
        >
          <View
            style={[
              styles.statusAccent,
              {
                backgroundColor:
                  getStatusColor(),
              },
            ]}
          />

          <View style={styles.statusCardContent}>
            <View style={styles.statusTopRow}>
              <View
                style={[
                  styles.largeIcon,
                  {
                    backgroundColor:
                      notification.iconBg,
                  },
                ]}
              >
                <Ionicons
                  name={notification.icon}
                  size={28}
                  color={notification.iconColor}
                />
              </View>

              <View style={styles.statusInfo}>
                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor:
                        getStatusColor(),
                    },
                  ]}
                >
                  <Text style={styles.statusBadgeText}>
                    {getStatusText()}
                  </Text>
                </View>

                <Text style={styles.notificationTitle}>
                  {notification.title}
                </Text>

                <Text style={styles.notificationSubtitle}>
                  {notification.subtitle}
                </Text>
              </View>
            </View>

            <View style={styles.timeRow}>
              <Ionicons
                name="time-outline"
                size={16}
                color={colors.textMuted}
              />

              <Text style={styles.timeText}>
                Received {notification.time}
              </Text>
            </View>
          </View>
        </View>

        {/* =================================================
            DESCRIPTION
        ================================================= */}

        <Text style={styles.sectionTitle}>
          DETAILS
        </Text>

        <View
          style={[
            styles.detailsCard,
            shadow,
          ]}
        >
          <Text style={styles.description}>
            {notification.description}
          </Text>
        </View>

        {/* =================================================
            REFERENCE INFORMATION
        ================================================= */}

        <Text style={styles.sectionTitle}>
          REFERENCE
        </Text>

        <View
          style={[
            styles.infoCard,
            shadow,
          ]}
        >
          <InfoRow
            icon="document-text-outline"
            label="Notification ID"
            value={notification.id}
          />

          <View style={styles.infoDivider} />

          <InfoRow
            icon="clipboard-outline"
            label="Action"
            value="AC-2458"
          />

          <View style={styles.infoDivider} />

          <InfoRow
            icon="business-outline"
            label="Site"
            value="Coastal Crown Residences"
          />

          <View style={styles.infoDivider} />

          <InfoRow
            icon="location-outline"
            label="Location"
            value="Building B, Floor 2"
          />
        </View>

        {/* =================================================
            TASK / ISSUE
        ================================================= */}

        <Text style={styles.sectionTitle}>
          {isUrgent
            ? 'ACTION REQUIRED'
            : isReminder
              ? 'SCHEDULE'
              : 'ASSIGNMENT'}
        </Text>

        <View
          style={[
            styles.actionInfoCard,
            shadow,
          ]}
        >
          <View style={styles.actionIconContainer}>
            <Ionicons
              name={
                isUrgent
                  ? 'alert-circle-outline'
                  : isReminder
                    ? 'calendar-outline'
                    : 'person-outline'
              }
              size={24}
              color={getStatusColor()}
            />
          </View>

          <View style={styles.actionInfo}>
            <Text style={styles.actionInfoTitle}>
              {isUrgent
                ? 'Safety rail replacement'
                : isReminder
                  ? 'Building B Inspection'
                  : 'Site Inspection Task'}
            </Text>

            <Text style={styles.actionInfoSubtitle}>
              {isUrgent
                ? 'Overdue by 2 days'
                : isReminder
                  ? 'Today at 2:00 PM'
                  : 'Assigned by Sarah Johnson'}
            </Text>
          </View>

          <Ionicons
            name="chevron-forward"
            size={20}
            color={colors.textMuted}
          />
        </View>

        {/* =================================================
            TIMELINE
        ================================================= */}

        <Text style={styles.sectionTitle}>
          ACTIVITY
        </Text>

        <View
          style={[
            styles.timelineCard,
            shadow,
          ]}
        >
          <TimelineItem
            icon="notifications-outline"
            title="Notification created"
            subtitle="System generated notification"
            time="10 min ago"
            color={getStatusColor()}
            first
          />

          <TimelineItem
            icon="alert-circle-outline"
            title={
              isUrgent
                ? 'Action became overdue'
                : 'Notification sent'
            }
            subtitle={
              isUrgent
                ? 'Immediate attention required'
                : 'Notification delivered successfully'
            }
            time={
              isUrgent
                ? '2 days ago'
                : '1 hour ago'
            }
            color={colors.textMuted}
          />

          <TimelineItem
            icon="checkmark-circle-outline"
            title="Awaiting your action"
            subtitle="Please review this notification"
            time="Now"
            color={colors.blue}
            last
          />
        </View>

        {/* =================================================
            BOTTOM SPACE
        ================================================= */}

        <View style={styles.bottomSpace} />
      </ScrollView>

      {/* =================================================
          BOTTOM ACTION BAR
      ================================================= */}

      <View style={[styles.bottomBar, { paddingBottom: 12 + insets.bottom }]}>
        {notification.secondaryAction ? (
          <TouchableOpacity
            style={styles.secondaryActionButton}
            onPress={handleSecondaryAction}
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryActionText}>
              {notification.secondaryAction}
            </Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={[
            styles.primaryActionButton,
            {
              backgroundColor:
                notification.primaryColor ||
                colors.blue,
              flex:
                notification.secondaryAction
                  ? 1
                  : undefined,
            },
          ]}
          onPress={handlePrimaryAction}
          activeOpacity={0.8}
        >
          <Ionicons
            name={
              isUrgent
                ? 'arrow-forward-circle-outline'
                : isReminder
                  ? 'calendar-outline'
                  : 'open-outline'
            }
            size={20}
            color={colors.white}
          />

          <Text style={styles.primaryActionText}>
            {notification.primaryAction}
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

// =====================================================
// INFO ROW
// =====================================================

function InfoRow({
  icon,
  label,
  value,
}) {
  return (
    <View style={styles.infoRow}>
      <View style={styles.infoIcon}>
        <Ionicons
          name={icon}
          size={19}
          color={colors.blue}
        />
      </View>

      <View style={styles.infoTextContainer}>
        <Text style={styles.infoLabel}>
          {label}
        </Text>

        <Text style={styles.infoValue}>
          {value}
        </Text>
      </View>
    </View>
  );
}

// =====================================================
// TIMELINE ITEM
// =====================================================

function TimelineItem({
  icon,
  title,
  subtitle,
  time,
  color,
  first,
  last,
}) {
  return (
    <View style={styles.timelineItem}>
      <View style={styles.timelineLeft}>
        {!first ? (
          <View style={styles.timelineLineTop} />
        ) : null}

        <View
          style={[
            styles.timelineIcon,
            {
              backgroundColor:
                color + '18',
              borderColor: color,
            },
          ]}
        >
          <Ionicons
            name={icon}
            size={16}
            color={color}
          />
        </View>

        {!last ? (
          <View style={styles.timelineLineBottom} />
        ) : null}
      </View>

      <View style={styles.timelineContent}>
        <View style={styles.timelineTitleRow}>
          <Text style={styles.timelineTitle}>
            {title}
          </Text>

          <Text style={styles.timelineTime}>
            {time}
          </Text>
        </View>

        <Text style={styles.timelineSubtitle}>
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },

  // ===================================================
  // HEADER
  // ===================================================

  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  backButton: {
    width: 40,
    height: 40,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },

  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    marginLeft: 4,
  },

  moreButton: {
    width: 40,
    height: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },

  // ===================================================
  // CONTENT
  // ===================================================

  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 20,
  },

  // ===================================================
  // STATUS CARD
  // ===================================================

  statusCard: {
    flexDirection: 'row',
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 22,
  },

  statusAccent: {
    width: 5,
  },

  statusCardContent: {
    flex: 1,
    padding: 17,
  },

  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },

  largeIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  statusInfo: {
    flex: 1,
    marginLeft: 14,
  },

  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    marginBottom: 7,
  },

  statusBadgeText: {
    color: colors.white,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },

  notificationTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
    lineHeight: 23,
  },

  notificationSubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 3,
    lineHeight: 18,
  },

  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 15,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },

  timeText: {
    fontSize: 12,
    color: colors.textMuted,
    marginLeft: 6,
    fontWeight: '600',
  },

  // ===================================================
  // SECTIONS
  // ===================================================

  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: 9,
    marginTop: 3,
  },

  // ===================================================
  // DETAILS
  // ===================================================

  detailsCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
  },

  description: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
  },

  // ===================================================
  // INFORMATION
  // ===================================================

  infoCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    paddingHorizontal: 16,
    marginBottom: 20,
  },

  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },

  infoIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.blueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },

  infoTextContainer: {
    flex: 1,
    marginLeft: 12,
  },

  infoLabel: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
    marginBottom: 3,
  },

  infoValue: {
    fontSize: 13.5,
    color: colors.textPrimary,
    fontWeight: '700',
  },

  infoDivider: {
    height: 1,
    backgroundColor: colors.border,
  },

  // ===================================================
  // ACTION INFORMATION
  // ===================================================

  actionInfoCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },

  actionIconContainer: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },

  actionInfo: {
    flex: 1,
    marginLeft: 12,
  },

  actionInfoTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  actionInfoSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
  },

  // ===================================================
  // TIMELINE
  // ===================================================

  timelineCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    paddingHorizontal: 15,
    paddingVertical: 8,
    marginBottom: 10,
  },

  timelineItem: {
    flexDirection: 'row',
    minHeight: 72,
  },

  timelineLeft: {
    width: 38,
    alignItems: 'center',
    position: 'relative',
  },

  timelineIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    backgroundColor: colors.white,
  },

  timelineLineTop: {
    position: 'absolute',
    width: 1.5,
    height: 20,
    backgroundColor: colors.border,
    top: 0,
  },

  timelineLineBottom: {
    position: 'absolute',
    width: 1.5,
    backgroundColor: colors.border,
    top: 32,
    bottom: 0,
  },

  timelineContent: {
    flex: 1,
    paddingLeft: 11,
    paddingBottom: 16,
  },

  timelineTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },

  timelineTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginRight: 8,
  },

  timelineTime: {
    fontSize: 10.5,
    color: colors.textMuted,
    fontWeight: '600',
  },

  timelineSubtitle: {
    fontSize: 11.5,
    color: colors.textSecondary,
    marginTop: 4,
    lineHeight: 17,
  },

  // ===================================================
  // BOTTOM
  // ===================================================

  bottomSpace: {
    height: 90,
  },

  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 10,
  },

  secondaryActionButton: {
    height: 50,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },

  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },

  primaryActionButton: {
    minWidth: 150,
    height: 50,
    paddingHorizontal: 18,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  primaryActionText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.white,
    marginLeft: 8,
  },
});