import { useContext, useEffect } from 'react';
import { ActivityIndicator, AppState, View, useWindowDimensions } from 'react-native';
import { DarkTheme, DefaultTheme, NavigationContainer, type Theme as NavTheme } from '@react-navigation/native';
import { Comfortaa_700Bold } from '@expo-google-fonts/comfortaa/700Bold';
import { MarckScript_400Regular } from '@expo-google-fonts/marck-script/400Regular';
import { Neucha_400Regular } from '@expo-google-fonts/neucha';
import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Pangolin_400Regular } from '@expo-google-fonts/pangolin';
import { PTMono_400Regular } from '@expo-google-fonts/pt-mono';
import { Rubik_400Regular } from '@expo-google-fonts/rubik/400Regular';
import { useFonts } from 'expo-font';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaInsetsContext, SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { GroupPicker } from '../features/onboarding/GroupPicker';
import { OnboardingScreen } from '../features/onboarding/OnboardingScreen';
import { ScheduleScreen } from '../features/schedule/ScheduleScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { TodayScreen } from '../features/today/TodayScreen';
import { MapScreen } from '../features/map/MapScreen';
import { ACTIVE_PLAN } from '../plan/activePlan';
import { deaneryRef } from '../plan/search';
import { AidScreen } from '../features/documents/AidScreen';
import { CategoryScreen } from '../features/documents/CategoryScreen';
import { DocumentsScreen } from '../features/documents/DocumentsScreen';
import { FormsScreen } from '../features/documents/FormsScreen';
import { LibraryScreen } from '../features/documents/LibraryScreen';
import type { DocRoute } from '../features/documents/routes';
import { SituationScreen } from '../features/documents/SituationScreen';
import { GearButton } from '../features/common/GearButton';
import { PlanContext } from '../features/common/PlanContext';
import { Backing, PhotoBackdrop } from '../features/common/Backing';
import { RuledBar } from '../features/common/Rule';
import { Banner, Body } from '../features/common/components';
import { StoreProvider, useAppStore, useServices, useStoreApi } from '../features/common/StoreContext';
import { Text } from '../features/common/text';
import { sharedBackdrop, ThemeProvider, useTheme, WALLPAPERS, type Theme } from '../features/common/theme';
import { HeaderOrnament, Wallpaper } from '../features/common/Wallpaper';
import type { AppStore, Services } from '../state/store';

/** Аудитория из расписания, которую просят показать на карте; nonce отличает повторное нажатие. */
type MapRequest = { roomRef: string; subject?: string; nonce: number };
type TabParams = { Today: undefined; Schedule: undefined; Map: MapRequest | undefined; Documents: undefined };
type RootParams = {
  Tabs: { screen: 'Map'; params: MapRequest } | undefined;
  GroupPicker: undefined;
  Settings: undefined;
  DocCategory: { id: string; title: string };
  Situation: { id: string };
  Place: MapRequest;
  Forms: undefined;
  Library: undefined;
  Aid: undefined;
};

const Tabs = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<RootParams>();

export function AppRoot({ store, services }: { store: AppStore; services: Services }) {
  return (
    <StoreProvider store={store} services={services}>
      <Themed>
        <SafeAreaProvider>
          <Gate />
        </SafeAreaProvider>
      </Themed>
    </StoreProvider>
  );
}

/** Тема по сохранённому выбору. Пока шрифты не загрузились (или не загрузятся), текст пишется шрифтом телефона. */
function Themed({ children }: { children: React.ReactNode }) {
  const appearance = useAppStore((s) => s.appearance);
  const [fontsReady] = useFonts({
    Neucha_400Regular, Pangolin_400Regular, PTMono_400Regular, Rubik_400Regular,
    Nunito_400Regular, Nunito_700Bold, MarckScript_400Regular, Comfortaa_700Bold,
  });
  return (
    <ThemeProvider appearance={appearance} fontsReady={fontsReady}>
      {children}
    </ThemeProvider>
  );
}

const statusBar = (t: Theme) => <StatusBar style={t.dark || t.photo !== null ? 'light' : 'dark'} />;

/** Над общим фоном (снимок, клетка, небо) фон экранов и заголовков прозрачный. */
const see = { backgroundColor: 'transparent' } as const;

