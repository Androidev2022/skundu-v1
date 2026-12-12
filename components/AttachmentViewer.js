/**
 * AttachmentViewer
 * -------------------------------------------------------------
 * Full-screen, in-app viewer for protected attachments:
 *   - images → shown directly
 *   - PDFs   → rendered page by page with PDF.js inside a WebView
 *              (Android's WebView can't display PDFs on its own)
 *   - other files → handed to the phone's viewer (openRemoteFile)
 *
 * Files are fetched with the auth token, so protected API routes work.
 *
 * Props:
 *   file     – { url, name, isPdf?, isImage?, mime_type? } or null (hidden)
 *   onClose  – () => void
 * -------------------------------------------------------------
 */

import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    Modal,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import * as SecureStore from 'expo-secure-store';

import { fetchAuthenticatedDataUrl, isImage, openRemoteFile } from '../utils/fileUtils';

const PDFJS_VERSION = '3.11.174';
const PDFJS = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}`;

const isPdfFile = (file) =>
    !!file &&
    (file.isPdf ||
        String(file.mime_type || file.type || '').toLowerCase() === 'application/pdf' ||
        /\.pdf($|\?)/i.test(file.name || file.display_name || ''));

const isImageFile = (file) => !!file && !isPdfFile(file) && (file.isImage || file.kind === 'photo' || isImage(file));

/** HTML page that draws every page of a base64 PDF onto canvases, fitted to the screen width. */
const pdfHtml = (base64) => `<!doctype html>
<html><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=5" />
<style>
  html, body { margin: 0; padding: 0; background: #2b2f36; }
  #pages { padding: 8px 0 24px; }
  canvas { display: block; width: calc(100% - 16px); margin: 0 auto 8px; background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,.4); }
  #msg { color: #e5e7eb; font: 14px -apple-system, Roboto, sans-serif; text-align: center; padding: 40px 20px; }
</style>
<script src="${PDFJS}/pdf.min.js"></script>
</head><body>
<div id="msg">Loading PDF…</div>
<div id="pages"></div>
<script>
  (async function () {
    const post = (m) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(m);
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '${PDFJS}/pdf.worker.min.js';
      const raw = atob('${base64}');
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

      const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
      document.getElementById('msg').remove();
      const holder = document.getElementById('pages');
      const width = document.body.clientWidth - 16;
      const ratio = window.devicePixelRatio || 1;

      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width / base.width) * ratio });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        holder.appendChild(canvas);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        if (n === 1) post('rendered');
      }
    } catch (e) {
      document.getElementById('msg').textContent = 'Could not display this PDF.';
      post('error:' + (e && e.message ? e.message : 'unknown'));
    }
  })();
</script>
</body></html>`;

export default function AttachmentViewer({ file, onClose }) {
    const insets = useSafeAreaInsets();
    const visible = !!file;

    const [dataUrl, setDataUrl] = useState(null);
    const [error, setError] = useState(null);
    const [pdfReady, setPdfReady] = useState(false);

    const isPdf = isPdfFile(file);
    const isImg = isImageFile(file);
    const name = file?.name || file?.display_name || 'Attachment';

    useEffect(() => {
        setDataUrl(null);
        setError(null);
        setPdfReady(false);
        if (!file) return undefined;

        // Not an image or PDF: let the phone's viewer handle it
        if (!isPdf && !isImg) {
            onClose?.();
            openRemoteFile({ ...file, download_url: file.url, display_name: name });
            return undefined;
        }

        let active = true;
        (async () => {
            try {
                const token = await SecureStore.getItemAsync('auth_token');
                const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
                const result = await fetchAuthenticatedDataUrl(file.url, token, tokenType);
                if (active) setDataUrl(result);
            } catch (e) {
                if (active) setError(e?.message || 'Could not load this file.');
            }
        })();
        return () => {
            active = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [file]);

    const openExternally = () => {
        const f = file;
        onClose?.();
        if (f) openRemoteFile({ ...f, download_url: f.url, display_name: name });
    };

    const base64 = dataUrl ? dataUrl.slice(dataUrl.indexOf(',') + 1) : null;

    return (
        <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
            <StatusBar barStyle="light-content" backgroundColor="#000" />
            <View style={styles.root}>
                {/* Top bar */}
                <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
                    <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Ionicons name="close" size={26} color="#fff" />
                    </TouchableOpacity>
                    <Text style={styles.title} numberOfLines={1}>
                        {name}
                    </Text>
                    <TouchableOpacity onPress={openExternally} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                        <Ionicons name="share-outline" size={22} color="#fff" />
                    </TouchableOpacity>
                </View>

                {/* Content */}
                <View style={styles.body}>
                    {error ? (
                        <View style={styles.center}>
                            <Ionicons name="alert-circle-outline" size={36} color="#F87171" />
                            <Text style={styles.msg}>{error}</Text>
                            <TouchableOpacity style={styles.button} onPress={openExternally}>
                                <Text style={styles.buttonText}>Open in another app</Text>
                            </TouchableOpacity>
                        </View>
                    ) : !dataUrl ? (
                        <View style={styles.center}>
                            <ActivityIndicator size="large" color="#fff" />
                            <Text style={styles.msg}>Loading…</Text>
                        </View>
                    ) : isImg ? (
                        <ScrollView
                            contentContainerStyle={styles.imageWrap}
                            maximumZoomScale={4}
                            minimumZoomScale={1}
                            centerContent
                        >
                            <Image source={{ uri: dataUrl }} style={styles.image} resizeMode="contain" />
                        </ScrollView>
                    ) : (
                        <>
                            <WebView
                                originWhitelist={['*']}
                                source={{ html: pdfHtml(base64), baseUrl: 'https://localhost/' }}
                                style={styles.webview}
                                javaScriptEnabled
                                onMessage={(e) => {
                                    const m = e.nativeEvent.data;
                                    if (m === 'rendered') setPdfReady(true);
                                    else if (m.startsWith('error:')) setError('Could not display this PDF.');
                                }}
                            />
                            {!pdfReady && (
                                <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
                                    <ActivityIndicator size="large" color="#fff" />
                                </View>
                            )}
                        </>
                    )}
                </View>
                <View style={{ height: insets.bottom, backgroundColor: '#000' }} />
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: '#000' },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingHorizontal: 16,
        paddingBottom: 12,
        backgroundColor: '#000',
    },
    title: { flex: 1, color: '#fff', fontSize: 15, fontWeight: '700' },
    body: { flex: 1, backgroundColor: '#2b2f36' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    msg: { marginTop: 12, color: '#E5E7EB', fontSize: 14, textAlign: 'center' },
    button: {
        marginTop: 16,
        paddingHorizontal: 18,
        paddingVertical: 10,
        borderRadius: 8,
        backgroundColor: '#fff',
    },
    buttonText: { color: '#111827', fontSize: 14, fontWeight: '700' },
    imageWrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
    image: { width: '100%', height: '100%', minHeight: 300 },
    webview: { flex: 1, backgroundColor: '#2b2f36' },
});
