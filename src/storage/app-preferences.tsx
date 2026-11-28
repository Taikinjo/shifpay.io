
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { useLocales } from 'expo-localization';
import { useColorScheme } from 'react-native';

// -----------------------------------
// TYPES
// -----------------------------------

export type LanguagePreference =
  | 'system'
  | 'en'
  | 'ja';

export type ThemePreference =
  | 'system'
  | 'light'
  | 'dark';

export type AppLanguage = 'en' | 'ja';
export type AppTheme = 'light' | 'dark';

// -----------------------------------
// STORAGE
// -----------------------------------

const STORAGE_KEY =
  '@shifpay/app-preferences-v1';

type SavedPreferences = {
  language: LanguagePreference;
  theme: ThemePreference;
};

const DEFAULT_PREFERENCES: SavedPreferences = {
  language: 'system',
  theme: 'system',
};

function isLanguagePreference(
  value: unknown
): value is LanguagePreference {
  return (
    value === 'system' ||
    value === 'en' ||
    value === 'ja'
  );
}

function isThemePreference(
  value: unknown
): value is ThemePreference {
  return (
    value === 'system' ||
    value === 'light' ||
    value === 'dark'
  );
}

// -----------------------------------
// TRANSLATIONS
// -----------------------------------

const english = {
  settings: 'Settings',
  settingsSubtitle: 'Customize your experience',
  loading: 'Loading settings...',
  saving: 'Saving preferences...',
  errorLoad: 'Unable to load your saved settings.',
  errorSave: 'Unable to save this preference.',

  currency: 'Currency',
  currencyDescription:
    'Choose the default currency for new financial entries.',
  preferredCurrency: 'Preferred Currency',
  currencyHint:
    "Changing this setting won't convert existing transactions.",

  workPreferences: 'Work Preferences',
  workDescription:
    'Choose the break settings used when creating new shifts.',
  defaultBreak: 'Default Break Duration',
  breakType: 'Break Type',
  paid: 'Paid',
  unpaid: 'Unpaid',
  breakHint:
    'Unpaid breaks reduce counted hours. Paid breaks do not.',
  exampleShift: 'EXAMPLE SHIFT',
  shiftDuration: 'Shift duration',
  unpaidBreak: 'Unpaid break',
  countedHours: 'Counted hours',
  workHint:
    'You can override these defaults for an individual shift in Calendar.',

  language: 'Language',
  languageDescription:
    'Choose the language used by ShifPay.',
  languageSetting: 'App Language',
  automaticLanguage: 'Automatic (Phone language)',
  english: 'English',
  japanese: '日本語',

  appearance: 'Appearance',
  appearanceDescription:
    'Choose how ShifPay looks.',
  appearanceSetting: 'App Theme',
  automaticTheme: 'Automatic (Phone settings)',
  light: 'Light',
  dark: 'Dark',
  appearanceHint:
    'Automatic follows your phone’s light and dark mode settings.',

  about: 'About ShifPay',
  aboutDescription:
    'Plan shifts, track income and expenses, and manage your schedule in one place.',
  developmentVersion: 'Development Version',
} as const;

const japanese: Record<keyof typeof english, string> = {
  settings: '設定',
  settingsSubtitle: 'アプリの設定を変更できます',
  loading: '設定を読み込み中...',
  saving: '設定を保存中...',
  errorLoad: '設定を読み込めませんでした。',
  errorSave: '設定を保存できませんでした。',

  currency: '通貨',
  currencyDescription:
    '新しく登録する収入・支出の通貨を設定します。',
  preferredCurrency: '使用する通貨',
  currencyHint:
    '通貨を変更しても、登録済みの金額は換算されません。',

  workPreferences: '勤務設定',
  workDescription:
    '新しい勤務シフトに適用する休憩時間を設定します。',
  defaultBreak: '標準の休憩時間',
  breakType: '休憩の種類',
  paid: '有給休憩',
  unpaid: '無給休憩',
  breakHint:
    '無給休憩は勤務時間から差し引かれます。有給休憩は差し引かれません。',
  exampleShift: '勤務時間の例',
  shiftDuration: '勤務時間',
  unpaidBreak: '無給休憩',
  countedHours: '計算対象の時間',
  workHint:
    'カレンダーで個別のシフトごとに変更できます。',

  language: '言語',
  languageDescription:
    'シフペイで使用する言語を選択します。',
  languageSetting: 'アプリの言語',
  automaticLanguage: '自動（スマホの言語）',
  english: 'English',
  japanese: '日本語',

  appearance: '外観',
  appearanceDescription:
    'アプリの表示テーマを選択します。',
  appearanceSetting: '表示テーマ',
  automaticTheme: '自動（スマホの設定）',
  light: 'ライトモード',
  dark: 'ダークモード',
  appearanceHint:
    '自動にすると、スマホのライト・ダークモードに合わせて切り替わります。',

  about: 'シフペイについて',
  aboutDescription:
    'シフト、収入、支出、予定をひとつのアプリで管理できます。',
  developmentVersion: '開発版',
};