/** Заголовок экрана: в особых темах это фон темы с её чертой, шрифт и при необходимости заглавные буквы. */
const headerLook = (t: Theme) => {
  if (t.photo !== null) {
    const title = { color: '#FFFFFF', fontWeight: '700' as const, textShadowColor: 'rgba(0, 0, 0, 0.7)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 };
    return {
      headerStyle: see,
      headerShadowVisible: false,
      headerTintColor: '#FFFFFF',
      // на своём фото заголовок тоже на подложке
      headerTitle: ({ children }: { children: string }) => (
        <Backing>
          <Text style={[title, { fontSize: 22 }]}>{children}</Text>
        </Backing>
      ),
    };
  }
  if (t.titleFont !== null) {
    const { family, scale, colour } = t.titleFont;
    return {
      headerStyle: see,
      headerShadowVisible: false,
      headerTintColor: colour,
      // начертание уже выбрано файлом шрифта
      headerTitleStyle: { color: colour, fontFamily: family, fontSize: Math.round(20 * scale), fontWeight: 'normal' as const },
    };
  }
  const font = t.font === null ? null : { fontFamily: t.font.family, fontSize: Math.round(20 * t.font.scale), fontWeight: '700' as const };
  return {
    // милая тема без загруженных шрифтов: заголовок обычный, но фон по-прежнему общий
    headerStyle: sharedBackdrop(t) ? see : { backgroundColor: t.rule === null ? t.card : t.background },
    ...(sharedBackdrop(t) ? { headerShadowVisible: false } : null),
    headerTintColor: t.text,
    headerTitleStyle: { color: t.text, ...font },
    ...(t.rule === null ? null : { headerShadowVisible: false, headerBackground: () => <RuledBar theme={t} edge="bottom" /> }),
    ...(t.caps
      ? { headerTitle: ({ children }: { children: string }) => <Text style={{ color: t.text, fontSize: 21, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase' }}>{children}</Text> }
      : null),
  };
};

/** Выбирает, что показывать: загрузка, первый запуск, выбор группы или основное приложение. */
function Gate() {
  const t = useTheme();
  const store = useStoreApi();
  const phase = useAppStore((s) => s.phase);
  const fatalError = useAppStore((s) => s.fatalError);
  const groupMissing = useAppStore((s) => s.groupMissing);

  useEffect(() => {
    void store.getState().boot();
  }, [store]);

  // при возвращении в приложение проверяем обновления (не чаще, чем разрешает интервал синхронизации)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && store.getState().phase === 'ready') void store.getState().sync(false);
    });
    return () => sub.remove();
  }, [store]);

  const frame = (children: React.ReactNode) => (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <PhotoBackdrop />
      <Wallpaper />
      <SafeAreaView style={{ flex: 1 }}>
        {statusBar(t)}
        {children}
      </SafeAreaView>
    </View>
  );

  if (phase === 'booting') return frame(<ActivityIndicator style={{ marginTop: 80 }} />);
  if (phase === 'fatal') {
    return frame(
      <View style={{ padding: 20, gap: 12 }}>
        <Banner>Приложение не смогло открыть своё хранилище.</Banner>
        <Backing>
          <Body muted>{fatalError}</Body>
        </Backing>
      </View>,
    );
  }
  if (phase === 'needs-dataset') {
    return frame(<OnboardingScreen />);
  }
  if (phase === 'needs-group') {
    return frame(
      <>
        {groupMissing && (
          <View style={{ padding: 16, paddingBottom: 0 }}>
            <Banner>Выбранной группы нет в новом расписании. Выберите группу заново.</Banner>
          </View>
        )}
        <GroupPicker onDone={() => undefined} />
      </>,
    );
  }
  return <MainNavigation />;
}

