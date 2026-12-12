import React, { useCallback, useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import * as SecureStore from 'expo-secure-store';

import { colors } from '../theme';
import BottomTabBar from '../components/BottomTabBar';
import { getSelectedProject, filterTowersByProject } from '../utils/projectHelper';

import { BASE_URL } from '../config';

// Navy app bar + status bar, same as Dashboard, My Tasks, DPR, WIR and Profile.
const HEADER_BG = colors?.navy ?? '#16296B';

const CATEGORIES = [
  { id: 'access_movement_restriction', name: 'Access / Movement Restriction' },
  { id: 'material_handling', name: 'Material Handling' },
  { id: 'equipment_machinery', name: 'Equipment / Machinery' },
  { id: 'electrical', name: 'Electrical' },
  { id: 'safety', name: 'Safety' },
  { id: 'quality', name: 'Quality' },
  { id: 'environment', name: 'Environment' },
  { id: 'others', name: 'Others' },
];
const PRIORITIES = [
  { key: 'High', color: colors.red, bg: colors.redBg },
  { key: 'Medium', color: colors.amber, bg: colors.amberBg },
  { key: 'Low', color: colors.green, bg: colors.greenBg },
];

const displayDate = (date) => date.toLocaleString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true,
});

function ListPicker({ visible, title, options, selectedId, onSelect, onClose }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity style={styles.modal} activeOpacity={1}>
          <View style={styles.modalHeader}><Text style={styles.modalTitle}>{title}</Text><TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={colors.textPrimary} /></TouchableOpacity></View>
          <ScrollView>{options.map((item) => <TouchableOpacity key={item.id} style={styles.modalItem} onPress={() => onSelect(item)}><Text style={[styles.modalItemText, item.id === selectedId && styles.selected]}>{item.name}</Text>{item.id === selectedId && <Ionicons name="checkmark" size={20} color={colors.blue} />}</TouchableOpacity>)}</ScrollView>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

export default function SiteIssueReportScreen({ navigation, route }) {
  const [tower, setTower] = useState(null);
  const [towers, setTowers] = useState([]);
  const [loadingTowers, setLoadingTowers] = useState(false);
  const [category, setCategory] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [priority, setPriority] = useState('High');
  const [reportedOn, setReportedOn] = useState(new Date());
  const [showDate, setShowDate] = useState(false);
  const [showTowers, setShowTowers] = useState(false);
  const [showCategories, setShowCategories] = useState(false);

  const fetchTowers = useCallback(async () => {
    setLoadingTowers(true);
    try {
      const token = await SecureStore.getItemAsync('auth_token');
      const tokenType = (await SecureStore.getItemAsync('token_type')) ?? 'Bearer';
      const selProj = await getSelectedProject(route?.params);
      const projId = selProj?.id;

      const url = projId ? `${BASE_URL}/api/towers?project_id=${projId}&per_page=100` : `${BASE_URL}/api/towers?per_page=100`;
      const res = await fetch(url, {
        headers: {
          Accept: 'application/json',
          Authorization: `${tokenType} ${token}`,
        },
      });
      const json = await res.json();
      const rawTowers = Array.isArray(json.data?.items) ? json.data.items
        : Array.isArray(json.data) ? json.data
          : Array.isArray(json.data?.data) ? json.data.data : [];

      const filtered = filterTowersByProject(rawTowers, projId);

      const mapped = filtered.map((t) => ({
        id: String(t.id),
        name: t.name,
      }));
      setTowers(mapped);

      const initialParam = route?.params?.tower ?? route?.params?.selectedTower;
      if (initialParam && initialParam.id !== 'ALL') {
        const found = mapped.find(t => t.id === String(initialParam.id) || t.name.toLowerCase() === (initialParam.name ?? '').toLowerCase());
        if (found) setTower(found);
        else setTower({ id: String(initialParam.id), name: initialParam.name ?? initialParam.label ?? 'Tower' });
      } else if (mapped.length > 0 && !tower) {
        setTower(mapped[0]);
      }
    } catch (err) {
      console.warn('Failed to fetch towers:', err);
    } finally {
      setLoadingTowers(false);
    }
  }, [route?.params]);

  useEffect(() => {
    fetchTowers();
  }, [fetchTowers]);

  const handleNext = () => {
    if (!tower || !category || !title.trim() || !description.trim()) {
      Alert.alert('Required', 'Select a tower and category, then enter a title and description.');
      return;
    }
    const formattedDate = reportedOn ? reportedOn.toISOString().split('T')[0] : new Date().toISOString().split('T')[0];

    navigation?.navigate?.('AddIssueEvidence', {
      issue: {
        tower_id: String(tower.id),
        towerId: String(tower.id),
        towerName: tower.name,
        category: category.id,
        categoryId: category.id,
        categoryName: category.name,
        title: title.trim(),
        description: description.trim(),
        reason: description.trim(),
        location_area: location.trim(),
        location: location.trim(),
        reported_date: formattedDate,
        reportedOn: reportedOn.toISOString(),
        priority,
      },
    });
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      {/* Light icons on navy. backgroundColor paints the Android status
          bar; on iOS the navy SafeAreaView fills the notch area. */}
      <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.headerSide} onPress={() => navigation?.goBack?.()}><Ionicons name="chevron-back" size={24} color={colors.white} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Raise New Issue</Text>
        <View style={styles.headerSide} />
      </View>
      <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.label}>Tower <Text style={styles.required}>*</Text></Text>
          <TouchableOpacity style={styles.selectBox} disabled={!loadingTowers && towers.length === 0} onPress={() => setShowTowers(true)}>
            <Text style={[styles.selectText, !tower && styles.placeholder]}>
              {tower?.name ?? (loadingTowers ? 'Loading towers...' : towers.length === 0 ? 'No towers' : 'Select Tower')}
            </Text>
            <Ionicons name="chevron-down" size={17} color={colors.textMuted} />
          </TouchableOpacity>

          <Text style={styles.label}>Hindrance Category <Text style={styles.required}>*</Text></Text>
          <TouchableOpacity style={styles.selectBox} onPress={() => setShowCategories(true)}><Text style={[styles.selectText, !category && styles.placeholder]}>{category?.name ?? 'Select Hindrance Category'}</Text><Ionicons name="chevron-down" size={17} color={colors.textMuted} /></TouchableOpacity>
          <Text style={styles.label}>Hindrance Title <Text style={styles.required}>*</Text></Text>
          <View style={styles.inputBox}><TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Enter short title for the issue" placeholderTextColor={colors.textMuted} maxLength={100} /><Text style={styles.count}>{title.length}/100</Text></View>
          <Text style={styles.label}>Description <Text style={styles.required}>*</Text></Text>
          <View style={styles.textareaBox}><TextInput style={styles.textarea} value={description} onChangeText={setDescription} placeholder="Describe the issue / hindrance in detail..." placeholderTextColor={colors.textMuted} multiline maxLength={500} textAlignVertical="top" /><Text style={styles.textareaCount}>{description.length}/500</Text></View>
          <Text style={styles.label}>Location <Text style={styles.optional}>(Optional)</Text></Text>
          <View style={styles.inputBox}><TextInput style={styles.input} value={location} onChangeText={setLocation} placeholder="Enter specific location" placeholderTextColor={colors.textMuted} /></View>
          <Text style={styles.label}>Reported On</Text>
          <TouchableOpacity style={styles.dateBox} onPress={() => setShowDate(true)}><Ionicons name="calendar-outline" size={18} color={colors.blue} /><Text style={styles.selectText}>{displayDate(reportedOn)}</Text></TouchableOpacity>
          <Text style={styles.label}>Priority <Text style={styles.required}>*</Text></Text>
          <View style={styles.priorityRow}>{PRIORITIES.map((item) => <TouchableOpacity key={item.key} style={[styles.priority, { backgroundColor: item.bg, borderColor: priority === item.key ? item.color : 'transparent' }]} onPress={() => setPriority(item.key)}><Text style={{ color: item.color, fontWeight: '800' }}>{item.key}</Text></TouchableOpacity>)}</View>
          <View style={styles.footer}><TouchableOpacity style={styles.cancel} onPress={() => navigation?.goBack?.()}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity><TouchableOpacity style={styles.next} onPress={handleNext}><Text style={styles.nextText}>Next</Text></TouchableOpacity></View>
        </ScrollView>
      </KeyboardAvoidingView>
      <BottomTabBar active="Sites" onNavigate={(routeName) => navigation?.navigate?.(routeName)} />
      <ListPicker visible={showTowers} title="Select Tower" options={towers} selectedId={tower?.id} onSelect={(item) => { setTower(item); setShowTowers(false); }} onClose={() => setShowTowers(false)} />
      <ListPicker visible={showCategories} title="Hindrance Category" options={CATEGORIES} selectedId={category?.id} onSelect={(item) => { setCategory(item); setShowCategories(false); }} onClose={() => setShowCategories(false)} />
      {showDate && <DateTimePicker value={reportedOn} mode="date" display={Platform.OS === 'ios' ? 'spinner' : 'calendar'} onChange={(event, date) => { setShowDate(Platform.OS === 'ios'); if (event.type === 'set' && date) setReportedOn(date); }} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Navy behind the status bar; white body below the header.
  safe: { flex: 1, backgroundColor: HEADER_BG }, body: { flex: 1, backgroundColor: colors.white }, content: { padding: 16, paddingTop: 8, paddingBottom: 100 },
  header: { height: 54, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: HEADER_BG }, headerSide: { width: 92, height: 34, justifyContent: 'center' }, headerTitle: { fontSize: 16.5, fontWeight: '800', color: colors.white }, draft: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 5 }, draftText: { fontSize: 13, fontWeight: '700', color: colors.white },
  label: { fontSize: 13, fontWeight: '700', color: colors.textPrimary, marginTop: 16, marginBottom: 7 }, required: { color: colors.red }, optional: { fontWeight: '500', color: colors.textSecondary }, selectBox: { height: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, selectText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.textPrimary }, placeholder: { fontWeight: '500', color: colors.textMuted },
  inputBox: { height: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' }, input: { flex: 1, fontSize: 13.5, color: colors.textPrimary }, count: { fontSize: 11.5, color: colors.textMuted }, textareaBox: { height: 104, borderWidth: 1, borderColor: colors.border, borderRadius: 8, position: 'relative' }, textarea: { flex: 1, padding: 12, paddingBottom: 24, fontSize: 13.5, color: colors.textPrimary }, textareaCount: { position: 'absolute', right: 10, bottom: 7, fontSize: 11.5, color: colors.textMuted }, dateBox: { height: 46, borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  priorityRow: { flexDirection: 'row', gap: 10 }, priority: { flex: 1, height: 46, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' }, footer: { flexDirection: 'row', gap: 12, marginTop: 28 }, cancel: { flex: 1, height: 48, borderRadius: 8, borderWidth: 1.5, borderColor: colors.blue, alignItems: 'center', justifyContent: 'center' }, cancelText: { fontSize: 14.5, fontWeight: '800', color: colors.blue }, next: { flex: 1.4, height: 48, borderRadius: 8, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' }, nextText: { fontSize: 14.5, fontWeight: '800', color: colors.white },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', padding: 24, justifyContent: 'center' }, modal: { maxHeight: '70%', borderRadius: 16, paddingHorizontal: 18, backgroundColor: colors.white }, modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }, modalTitle: { fontSize: 17, fontWeight: '800', color: colors.textPrimary }, modalItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: colors.border }, modalItemText: { flex: 1, fontSize: 14, color: colors.textPrimary }, selected: { fontWeight: '700', color: colors.blue },
});