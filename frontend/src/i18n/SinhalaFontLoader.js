import React from 'react';
import { useFonts, NotoSansSinhala_400Regular } from '@expo-google-fonts/noto-sans-sinhala';
import { useTranslation } from 'react-i18next';

export default function SinhalaFontLoader({ children }) {
  const { i18n } = useTranslation();
  const isSinhala = i18n.language === 'si';

  const [fontsLoaded] = useFonts(
    isSinhala ? { NotoSansSinhala_400Regular } : {}
  );

  // Only block render if Sinhala is active and font not yet loaded
  if (isSinhala && !fontsLoaded) return null;

  return children;
}