function MainNavigation() {
  const t = useTheme();
  const base = t.dark ? DarkTheme : DefaultTheme;
  const plain = { fontFamily: t.font?.family ?? '', fontWeight: 'normal' as const };
  const heavy = { fontFamily: t.font?.bold ?? plain.fontFamily, fontWeight: 'normal' as const };
  const shared = sharedBackdrop(t);
  const navTheme: NavTheme = {
    ...base,
    dark: t.dark,
    colors: { ...base.colors, background: shared ? 'transparent' : t.background, card: shared ? 'transparent' : t.card, text: t.text, border: t.border, primary: t.primary },
    fonts: t.font === null ? base.fonts : { regular: plain, medium: plain, bold: heavy, heavy },
  };
  // рама темы (дерево доски) обнимает всё приложение; без неё блок ничего не меняет
  return (
    <View testID={t.frame === null ? undefined : 'theme-frame'} style={[{ flex: 1, backgroundColor: t.background }, t.frame !== null && { borderColor: t.frame.color, borderWidth: t.frame.width }]}>
      <PhotoBackdrop />
      <Wallpaper />
      <NavigationContainer theme={navTheme}>
        {statusBar(t)}
        <Stack.Navigator screenOptions={{ ...headerLook(t), ...(shared ? { contentStyle: see } : null) }}>
          <Stack.Screen name="Tabs" component={TabsScreen} options={{ headerShown: false }} />
          <Stack.Screen name="GroupPicker" options={{ title: 'Группа' }} component={GroupPickerRoute} />
          <Stack.Screen name="Settings" options={{ title: 'Настройки' }}>
            {({ navigation }) => <SettingsScreen onChangeGroup={() => navigation.navigate('GroupPicker')} />}
          </Stack.Screen>
          <Stack.Screen name="DocCategory" options={({ route }) => ({ title: (route.params as { title: string }).title })} component={CategoryRoute} />
          <Stack.Screen name="Situation" options={{ title: 'Документы' }} component={SituationRoute} />
          <Stack.Screen name="Place" options={{ title: 'Карта' }} component={PlaceRoute} />
          <Stack.Screen name="Forms" options={{ title: 'Все бланки' }} component={FormsScreen} />
          <Stack.Screen name="Library" options={{ title: 'Положения и приказы' }} component={LibraryScreen} />
          <Stack.Screen name="Aid" options={{ title: 'Матпомощь' }} component={AidScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </View>
  );
}

/** Букв в самом длинном названии вкладки. */
const LONGEST_TAB = 'Документы'.length;

function TabsScreen({ navigation }: { navigation: { navigate: (name: any, params?: any) => void } }) {
  const t = useTheme();
  // на узком экране и при крупных буквах самое длинное название («Документы») должно помещаться в четверть ширины
  const { width, fontScale } = useWindowDimensions();
  const letter = (t.caps ? 0.75 : 0.64) * Math.min(fontScale, 1.15) * (t.font?.scale ?? 1);
  const fits = Math.floor((width / 4 - (t.tabMark === 'pill' ? 16 : 8)) / (LONGEST_TAB * letter));
  const label = { fontSize: Math.min(t.caps || t.tabMark === 'pill' ? 12 : 13, Math.max(9, fits)), fontWeight: '600' as const, textTransform: t.caps ? ('uppercase' as const) : ('none' as const) };
  const openDocument = useDocumentOpener(navigation);
  return (
    <PlanContext.Provider value={{ openPlan: (roomRef, subject) => navigation.navigate('Tabs', { screen: 'Map', params: { roomRef, subject, nonce: Date.now() } }) }}>
    <Tabs.Navigator
      // «назад» ведёт на прежнюю вкладку: например, с карты обратно к паре на «Неделе»
      backBehavior="history"
      screenOptions={{
        ...headerLook(t),
        ...(sharedBackdrop(t) ? { sceneStyle: see } : null),
        ...(WALLPAPERS.some((kind) => kind === t.backdrop)
          ? {
              headerBackground: () => <HeaderOrnament />,
              tabBarStyle: { backgroundColor: t.card, borderTopWidth: 1, borderTopColor: t.border, elevation: 0 },
              tabBarActiveTintColor: t.primary,
              tabBarInactiveTintColor: t.muted,
            }
          : null),
        headerRight: () => <GearButton onPress={() => navigation.navigate('Settings')} />,
        // при крупном шрифте телефона подписи растут лишь настолько, чтобы помещаться
        tabBarLabel: ({ focused, color, children }: { focused: boolean; color: string; children: string }) => (
          // черта активной вкладки это рамка: подчёркивание самого текста Android обрезал при крупном шрифте
          <View
            style={{
              borderTopWidth: t.tabMark === 'overline' ? 3 : 0,
              borderTopColor: focused ? t.primary : 'transparent',
              borderBottomWidth: t.tabMark === 'underline' ? 2 : 0,
              borderBottomColor: focused ? t.primary : 'transparent',
              paddingTop: 2,
              // «таблетка» милых тем; свойства заданы в любой теме: Android не сбрасывает пропавшие
              backgroundColor: t.tabMark === 'pill' && focused ? t.accent : 'transparent',
              borderRadius: t.tabMark === 'pill' ? 99 : 0,
              paddingHorizontal: t.tabMark === 'pill' ? 5 : 0,
              paddingBottom: t.tabMark === 'pill' ? 2 : 0,
            }}
          >
            <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[label, { color: t.rule === null ? color : focused ? t.primary : t.text }]}>
              {children}
            </Text>
          </View>
        ),
        tabBarIcon: () => null,
        tabBarIconStyle: { display: 'none' },
        tabBarLabelPosition: 'beside-icon',
        ...(t.photo === null
          ? null
          : {
              // отступы по краям: подписи крайних вкладок не касаются скруглений плашки
              tabBarStyle: { ...see, borderTopWidth: 0, elevation: 0, paddingHorizontal: 4 },
              tabBarBackground: () => (
                <View testID="tab-plate" style={{ position: 'absolute', top: 2, bottom: 6, left: 10, right: 10, borderRadius: 18, backgroundColor: t.dark ? '#1A1D24F2' : '#FFFFFFF2' }} />
              ),
              tabBarActiveTintColor: t.primary,
              tabBarInactiveTintColor: t.muted,
            }),
        ...(t.rule === null
          ? null
          : {
              tabBarStyle: { backgroundColor: t.background, borderTopWidth: 0, elevation: 0 },
              tabBarBackground: () => <RuledBar theme={t} edge="top" />,
            }),
      }}
    >
      <Tabs.Screen name="Today" options={{ title: 'День' }} component={TodayScreen} />
      <Tabs.Screen name="Schedule" options={{ title: 'Неделя' }} component={ScheduleScreen} />
      <Tabs.Screen name="Map" options={{ title: 'Карта' }} component={MapRoute} />
      <Tabs.Screen name="Documents" options={{ title: 'Документы' }}>
        {() => <DocumentsScreen onOpen={openDocument} />}
      </Tabs.Screen>
    </Tabs.Navigator>
    </PlanContext.Provider>
  );
}

