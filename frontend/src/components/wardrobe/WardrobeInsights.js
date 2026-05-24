import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import Svg, { Circle, Path, G } from 'react-native-svg';
import { useTheme } from '../../utils/ThemeContext';

const SCREEN_W = Dimensions.get('window').width;
const CARD_W = SCREEN_W - 16;

// ─── Outfit Combinations ─────────────────────────────────────────────────────

const OutfitCombinationsCard = ({ stats }) => {
  const { theme } = useTheme();
  const cat = stats?.items_by_category ?? {};
  const tops = cat.tops ?? cat.top ?? cat.shirts ?? cat.blouses ?? 0;
  const bottoms = cat.bottoms ?? cat.bottom ?? cat.skirts ?? 0;
  const footwear = cat.footwear ?? cat.shoes ?? cat.shoe ?? 0;
  const displayFootwear = footwear || 1;
  const combos = tops * Math.max(bottoms, 1) * displayFootwear;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Outfit Combinations</Text>
      <View style={styles.comboRow}>
        <View style={[styles.comboBox, { backgroundColor: theme.background }]}>
          <Text style={[styles.comboNum, { color: theme.text.primary }]}>{tops}</Text>
          <Text style={[styles.comboLabel, { color: theme.text.secondary }]}>Tops</Text>
        </View>
        <Text style={[styles.comboCross, { color: theme.text.secondary }]}>×</Text>
        <View style={[styles.comboBox, { backgroundColor: theme.background }]}>
          <Text style={[styles.comboNum, { color: theme.text.primary }]}>{bottoms}</Text>
          <Text style={[styles.comboLabel, { color: theme.text.secondary }]}>Bottoms</Text>
        </View>
        <Text style={[styles.comboCross, { color: theme.text.secondary }]}>×</Text>
        <View style={[styles.comboBox, { backgroundColor: theme.background }]}>
          <Text style={[styles.comboNum, { color: theme.text.primary }]}>{displayFootwear}</Text>
          <Text style={[styles.comboLabel, { color: theme.text.secondary }]}>Footwear</Text>
        </View>
        <Text style={[styles.comboCross, { color: theme.text.secondary }]}>=</Text>
        <View style={[styles.comboBox, styles.comboResult, { backgroundColor: theme.primaryPale }]}>
          <Text style={[styles.comboNum, styles.comboResultNum, { color: theme.primary }]}>{combos}</Text>
          <Text style={[styles.comboLabel, styles.comboResultLabel, { color: theme.primary }]}>Outfits</Text>
        </View>
      </View>
    </View>
  );
};

// ─── Color Palette ────────────────────────────────────────────────────────────

