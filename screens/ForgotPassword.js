import React, { useState } from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    StyleSheet,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Alert,
    ActivityIndicator,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

import { BASE_URL } from '../config';

export default function ForgotPassword({ navigation, route }) {
    // If LoginScreen passes an email along, pre-fill it.
    const [email, setEmail] = useState(route?.params?.email ?? '');
    const [employeeCode, setEmployeeCode] = useState('');
    const [focusedField, setFocusedField] = useState(null);
    const [loading, setLoading] = useState(false);

    const goToLogin = () => {
        if (navigation.canGoBack()) {
            navigation.goBack();
        } else {
            navigation.replace('Login');
        }
    };

    const handleSubmit = async () => {
        const emailValue = email.trim();
        const empCodeValue = employeeCode.trim();

        if (!emailValue) {
            Alert.alert('Required', 'Please enter your registered email address.');
            return;
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(emailValue)) {
            Alert.alert('Invalid Email', 'Please enter a valid email address.');
            return;
        }

        if (!empCodeValue) {
            Alert.alert('Required', 'Please enter your employee code.');
            return;
        }

        setLoading(true);

        try {
            const response = await fetch(`${BASE_URL}/api/auth/forgot-password`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Accept: 'application/json',
                },
                body: JSON.stringify({
                    email: emailValue,
                    employee_code: empCodeValue,
                }),
            });

            const json = await response.json().catch(() => null);

            if (!response.ok) {
                if (response.status === 429) {
                    Alert.alert(
                        'Limit Exceeded',
                        json?.message || 'Too many requests. Please try again later.'
                    );
                    return;
                }

                if (response.status === 422 && json?.errors) {
                    const errorMessages = Object.values(json.errors).flat().join('\n');
                    Alert.alert('Validation Error', errorMessages || json.message || 'Please check the details entered.');
                    return;
                }

                Alert.alert(
                    'Request Failed',
                    json?.message || `Unable to process request (Status ${response.status}). Please verify your email and employee code.`
                );
                return;
            }

            // Go to the confirmation screen.
            navigation.replace('ForgotPasswordRequestSubmitted');
        } catch (error) {
            console.warn('[ForgotPassword] API Error:', error);
            Alert.alert(
                'Network Error',
                'Unable to reach the server. Please check your internet connection and try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe}>
            <KeyboardAvoidingView
                style={styles.keyboardContainer}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    {/* BACK BUTTON */}
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={goToLogin}
                        activeOpacity={0.6}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                        <Ionicons
                            name="chevron-back"
                            size={26}
                            color={colors.textPrimary}
                        />
                    </TouchableOpacity>

                    {/* HEADING */}
                    <Text style={styles.title}>Forgot Password</Text>
                    <Text style={styles.subtitle}>
                        Enter your registered email and employee code. We will notify the
                        administrator to reset your password.
                    </Text>

                    {/* EMAIL INPUT */}
                    <View style={styles.fieldBlock}>
                        <Text style={styles.label}>Email Address</Text>
                        <View
                            style={[
                                styles.inputWrapper,
                                focusedField === 'email' && styles.inputWrapperFocused,
                            ]}
                        >
                            <Ionicons
                                name="mail-outline"
                                size={20}
                                color={focusedField === 'email' ? colors.blue : colors.textMuted}
                                style={styles.inputIcon}
                            />
                            <TextInput
                                style={styles.input}
                                placeholder="Enter your registered email"
                                placeholderTextColor={colors.textMuted}
                                value={email}
                                onChangeText={setEmail}
                                onFocus={() => setFocusedField('email')}
                                onBlur={() => setFocusedField(null)}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="email-address"
                                returnKeyType="next"
                                editable={!loading}
                            />
                        </View>
                    </View>

                    {/* EMPLOYEE CODE INPUT */}
                    <View style={[styles.fieldBlock, { marginTop: 16 }]}>
                        <Text style={styles.label}>Employee Code</Text>
                        <View
                            style={[
                                styles.inputWrapper,
                                focusedField === 'employeeCode' && styles.inputWrapperFocused,
                            ]}
                        >
                            <Ionicons
                                name="card-outline"
                                size={20}
                                color={focusedField === 'employeeCode' ? colors.blue : colors.textMuted}
                                style={styles.inputIcon}
                            />
                            <TextInput
                                style={styles.input}
                                placeholder="Enter your employee code (e.g. EMP-101)"
                                placeholderTextColor={colors.textMuted}
                                value={employeeCode}
                                onChangeText={setEmployeeCode}
                                onFocus={() => setFocusedField('employeeCode')}
                                onBlur={() => setFocusedField(null)}
                                autoCapitalize="characters"
                                autoCorrect={false}
                                returnKeyType="send"
                                onSubmitEditing={handleSubmit}
                                editable={!loading}
                            />
                        </View>
                    </View>

                    {/* SUBMIT BUTTON */}
                    <TouchableOpacity
                        style={[styles.submitButton, loading && styles.submitButtonDisabled]}
                        onPress={handleSubmit}
                        activeOpacity={0.8}
                        disabled={loading}
                    >
                        {loading ? (
                            <ActivityIndicator size="small" color={colors.white} />
                        ) : (
                            <Text style={styles.submitText}>Submit Request</Text>
                        )}
                    </TouchableOpacity>

                    {/* BACK TO LOGIN */}
                    <TouchableOpacity
                        style={styles.loginLinkWrapper}
                        onPress={goToLogin}
                        activeOpacity={0.6}
                        disabled={loading}
                    >
                        <Text style={styles.loginLinkText}>Back to Login</Text>
                    </TouchableOpacity>
                </ScrollView>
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
        backgroundColor: colors.white,
    },

    keyboardContainer: {
        flex: 1,
    },

    scrollContent: {
        flexGrow: 1,
        paddingHorizontal: 24,
        paddingTop: 8,
        paddingBottom: 32,
    },

    backButton: {
        width: 34,
        height: 34,
        justifyContent: 'center',
        marginLeft: -6,
        marginBottom: 28,
    },

    title: {
        fontSize: 26,
        fontWeight: '800',
        color: colors.textPrimary,
        marginBottom: 12,
    },

    subtitle: {
        fontSize: 14,
        lineHeight: 22,
        color: colors.textSecondary,
        marginBottom: 32,
    },

    fieldBlock: {
        marginBottom: 4,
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

    inputWrapperFocused: {
        borderColor: colors.blue,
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

    submitButton: {
        height: 54,
        borderRadius: 12,
        backgroundColor: colors.blue,
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 36,

        shadowColor: colors.blue,
        shadowOffset: {
            width: 0,
            height: 6,
        },
        shadowOpacity: 0.25,
        shadowRadius: 10,

        elevation: 4,
    },

    submitButtonDisabled: {
        opacity: 0.7,
    },

    submitText: {
        color: colors.white,
        fontSize: 16,
        fontWeight: '700',
    },

    loginLinkWrapper: {
        alignSelf: 'center',
        paddingVertical: 16,
        marginTop: 8,
    },

    loginLinkText: {
        fontSize: 15,
        fontWeight: '600',
        color: colors.blue,
    },
});