/** Переходы внутри раздела документов. */
function useDocumentOpener(navigation: Navigator): (route: DocRoute) => void {
  const pack = useServices().documents?.pack;
  return (route) => {
    if (route.name === 'Category') navigation.navigate('DocCategory', { id: route.id, title: pack?.categories.find((c) => c.id === route.id)?.title ?? 'Документы' });
    else if (route.name === 'Situation') navigation.navigate('Situation', { id: route.id });
    else navigation.navigate(route.name);
  };
}

type Navigator = { navigate: (name: any, params?: any) => void };

function CategoryRoute({ route, navigation }: { route: { params?: object }; navigation: Navigator }) {
  return <CategoryScreen categoryId={(route.params as { id: string }).id} onOpen={useDocumentOpener(navigation)} />;
}

function SituationRoute({ route, navigation }: { route: { params?: object }; navigation: Navigator }) {
  const unitId = useAppStore((s) => s.group?.unitId);
  const room = deaneryRef(ACTIVE_PLAN, unitId);
  // карта открывается поверх ситуации: «назад» вернёт к тому, что надо сделать
  const showDeanery = room === null ? undefined : () => navigation.navigate('Place', { roomRef: room, nonce: Date.now() });
  return <SituationScreen situationId={(route.params as { id: string }).id} onOpen={useDocumentOpener(navigation)} onShowDeanery={showDeanery} />;
}

function MapRoute({ route }: { route: { params?: MapRequest } }) {
  // факультет нужен, чтобы предложить свой деканат
  const unitId = useAppStore((s) => s.group?.unitId);
  return <MapScreen request={route.params} unitId={unitId} />;
}

/** Карта поверх другого экрана, без вкладок: здесь она доходит до нижнего края и отступает от системной полосы. */
function PlaceRoute({ route }: { route: { params?: object } }) {
  const unitId = useAppStore((s) => s.group?.unitId);
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return (
    <View style={{ flex: 1, paddingBottom: bottom }}>
      <MapScreen request={route.params as MapRequest} unitId={unitId} />
    </View>
  );
}

function GroupPickerRoute({ navigation }: { navigation: { goBack: () => void } }) {
  const groupId = useAppStore((s) => s.groupId);
  // здесь экран доходит до нижнего края: «Готово» отступает от системной полосы
  const bottom = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  return <GroupPicker initialGroupId={groupId} bottomSpace={bottom} onDone={() => navigation.goBack()} />;
}

