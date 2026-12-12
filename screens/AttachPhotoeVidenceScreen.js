import React, { useRef, useState } from 'react';
import {
    View,
    Text,
    Image,
    TouchableOpacity,
    StyleSheet,
    StatusBar,
    ActivityIndicator,
    useWindowDimensions,
} from 'react-native';
import { Ionicons, Feather } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
// ---------------------------------------------------------------------------
// NOTE ON SETUP
//   npx create-expo-app MyApp
//   cd MyApp && npx expo install @expo/vector-icons react-native-safe-area-context expo-camera
//
// Android permission (Expo config plugin adds this automatically, but if
// you're on a bare RN project add to android/app/src/main/AndroidManifest.xml):
//   <uses-permission android:name="android.permission.CAMERA" />
//
// app.json / app.config.js also needs the expo-camera plugin so the
// permission prompt text is set:
//   {
//     "expo": {
//       "plugins": [
//         ["expo-camera", { "cameraPermission": "Allow $(PRODUCT_NAME) to access your camera to attach photo evidence." }]
//       ]
//     }
//   }
//
// Wrap your app root once in <SafeAreaProvider>:
//   import { SafeAreaProvider } from 'react-native-safe-area-context';
//   export default function App() {
//     return (
//       <SafeAreaProvider>
//         <AttachPhotoEvidenceScreen />
//       </SafeAreaProvider>
//     );
//   }
// ---------------------------------------------------------------------------

const COLORS = {
    dark: '#1C2430',
    darkText: '#12203F',
    textSecondary: '#6B7280',
    border: '#E5E7EB',
    bg: '#FFFFFF',
    greyBg: '#F1F2F4',
    green: '#22C55E',
    card: '#FFFFFF',
};

const TOTAL_STEPS = 3;
const CURRENT_STEP = 3;

