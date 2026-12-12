import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  StyleSheet,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Alert,
  ActivityIndicator,
  Image,
  useWindowDimensions,
} from 'react-native';

import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Svg, { Path, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { colors } from '../theme';
import { initNotifications } from '../utils/notifications';
import { ensureDefaultProject } from '../utils/projectHelper';

// =====================================================
// API CONFIG
// =====================================================
import { BASE_URL } from '../config';

// =====================================================
// GRADIENT DIVIDER LINE
// Fades from transparent at the outer end to white next
// to the "&", so the two lines glow toward the centre.
// =====================================================

const LINE_WIDTH = 90;
const LINE_HEIGHT = 1;

function GradientLine({ direction = 'left' }) {
  const id = `footerLine_${direction}`;
  const fadeFromLeft = direction === 'left';

  return (
    <Svg width={LINE_WIDTH} height={LINE_HEIGHT}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop
            offset="0"
            stopColor="#FFFFFF"
            stopOpacity={fadeFromLeft ? 0 : 0.9}
          />
          <Stop offset="0.5" stopColor="#A9CDF9" stopOpacity="0.6" />
          <Stop
            offset="1"
            stopColor="#FFFFFF"
            stopOpacity={fadeFromLeft ? 0.9 : 0}
          />
        </LinearGradient>
      </Defs>
      <Rect
        x="0"
        y="0"
        width={LINE_WIDTH}
        height={LINE_HEIGHT}
        fill={`url(#${id})`}
      />
    </Svg>
  );
}

export default function LoginScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  // Small phones (iPhone SE, compact Androids) get tighter spacing
  // so the whole screen fits without scrolling.
  const compact = height < 740;

  // =====================================================
  // LOGIN STATE
  // =====================================================

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const passwordRef = useRef(null);

  // =====================================================
  // KEYBOARD VISIBILITY
  // Hide the footer (and the logo on small screens) while
  // typing so the form stays visible without scrolling.
  // =====================================================

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false)
    );

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // =====================================================
  // SIGN IN
  // =====================================================

  const handleSignIn = async () => {
    if (!identifier.trim()) {
      Alert.alert('Required', 'Please enter your mobile number or email.');
      return;
    }

    if (!password.trim()) {
      Alert.alert('Required', 'Please enter your password.');
      return;
    }

    Keyboard.dismiss();
    setIsLoading(true);

    try {
      const response = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          email: identifier.trim(),
          password: password,
          device_name: `${Platform.OS}-mobile-app`,
        }),
      });

      const json = await response.json();

      // Handle HTTP-level errors (401, 422, 500, etc.)
      if (!response.ok || !json?.success) {
        const message =
          json?.message ||
          (json?.errors
            ? Object.values(json.errors).flat().join('\n')
            : 'Login failed. Please check your credentials.');
        Alert.alert('Login Failed', message);
        return;
      }

      // ── API response shape ──────────────────────────────
      // {
      //   success: true,
      //   message: "Signed in successfully.",
      //   data: {
      //     token: "60|AMrx...",
      //     token_type: "Bearer",
      //     user: { id, name, email, roles, permissions, ... }
      //   }
      // }
      const { token, token_type, user } = json.data;

      // Persist token and user profile (SecureStore is pre-bundled in Expo Go)
      await SecureStore.setItemAsync('auth_token', token);
      await SecureStore.setItemAsync('token_type', token_type ?? 'Bearer');
      await SecureStore.setItemAsync('auth_user', JSON.stringify(user));

      const primaryRole = (user?.roles?.[0] ?? '').toLowerCase().trim();
      console.log('Login successful:', user?.name, '| Role:', primaryRole);
      // Select the user's first project by default so every screen has one
      const defaultProject = await ensureDefaultProject();
      console.log('Default project:', defaultProject?.name ?? 'none');
      // Notifications must never block sign-in. If setup fails (e.g. the
      // Android notification channel can't be created), log it and move on.
      try {
        await initNotifications({ showToken: true }); // TEMP: shows FCM token popup for testing
      } catch (notifError) {
        console.warn('Notification setup failed:', notifError?.message ?? notifError);
      }
      // Route to the correct dashboard based on the user's primary role
      if (primaryRole === 'pmo_head' || primaryRole === 'pmo' || primaryRole === 'pmo-head') {
        navigation.replace('DashboardPMO', { user });
      } else if (primaryRole === 'pc' || primaryRole === 'project_coordinator') {
        // "pc" or "project_coordinator" → Project Coordinator dashboard
        navigation.replace('DashboardPC', { user });
      } else {
        // Roles: "site_incharge", "site_engineer", "si"  →  base Dashboard
        navigation.replace('Dashboard', { user });
      }

    } catch (error) {
      console.error('Login error:', error);
      Alert.alert(
        'Login Error',
        error?.message || 'Something went wrong. Please try again.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  // =====================================================
  // OPEN FORGOT PASSWORD SCREEN
  // =====================================================

  const openForgotPassword = () => {
    // If the login field already holds an email,
    // carry it over to the Forgot Password screen.
    navigation.navigate('ForgotPassword', {
      email: identifier.includes('@') ? identifier.trim() : '',
    });
  };

  // =====================================================
  // UI
  // =====================================================

  const showLogo = !(compact && keyboardVisible);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={styles.screen}>
            <View style={styles.content}>
              {/* =================================================
                  LOGO
              ================================================= */}

              {showLogo && (
                <View
                  style={[
                    styles.logoBlock,
                    compact && { marginTop: 16, marginBottom: 0 },
                  ]}
                >
                  <Image
                    source={require('../assets/logo.png')}
                    style={[
                      styles.logoImage,
                      compact && { width: 220, height: 62 },
                    ]}
                    resizeMode="contain"
                  />
                </View>
              )}

              {/* =================================================
                  WELCOME
              ================================================= */}

              <View
                style={[
                  styles.welcomeBlock,
                  compact && { marginTop: 20, marginBottom: 14 },
                  !showLogo && { marginTop: 12 },
                ]}
              >
                <Text style={[styles.welcomeTitle, compact && { fontSize: 22 }]}>
                  Welcome back
                </Text>

                <Text style={styles.welcomeSubtitle}>
                  Sign in to continue to your site operations.
                </Text>
              </View>

              {/* =================================================
                  MOBILE / EMAIL
              ================================================= */}

              <View style={[styles.fieldBlock, compact && { marginBottom: 12 }]}>
                <Text style={styles.label}>Email</Text>

                <View style={[styles.inputWrapper, compact && { height: 48 }]}>
                  <Ionicons
                    name="person-outline"
                    size={20}
                    color={colors.textMuted}
                    style={styles.inputIcon}
                  />

                  <TextInput
                    style={styles.input}
                    placeholder="Enter mobile number or email"
                    placeholderTextColor={colors.textMuted}
                    value={identifier}
                    onChangeText={setIdentifier}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    onSubmitEditing={() => passwordRef.current?.focus()}
                  />
                </View>
              </View>

              {/* =================================================
                  PASSWORD
              ================================================= */}

              <View style={[styles.fieldBlock, compact && { marginBottom: 12 }]}>
                <Text style={styles.label}>Password</Text>

                <View style={[styles.inputWrapper, compact && { height: 48 }]}>
                  <Ionicons
                    name="lock-closed-outline"
                    size={20}
                    color={colors.textMuted}
                    style={styles.inputIcon}
                  />

                  <TextInput
                    ref={passwordRef}
                    style={styles.input}
                    placeholder="Enter password"
                    placeholderTextColor={colors.textMuted}
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={handleSignIn}
                  />

                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    activeOpacity={0.7}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* =================================================
                  FORGOT PASSWORD  ->  ForgotPassword.js
              ================================================= */}

              <TouchableOpacity
                style={[styles.forgotWrapper, compact && { marginBottom: 14 }]}
                onPress={openForgotPassword}
                activeOpacity={0.6}
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </TouchableOpacity>

              {/* =================================================
                  SIGN IN
              ================================================= */}

              <TouchableOpacity
                style={[
                  styles.signInButton,
                  compact && { height: 50 },
                  isLoading && styles.signInButtonDisabled,
                ]}
                onPress={handleSignIn}
                activeOpacity={0.8}
                disabled={isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.signInText}>Sign In</Text>
                )}
              </TouchableOpacity>

              {/* =================================================
                  SECURITY
              ================================================= */}

              {!keyboardVisible && (
                <View style={[styles.secureRow, compact && { marginTop: 18 }]}>
                  <Ionicons
                    name="shield-checkmark"
                    size={18}
                    color={colors.navy}
                  />

                  <Text style={styles.secureText}>
                    Secured with enterprise grade security
                  </Text>
                </View>
              )}
            </View>

            {/* Pushes the footer to the bottom of the screen */}
            <View style={styles.flexSpacer} />

            {/* =================================================
                FOOTER (hidden while the keyboard is open)
            ================================================= */}

            {!keyboardVisible && (
              <View
                style={[
                  styles.footer,
                  {
                    // Preferred height; shrinks toward minHeight when the
                    // screen is short so the footer text never gets cut off.
                    height: (compact ? 170 : 210) + insets.bottom,
                    minHeight: 110 + insets.bottom,
                    paddingBottom: 10 + insets.bottom,
                  },
                ]}
              >
                {/* Wave background */}
                <Svg
                  style={StyleSheet.absoluteFill}
                  viewBox="0 0 413 260"
                  preserveAspectRatio="none"
                >
                  <Defs>
                    {/* Light top ribbon */}
                    <LinearGradient id="waveLight" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#C6DEFB" />
                      <Stop offset="0.25" stopColor="#A9CDF9" />
                      <Stop offset="0.5" stopColor="#7DB4F5" />
                    </LinearGradient>

                    {/* Vivid blue middle ribbon */}
                    <LinearGradient id="waveMid" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#4C90EE" />
                      <Stop offset="0.45" stopColor="#1F6ADB" />
                      <Stop offset="0.7" stopColor="#0A62DA" />
                      <Stop offset="1" stopColor="#3FB0FA" />
                    </LinearGradient>

                    {/* Navy body: brighter on the right */}
                    <LinearGradient id="waveNavy" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#022670" />
                      <Stop offset="0.6" stopColor="#012C7C" />
                      <Stop offset="1" stopColor="#013F9C" />
                    </LinearGradient>

                    {/* Darkens the navy toward the bottom */}
                    <LinearGradient id="waveShade" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor="#000A30" stopOpacity="0" />
                      <Stop offset="1" stopColor="#000A30" stopOpacity="0.45" />
                    </LinearGradient>
                  </Defs>

                  {/* Light ribbon */}
                  <Path
                    d="M0,22 C40,8 90,6 130,22 C180,40 230,52 290,38 C340,26 380,4 413,0 L413,260 L0,260 Z"
                    fill="url(#waveLight)"
                  />

                  {/* Middle ribbon */}
                  <Path
                    d="M0,40 C30,30 80,22 125,27 C175,34 220,58 280,60 C330,62 375,45 413,26 L413,260 L0,260 Z"
                    fill="url(#waveMid)"
                  />

                  {/* Navy body */}
                  <Path
                    d="M0,50 C40,52 70,42 110,40 C160,38 200,50 250,62 C290,71 330,72 360,64 C385,57 400,52 413,46 L413,260 L0,260 Z"
                    fill="url(#waveNavy)"
                  />
                  <Path
                    d="M0,50 C40,52 70,42 110,40 C160,38 200,50 250,62 C290,71 330,72 360,64 C385,57 400,52 413,46 L413,260 L0,260 Z"
                    fill="url(#waveShade)"
                  />
                </Svg>

                <Text style={styles.footerTitle}>Enterprise Project</Text>

                <View style={styles.footerDividerRow}>
                  <GradientLine direction="left" />
                  <Text style={styles.footerAmpersand}>&amp;</Text>
                  <GradientLine direction="right" />
                </View>

                <Text style={styles.footerTitle}>Operations Management</Text>

                <Text style={styles.footerVersion}>Version 1.0.0</Text>
              </View>
            )}
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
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

  keyboardContainer: {
    flex: 1,
  },

  // Fixed, non-scrolling screen: content on top, footer at the bottom
  screen: {
    flex: 1,
  },

  content: {
    paddingHorizontal: 24,
    // The form keeps its size; the footer is what shrinks on short screens
    flexShrink: 0,
  },

  // ===================================================
  // LOGO
  // ===================================================
  logoImage: {
    width: 280,
    height: 79,
  },
  logoBlock: {
    alignItems: 'center',
    marginTop: 32,
    marginBottom: 8,
  },

  // ===================================================
  // WELCOME
  // ===================================================

  welcomeBlock: {
    marginTop: 36,
    marginBottom: 20,
  },

  welcomeTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.textPrimary,
  },

  welcomeSubtitle: {
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 6,
    lineHeight: 20,
  },

  // ===================================================
  // FORM
  // ===================================================

  fieldBlock: {
    marginBottom: 16,
  },

  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 8,
  },

  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
    backgroundColor: colors.white,
  },

  inputIcon: {
    marginRight: 10,
  },

  input: {
    flex: 1,
    fontSize: 15,
    color: colors.textPrimary,
    paddingVertical: 0,
  },

  // ===================================================
  // FORGOT PASSWORD
  // ===================================================

  forgotWrapper: {
    alignSelf: 'flex-end',
    marginBottom: 20,
    paddingVertical: 5,
    paddingHorizontal: 3,
  },

  forgotText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.blue,
  },

  // ===================================================
  // SIGN IN
  // ===================================================

  signInButton: {
    backgroundColor: colors.blue,
    borderRadius: 12,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',

    shadowColor: colors.blue,
    shadowOffset: {
      width: 0,
      height: 6,
    },
    shadowOpacity: 0.25,
    shadowRadius: 10,

    elevation: 4,
  },

  signInButtonDisabled: {
    opacity: 0.7,
  },

  signInText: {
    color: colors.white,
    fontSize: 16,
    fontWeight: '700',
  },

  // ===================================================
  // SECURITY
  // ===================================================

  secureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
  },

  secureText: {
    marginLeft: 8,
    fontSize: 13,
    color: colors.textSecondary,
  },

  flexSpacer: {
    flexGrow: 1,
    flexShrink: 0,
    minHeight: 8,
  },

  // ===================================================
  // FOOTER
  // ===================================================

  footer: {
    alignItems: 'center',
    // Text sits at the bottom; the wave fills whatever space is above it
    justifyContent: 'flex-end',
    flexShrink: 1,
    overflow: 'hidden',
  },

  footerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.white,
    textAlign: 'center',
    letterSpacing: 0.3,
  },

  footerDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 2,
  },

  footerAmpersand: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.white,
    marginHorizontal: 10,
  },

  footerVersion: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 4,
  },
});