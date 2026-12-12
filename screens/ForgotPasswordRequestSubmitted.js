import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

export default function ForgotPasswordRequstSubmited({ navigation }) {
  const goToLogin = () => {
    // Reset the stack so the back gesture can't return
    // to the Forgot Password form after submitting.
    navigation.reset({
      index: 0,
      routes: [{ name: 'Login' }],
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* =================================================
            ICON
        ================================================= */}

        <View style={styles.iconCircle}>
          <Ionicons
            name="mail-outline"
            size={62}
            color={colors.blue}
          />

          <View style={styles.checkBadge}>
            <Ionicons
              name="checkmark"
              size={18}
              color={colors.white}
            />
          </View>
        </View>

        {/* =================================================
            HEADING
        ================================================= */}

        <Text style={styles.title}>Request Submitted</Text>

        <Text style={styles.message}>
          Your request has been submitted successfully. The
          administrator will reset your password manually.
        </Text>

        <Text style={styles.message}>
          New or reset password will be sent to your registered
          email address.
        </Text>

        {/* =================================================
            BACK TO LOGIN
        ================================================= */}

        <TouchableOpacity
          style={styles.loginButton}
          onPress={goToLogin}
          activeOpacity={0.7}
        >
          <Text style={styles.loginButtonText}>Back to Login</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

// =====================================================
// STYLES
// =====================================================

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.white,
  },

  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },

  // ===================================================
  // ICON
  // ===================================================

  iconCircle: {
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 32,
  },

  checkBadge: {
    position: 'absolute',
    right: 16,
    bottom: 22,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#22A559',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: colors.white,
  },

  // ===================================================
  // TEXT
  // ===================================================

  title: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: 16,
  },

  message: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 18,
    maxWidth: 300,
  },

  // ===================================================
  // BACK TO LOGIN
  // ===================================================

  loginButton: {
    height: 52,
    width: '100%',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.blue,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },

  loginButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.blue,
  },
});