export default function AttachPhotoEvidenceScreen({ navigation }) {
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const isTablet = width >= 700;
    const contentMaxWidth = isTablet ? 480 : undefined;

    const [permission, requestPermission] = useCameraPermissions();
    const cameraRef = useRef(null);

    // 'live' -> showing the camera feed, ready to capture
    // 'captured' -> showing the just-taken photo, waiting to retake or attach
    const [mode, setMode] = useState('live');
    const [capturedUri, setCapturedUri] = useState(null);
    const [photos, setPhotos] = useState([]);
    const [isCapturing, setIsCapturing] = useState(false);

    const handleCapture = async () => {
        if (mode === 'live') {
            if (!cameraRef.current || isCapturing) return;
            try {
                setIsCapturing(true);
                const photo = await cameraRef.current.takePictureAsync({ quality: 0.7 });
                setCapturedUri(photo.uri);
                setMode('captured');
            } catch (e) {
                // Swallow capture errors quietly here; wire up your own
                // toast/Alert if you want to surface them to the user.
            } finally {
                setIsCapturing(false);
            }
        } else {
            // "Use Photo" — attach the captured shot and return to live view
            // so the user can capture the next piece of evidence.
            setPhotos((current) => [...current, capturedUri]);
            setCapturedUri(null);
            setMode('live');
        }
    };

    const handleRetake = () => {
        if (mode !== 'captured') return;
        setCapturedUri(null);
        setMode('live');
    };

    const renderPreviewBox = () => {
        if (!permission) {
            // Permission status still loading.
            return (
                <View style={styles.previewFallback}>
                    <ActivityIndicator color={COLORS.dark} />
                </View>
            );
        }

        if (!permission.granted) {
            return (
                <View style={styles.previewFallback}>
                    <Ionicons name="camera-outline" size={32} color={COLORS.textSecondary} />
                    <Text style={styles.permissionText}>Camera access is needed to attach photo evidence.</Text>
                    <TouchableOpacity style={styles.permissionBtn} onPress={requestPermission}>
                        <Text style={styles.permissionBtnText}>Grant Camera Permission</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        if (mode === 'captured' && capturedUri) {
            return <Image source={{ uri: capturedUri }} style={styles.previewFill} />;
        }

        return (
            <CameraView
                ref={cameraRef}
                style={styles.previewFill}
                facing="back"
                autofocus="on"
            />
        );
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <StatusBar barStyle="dark-content" backgroundColor={COLORS.bg} />

            {/* Header */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.backBtn}
                    onPress={() => navigation?.goBack?.()}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                    <Ionicons name="arrow-back" size={22} color={COLORS.darkText} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Attach Photo Evidence</Text>
                <View style={{ width: 22 }} />
            </View>

            <View style={[styles.content, contentMaxWidth && { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }]}>
                {/* Step indicator */}
                <View style={styles.stepRow}>
                    <Text style={styles.stepText}>Step {CURRENT_STEP} of {TOTAL_STEPS}</Text>
                    <View style={styles.stepDotsRow}>
                        {Array.from({ length: TOTAL_STEPS }).map((_, i) => {
                            const isCurrent = i === CURRENT_STEP - 1;
                            return (
                                <View
                                    key={i}
                                    style={[styles.stepDot, isCurrent && styles.stepDotCurrent]}
                                />
                            );
                        })}
                    </View>
                </View>

                {/* Camera preview box */}
                <View style={styles.previewBox}>
                    {renderPreviewBox()}

                    {permission?.granted && (
                        <>
                            <View style={styles.aspectBadge}>
                                <Text style={styles.aspectBadgeText}>16:9</Text>
                            </View>
                            <View style={styles.focusBadge}>
                                <Text style={styles.focusBadgeText}>Auto Focus</Text>
                            </View>
                        </>
                    )}
                </View>

                <Text style={styles.helperCaption}>
                    Position equipment clearly in frame for best results
                </Text>

                {/* Retake / Capture */}
                <View style={styles.actionRow}>
                    <TouchableOpacity
                        style={[styles.retakeBtn, mode !== 'captured' && styles.retakeBtnDisabled]}
                        onPress={handleRetake}
                        disabled={mode !== 'captured'}
                        activeOpacity={0.7}
                    >
                        <Feather
                            name="rotate-ccw"
                            size={17}
                            color={mode === 'captured' ? COLORS.darkText : COLORS.textSecondary}
                        />
                        <Text style={[styles.retakeBtnText, mode !== 'captured' && styles.retakeBtnTextDisabled]}>
                            Retake
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.captureBtn}
                        onPress={handleCapture}
                        activeOpacity={0.85}
                        disabled={!permission?.granted || isCapturing}
                    >
                        {isCapturing ? (
                            <ActivityIndicator color="#fff" />
                        ) : (
                            <>
                                <Ionicons name="camera" size={18} color="#fff" />
                                <Text style={styles.captureBtnText}>
                                    {mode === 'captured' ? 'Use Photo' : 'Capture'}
                                </Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                {/* Camera mode indicator + attached count */}
                <View style={styles.bottomInfo}>
                    <View style={styles.cameraIconWrap}>
                        <Ionicons name="camera-outline" size={20} color={COLORS.darkText} />
                    </View>
                    <Text style={styles.cameraLabel}>Camera</Text>
                </View>
            </View>

            <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
                <View style={styles.attachedDot} />
                <Text style={styles.attachedText}>
                    {photos.length} photo{photos.length === 1 ? '' : 's'} attached
                </Text>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },

    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 14,
    },
    backBtn: { padding: 2 },
    headerTitle: {
        flex: 1,
        textAlign: 'center',
        fontSize: 16.5,
        fontWeight: '800',
        color: COLORS.darkText,
        marginRight: 22,
    },

    content: { flex: 1, paddingHorizontal: 20 },

    stepRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 14,
    },
    stepText: { fontSize: 13, color: COLORS.textSecondary, fontWeight: '600' },
    stepDotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    stepDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: COLORS.green,
    },
    stepDotCurrent: {
        width: 22,
        borderRadius: 4,
    },

    previewBox: {
        height: 230,
        borderRadius: 16,
        backgroundColor: COLORS.greyBg,
        overflow: 'hidden',
        position: 'relative',
    },
    previewFill: { width: '100%', height: '100%' },
    previewFallback: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
        gap: 10,
    },
    permissionText: { fontSize: 12.5, color: COLORS.textSecondary, textAlign: 'center' },
    permissionBtn: {
        backgroundColor: COLORS.dark,
        borderRadius: 10,
        paddingVertical: 10,
        paddingHorizontal: 16,
    },
    permissionBtnText: { color: '#fff', fontWeight: '700', fontSize: 12.5 },

    aspectBadge: {
        position: 'absolute',
        top: 12,
        right: 12,
        backgroundColor: 'rgba(0,0,0,0.55)',
        borderRadius: 6,
        paddingVertical: 3,
        paddingHorizontal: 8,
    },
    aspectBadgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
    focusBadge: {
        position: 'absolute',
        left: 12,
        bottom: 12,
        backgroundColor: 'rgba(0,0,0,0.55)',
        borderRadius: 16,
        paddingVertical: 5,
        paddingHorizontal: 12,
    },
    focusBadgeText: { color: '#fff', fontSize: 11, fontWeight: '600' },

    helperCaption: {
        textAlign: 'center',
        fontSize: 13,
        color: COLORS.textSecondary,
        marginTop: 16,
        lineHeight: 19,
        paddingHorizontal: 12,
    },

    actionRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
    retakeBtn: {
        flex: 1,
        height: 52,
        borderRadius: 12,
        backgroundColor: COLORS.greyBg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    retakeBtnDisabled: { opacity: 0.55 },
    retakeBtnText: { fontSize: 14.5, fontWeight: '700', color: COLORS.darkText },
    retakeBtnTextDisabled: { color: COLORS.textSecondary },

    captureBtn: {
        flex: 1.3,
        height: 52,
        borderRadius: 12,
        backgroundColor: COLORS.dark,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    captureBtnText: { fontSize: 14.5, fontWeight: '700', color: '#fff' },

    bottomInfo: { alignItems: 'center', marginTop: 26 },
    cameraIconWrap: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: COLORS.greyBg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cameraLabel: { fontSize: 11.5, color: COLORS.textSecondary, marginTop: 6, fontWeight: '600' },

    footer: {
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 6,
        paddingTop: 8,
    },
    attachedDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: COLORS.textSecondary },
    attachedText: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
});