const ColorPaletteCard = ({ stats }) => {
  const { theme } = useTheme();
  const palette = stats?.color_palette ?? [];
  if (!palette.length) return null;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Color Palette</Text>
      <View style={styles.paletteRow}>
        {palette.slice(0, 10).map((c, i) => {
          const hexValid = c.hex && c.hex.startsWith('#');
          return (
            <View key={i} style={styles.swatchWrap}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: hexValid ? c.hex : '#CCCCCC', borderColor: theme.border },
                ]}
              />
              <Text style={[styles.swatchLabel, { color: theme.text.secondary }]} numberOfLines={1}>
                {c.name}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

// ─── Wardrobe Health ─────────────────────────────────────────────────────────

const HealthRing = ({ score }) => {
  const { theme } = useTheme();
  const SIZE = 100;
  const R = 40;
  const CX = SIZE / 2;
  const CY = SIZE / 2;
  const circumference = 2 * Math.PI * R;
  const filled = (score / 100) * circumference;

  const color =
    score >= 75 ? theme.success :
    score >= 45 ? theme.primary :
    theme.accent;

  return (
    <Svg width={SIZE} height={SIZE}>
      <Circle cx={CX} cy={CY} r={R} stroke={theme.border} strokeWidth={10} fill="none" />
      <Circle
        cx={CX}
        cy={CY}
        r={R}
        stroke={color}
        strokeWidth={10}
        fill="none"
        strokeDasharray={`${filled} ${circumference - filled}`}
        strokeDashoffset={circumference / 4}
        strokeLinecap="round"
      />
    </Svg>
  );
};

const WardrobeHealthCard = ({ stats }) => {
  const { theme } = useTheme();
  const score = stats?.wardrobe_health_score ?? 0;
  const neverWorn = stats?.never_worn_count ?? 0;
  const forgotten = stats?.forgotten_count ?? 0;
  const total = stats?.total_items ?? 0;

  const label =
    score >= 75 ? 'Great shape' :
    score >= 45 ? 'Room to grow' :
    'Needs attention';

  const items = [
    { label: 'Items worn', value: `${total - neverWorn}/${total}` },
    { label: 'Never worn', value: neverWorn },
    { label: 'Forgotten (30d+)', value: forgotten },
  ];

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Wardrobe Health</Text>
      <View style={styles.healthRow}>
        <View style={styles.ringWrap}>
          <HealthRing score={score} />
          <View style={styles.ringLabel}>
            <Text style={[styles.ringScore, { color: theme.text.primary }]}>{score}</Text>
            <Text style={[styles.ringMax, { color: theme.text.secondary }]}>/100</Text>
          </View>
        </View>
        <View style={styles.healthMeta}>
          <Text style={[styles.healthLabel, { color: theme.text.primary }]}>{label}</Text>
          {items.map((it, i) => (
            <View key={i} style={styles.healthItem}>
              <Text style={[styles.healthItemVal, { color: theme.primary }]}>{it.value}</Text>
              <Text style={[styles.healthItemKey, { color: theme.text.secondary }]}>{it.label}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
};

// ─── Season Readiness ─────────────────────────────────────────────────────────

const SEASON_COLORS = {
  spring: '#98D7C2',
  summer: '#FF8370',
  autumn: '#E8A87C',
  fall: '#E8A87C',
  winter: '#CCCCFF',
  'all-season': '#006D77',
};

const SeasonCard = ({ stats }) => {
  const { theme } = useTheme();
  const breakdown = stats?.season_breakdown ?? {};
  const total = stats?.total_items ?? 0;
  const entries = Object.entries(breakdown).sort((a, b) => b[1] - a[1]);
  if (!entries.length || total === 0) return null;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Season Readiness</Text>
      {entries.map(([season, count]) => {
        const pct = (count / total) * 100;
        const color = SEASON_COLORS[season] || theme.gray;
        return (
          <View key={season} style={styles.seasonRow}>
            <Text style={[styles.seasonName, { color: theme.text.primary }]}>
              {season.charAt(0).toUpperCase() + season.slice(1)}
            </Text>
            <View style={[styles.seasonTrack, { backgroundColor: theme.border }]}>
              <View style={[styles.seasonFill, { width: `${pct}%`, backgroundColor: color }]} />
            </View>
            <Text style={[styles.seasonCount, { color: theme.text.secondary }]}>{count}</Text>
          </View>
        );
      })}
    </View>
  );
};

// ─── Main export ──────────────────────────────────────────────────────────────

const WardrobeInsights = ({ stats }) => {
  if (!stats || stats.total_items === 0) return null;

  return (
    <View style={styles.wrapper}>
     
      <OutfitCombinationsCard stats={stats} />
      <ColorPaletteCard stats={stats} />
      <WardrobeHealthCard stats={stats} />
      <SeasonCard stats={stats} />
    </View>
  );
};

export default WardrobeInsights;

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginLeft: 2,
  },
  card: {
    padding: 16,
    marginBottom: 10,
    borderRadius: 12,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 14,
  },

  // Combinations
  comboRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  comboBox: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 52,
  },
  comboNum: {
    fontSize: 22,
    fontWeight: '600',
  },
  comboLabel: {
    fontSize: 10,
    marginTop: 2,
  },
  comboCross: {
    fontSize: 18,
    fontWeight: '400',
  },
  comboResult: {},
  comboResultNum: {
    fontSize: 26,
  },
  comboResultLabel: {
    fontWeight: '600',
  },

  // Color palette
  paletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  swatchWrap: {
    alignItems: 'center',
    width: 44,
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: 4,
    borderWidth: 1,
  },
  swatchLabel: {
    fontSize: 11,
    marginTop: 3,
    textAlign: 'center',
    textTransform: 'capitalize',
  },

  // Health ring
  healthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  ringWrap: {
    position: 'relative',
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringLabel: {
    position: 'absolute',
    alignItems: 'center',
  },
  ringScore: {
    fontSize: 24,
    fontWeight: '700',
  },
  ringMax: {
    fontSize: 11,
    marginTop: -2,
  },
  healthMeta: {
    flex: 1,
  },
  healthLabel: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  healthItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  healthItemVal: {
    fontSize: 13,
    fontWeight: '700',
    minWidth: 36,
  },
  healthItemKey: {
    fontSize: 12,
  },

  // Season
  seasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  seasonName: {
    fontSize: 12,
    width: 70,
  },
  seasonTrack: {
    flex: 1,
    height: 2,
    overflow: 'hidden',
  },
  seasonFill: {
    height: '100%',
  },
  seasonCount: {
    fontSize: 12,
    fontWeight: '600',
    width: 20,
    textAlign: 'right',
  },
});
