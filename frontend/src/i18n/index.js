import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

import en from './locales/en/translation.json';
import zh from './locales/zh/translation.json';
import fi from './locales/fi/translation.json';
import fr from './locales/fr/translation.json';
import es from './locales/es/translation.json';
import si from './locales/si/translation.json';
import ja from './locales/ja/translation.json';
import ko from './locales/ko/translation.json';

export const SUPPORTED_LANGUAGES = ['en', 'zh', 'fi', 'fr', 'es', 'si', 'ja', 'ko'];

const getInitialLanguage = () => {
  try {
    const deviceLocale = Localization.getLocales()?.[0]?.languageCode ?? 'en';
    return SUPPORTED_LANGUAGES.includes(deviceLocale) ? deviceLocale : 'en';
  } catch {
    return 'en';
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      zh: { translation: zh },
      fi: { translation: fi },
      fr: { translation: fr },
      es: { translation: es },
      si: { translation: si },
      ja: { translation: ja },
      ko: { translation: ko },
    },
    lng: getInitialLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    compatibilityJSON: 'v3',
  });

export default i18n;
