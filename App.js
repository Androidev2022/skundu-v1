import 'expo-blob';
import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { navigationRef } from './utils/api';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as SecureStore from 'expo-secure-store';

import {
  initNotifications,
  setupNotificationListeners,
  flushPendingNavigation,
} from './utils/notifications';

import LoginScreen from './screens/LoginScreen';
import DashboardScreen from './screens/DashboardScreen';
import MySitesScreen from './screens/MySitesScreen';
import SiteDetailScreen from './screens/SiteDetailScreen';
import DailyProgressReportScreen from './screens/DailyProgressReportScreen';
import DailyProgressReportScreenSubmit from './screens/DailyProgressReportScreenSubmit';
import NotificationsScreen from './screens/NotificationsScreen';
import ProfileScreen from './screens/ProfileScreen';
import AttendanceHistoryScreen from './screens/AttendanceHistoryScreen';
import MarkAttendanceScreen from './screens/MarkAttendanceScreen';
import AddNewMaterialShortageScreen from './screens/AddNewMaterialShortageScreen';
import SiteIssueReportScreen from './screens/SiteIssueReportScreen';
import MyTasksScreen from './screens/MyTasksScreen';
import TaskDetailsScreen from './screens/TaskDetailsScreen';
import DailyProgresReportMainScreen from './screens/DailyProgresReportMainScreen';
import AttachPhotoEvidenceScreen from './screens/AttachPhotoeVidenceScreen';
import NotificationDetailsScreen from './screens/NotificationDetailsScreen';
import ForgotPassword from './screens/ForgotPassword';
import ForgotPasswordRequestSubmitted from './screens/ForgotPasswordRequestSubmitted';
import DLR from './screens/DLR';
import DailySaftyChecklist from './screens/DailySaftyChecklist';
import GRNSubmission from './screens/GRNSubmission';
import IssueListScreen from './screens/IssueListScreen';
import AddIssueEvidence from './screens/AddIssueEvidence';
import IssueDetails from './screens/IssueDetails';
import IssueDetailsUpdate from './screens/IssueDetailsUpdate';
import MaterialShortageListingScreen from './screens/MaterialShortageListingScreen';
import MaterialShortageDetailsScreen from './screens/MaterialShortageDetailsScreen';
import UpdateMaterialShortageDetails from './screens/UpdateMaterialShortageDetails';
import WorkInspectionReports from './screens/WorkInspectionReports';
import CreateNewWorkInspectionReport from './screens/CreateNewWorkInspectionReport';
import ReviewWorkInspectionReport from './screens/ReviewWorkInspectionReport';
import WorkInspectionReportDetails from './screens/WorkInspectionReportDetails';
import WorkInspectionReportSubmittedSuccessfully from './screens/WorkInspectionReportSubmittedSuccessfully';
import SaftyScreenStatus from './screens/SaftyScreenStatus';
import SaftyScreenSelectUnit from './screens/SaftyScreenSelectUnit';
import SaftyScreenProgressStep from './screens/SaftyScreenProgressStep';
import CreateTask from './screens/CreateTask';
import ProjectsFIrstTime from './screens/ProjectsFIrstTime';
import DashboardPC from './screens/DashboardPC';
import DashboardPMO from './screens/DashboardPMO';
import AuditList from './screens/AuditList';
import CreateSaftyAudit from './screens/CreateSaftyAudit';
import AuditDetails from './screens/AuditDetails';
import DPRList from './screens/DPRList';
import DPRDetail from './screens/DPRDetail';
import SaftyScreenStatusList from './screens/SaftyScreenStatusList';
import SaftyScreenDetails from './screens/SaftyScreenDetails';
import DLRList from './screens/DLRList';
import SafetyChecklistListPage from './screens/SafetyChecklistListPage';
import DailySafetyCheckListDetails from './screens/DailySafetyCheckListDetails';
import TowerListAndDetails from './screens/TowerListAndDetails';
import { ensureDefaultProject } from './utils/projectHelper';