export type TranslationKey = keyof typeof english;

// -----------------------------------
// COLOR PALETTES
// -----------------------------------

const lightColors = {
  background: '#F5F7FA',
  card: '#FFFFFF',
  text: '#1F2937',
  secondaryText: '#6B7280',
  border: '#E5E7EB',
  fieldBorder: '#D1D5DB',
  input: '#FFFFFF',
  subtle: '#F3F4F6',
  accent: '#2563EB',
  accentSoft: '#EFF6FF',
  buttonText: '#FFFFFF',
  positive: '#16A34A',
  negative: '#DC2626',
};

const darkColors = {
  background: '#101827',
  card: '#1E293B',
  text: '#F8FAFC',
  secondaryText: '#CBD5E1',
  border: '#334155',
  fieldBorder: '#475569',
  input: '#273449',
  subtle: '#334155',
  accent: '#60A5FA',
  accentSoft: '#243B59',
  buttonText: '#FFFFFF',
  positive: '#4ADE80',
  negative: '#F87171',
};

export type AppColors = typeof lightColors;

// -----------------------------------
// CONTEXT
// -----------------------------------

type AppPreferencesContextValue = {
  languagePreference: LanguagePreference;
  themePreference: ThemePreference;
  language: AppLanguage;
  theme: AppTheme;
  colors: AppColors;
  ready: boolean;

  setLanguagePreference: (
    value: LanguagePreference
  ) => Promise<void>;

  setThemePreference: (
    value: ThemePreference
  ) => Promise<void>;

  t: (key: TranslationKey) => string;
};

const AppPreferencesContext =
  createContext<AppPreferencesContextValue | null>(
    null
  );

// -----------------------------------
// PROVIDER
// -----------------------------------

export function AppPreferencesProvider({
  children,
}: {
  children: ReactNode;
}) {
  const systemTheme = useColorScheme();
  const locales = useLocales();

  const [preferences, setPreferences] =
    useState<SavedPreferences>(
      DEFAULT_PREFERENCES
    );

  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadPreferences() {
      try {
        const stored = await AsyncStorage.getItem(
          STORAGE_KEY
        );

        if (stored && active) {
          const parsed: unknown = JSON.parse(stored);

          if (
            typeof parsed === 'object' &&
            parsed !== null
          ) {
            const result = parsed as Partial<SavedPreferences>;

            setPreferences({
              language: isLanguagePreference(
                result.language
              )
                ? result.language
                : 'system',

              theme: isThemePreference(result.theme)
                ? result.theme
                : 'system',
            });
          }
        }
      } catch (error) {
        console.error(
          'Failed to load app preferences:',
          error
        );
      } finally {
        if (active) {
          setReady(true);
        }
      }
    }

    void loadPreferences();

    return () => {
      active = false;
    };
  }, []);

  const deviceLanguage: AppLanguage =
    locales[0]?.languageCode === 'ja'
      ? 'ja'
      : 'en';

  const language: AppLanguage =
    preferences.language === 'system'
      ? deviceLanguage
      : preferences.language;

  const theme: AppTheme =
    preferences.theme === 'system'
      ? systemTheme === 'dark'
        ? 'dark'
        : 'light'
      : preferences.theme;

  const colors =
    theme === 'dark'
      ? darkColors
      : lightColors;

  async function updatePreferences(
    changes: Partial<SavedPreferences>
  ) {
    const updated = {
      ...preferences,
      ...changes,
    };

    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(updated)
    );

    setPreferences(updated);
  }

  async function setLanguagePreference(
    value: LanguagePreference
  ) {
    await updatePreferences({
      language: value,
    });
  }

  async function setThemePreference(
    value: ThemePreference
  ) {
    await updatePreferences({
      theme: value,
    });
  }

  const dictionary =
    language === 'ja'
      ? japanese
      : english;

  const value = useMemo(
    () => ({
      languagePreference: preferences.language,
      themePreference: preferences.theme,
      language,
      theme,
      colors,
      ready,
      setLanguagePreference,
      setThemePreference,
      t: (key: TranslationKey) => dictionary[key],
    }),
    [
      preferences,
      language,
      theme,
      colors,
      ready,
      dictionary,
    ]
  );

  return (
    <AppPreferencesContext.Provider value={value}>
      {children}
    </AppPreferencesContext.Provider>
  );
}

// -----------------------------------
// HOOK
// -----------------------------------

export function useAppPreferences() {
  const context = useContext(
    AppPreferencesContext
  );

  if (!context) {
    throw new Error(
      'useAppPreferences must be used inside AppPreferencesProvider.'
    );
  }

  return context;
}