const Stack = createNativeStackNavigator();

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [initialRoute, setInitialRoute] = useState('Login');
  const [savedUser, setSavedUser] = useState(null);

  // ── Notifications: permission, token registration, tap routing ────────────
  // Registers on every launch (skipped until logged in); taps are routed by
  // data.type in utils/notifications.js.
  useEffect(() => {
    initNotifications();
    const unsubscribe = setupNotificationListeners();
    return unsubscribe;
  }, []);

  // ── On mount: check if a token is already stored ──────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const token = await SecureStore.getItemAsync('auth_token');
        if (token) {
          // Token exists — restore the user object so Dashboard can personalise UI
          const raw = await SecureStore.getItemAsync('auth_user');
          const user = raw ? JSON.parse(raw) : null;
          setSavedUser(user);

          // Logged in from before default projects existed: pick one now
          await ensureDefaultProject();

          const primaryRole = (user?.roles?.[0] ?? '').toLowerCase().trim();
          if (primaryRole === 'pmo' || primaryRole === 'pmo_head' || primaryRole === 'pmo-head') {
            setInitialRoute('DashboardPMO');
          } else if (primaryRole === 'pc' || primaryRole === 'project_coordinator') {
            setInitialRoute('DashboardPC');
          } else {
            setInitialRoute('Dashboard');
          }
        }
      } catch (_) {
        // If anything goes wrong just fall through to Login
      } finally {
        setIsReady(true);
      }
    })();
  }, []);

  // ── Loading splash while we read SecureStore ──────────────────────────────
  if (!isReady) {
    return (
      <View style={splash.container}>
        <ActivityIndicator size="large" color="#1B3F7E" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer ref={navigationRef} onReady={flushPendingNavigation}>
        <StatusBar style="dark" backgroundColor="#FFFFFF" translucent={false} />
        <Stack.Navigator
          initialRouteName={initialRoute}
          screenOptions={{ headerShown: false }}
        >
          <Stack.Screen name="Login" component={LoginScreen} />
          <Stack.Screen name="Dashboard" component={DashboardScreen} initialParams={savedUser ? { user: savedUser } : undefined} />
          <Stack.Screen name="DashboardPC" component={DashboardPC} initialParams={savedUser ? { user: savedUser } : undefined} />
          <Stack.Screen name="DashboardPMO" component={DashboardPMO} initialParams={savedUser ? { user: savedUser } : undefined} />

          {/* Top box: assigned sites list */}
          <Stack.Screen name="MySites" component={MySitesScreen} />

          {/* Middle box (left/overview part): opens when a site row is tapped */}
          <Stack.Screen name="SiteDetail" component={SiteDetailScreen} />

          {/* Opens when the "Daily Progress Report" row is tapped in Site Detail */}
          <Stack.Screen name="DailyProgressReport" component={DailyProgressReportScreen} />
          {/* Opens when the "Daily Progress Report" row is tapped in Site Detail */}
          <Stack.Screen name="DailyProgressReportSubmit" component={DailyProgressReportScreenSubmit} />

          {/* Opens from the bottom tab bar's Notifications button on any screen */}
          <Stack.Screen name="Notifications" component={NotificationsScreen} />

          {/* Opens from the bottom tab bar's Profile button on any screen */}
          <Stack.Screen name="Profile" component={ProfileScreen} />

          {/* Attendance History for a site */}
          <Stack.Screen name="AttendanceHistory" component={AttendanceHistoryScreen} />

          {/* Mark Attendance for a site */}
          <Stack.Screen name="MarkAttendance" component={MarkAttendanceScreen} />

          {/* AddNewMaterialShortageScreen for a site */}
          <Stack.Screen name="AddNewMaterialShortageScreen" component={AddNewMaterialShortageScreen} />

          {/* SiteIssueReportScreen  for a site */}
          <Stack.Screen name="SiteIssueReport" component={SiteIssueReportScreen} />

          {/* SiteIssueListScreen  for a site */}
          <Stack.Screen name="IssueListScreen" component={IssueListScreen} />

          {/* MyTasks  for a site */}
          <Stack.Screen name="MyTasks" component={MyTasksScreen} />

          <Stack.Screen name="TaskDetails" component={TaskDetailsScreen} />

          <Stack.Screen name="DailyProgresReportMain" component={DailyProgresReportMainScreen} />

          <Stack.Screen name="AttachPhotoeVidence" component={AttachPhotoEvidenceScreen} />

          <Stack.Screen name="NotificationDetailsScreen" component={NotificationDetailsScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPassword} />
          <Stack.Screen name="ForgotPasswordRequestSubmitted" component={ForgotPasswordRequestSubmitted} />

          <Stack.Screen name="DLR" component={DLR} />
          <Stack.Screen name="DailySaftyChecklist" component={DailySaftyChecklist} />
          <Stack.Screen name="GRNSubmission" component={GRNSubmission} />
          <Stack.Screen name="AddIssueEvidence" component={AddIssueEvidence} />
          <Stack.Screen name="IssueDetails" component={IssueDetails} />
          <Stack.Screen name="IssueDetailsUpdate" component={IssueDetailsUpdate} />
          <Stack.Screen name="MaterialShortageListingScreen" component={MaterialShortageListingScreen} />
          <Stack.Screen name="MaterialShortageDetailsScreen" component={MaterialShortageDetailsScreen} options={{ headerShown: false }} />
          <Stack.Screen name="UpdateMaterialShortageDetails" component={UpdateMaterialShortageDetails} options={{ headerShown: false }} />
          <Stack.Screen name="WorkInspectionReports" component={WorkInspectionReports} />
          <Stack.Screen name="CreateNewWorkInspectionReport" component={CreateNewWorkInspectionReport} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="ReviewWorkInspectionReport" component={ReviewWorkInspectionReport} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="WorkInspectionReportDetails" component={WorkInspectionReportDetails} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen
            name="WorkInspectionReportSubmittedSuccessfully"
            component={WorkInspectionReportSubmittedSuccessfully}
            options={{ animation: 'fade', gestureEnabled: false }}
          />
          <Stack.Screen name="SaftyScreenStatus" component={SaftyScreenStatus} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="SaftyScreenSelectUnit" component={SaftyScreenSelectUnit} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="SaftyScreenProgressStep" component={SaftyScreenProgressStep} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="CreateTask" component={CreateTask} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="ProjectsFIrstTime" component={ProjectsFIrstTime} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="AuditList" component={AuditList} options={{ headerShown: false }} />

          <Stack.Screen name="CreateSafetyAudit" component={CreateSaftyAudit} options={{ headerShown: false }} />

          <Stack.Screen name="AuditDetail" component={AuditDetails} options={{ headerShown: false }} />
          <Stack.Screen name="DPRList" component={DPRList} />
          <Stack.Screen name="DPRDetail" component={DPRDetail} options={{ animation: 'slide_from_right' }} />
          <Stack.Screen name="SaftyScreenStatusList" component={SaftyScreenStatusList} />
          <Stack.Screen name="SaftyScreenDetails" component={SaftyScreenDetails} />

          <Stack.Screen name="DLRList" component={DLRList} />

          <Stack.Screen name="SafetyChecklistListPage" component={SafetyChecklistListPage} />

          <Stack.Screen name="DailySafetyCheckListDetails" component={DailySafetyCheckListDetails} />
          {/* Tower list + coordinator / incharge contacts */}
          <Stack.Screen
            name="TowerListAndDetails"
            component={TowerListAndDetails}
            options={{ animation: 'slide_from_right' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const splash = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
});