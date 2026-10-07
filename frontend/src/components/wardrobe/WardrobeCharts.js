import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  Image,
} from 'react-native';
import useWardrobeImageStore from '../../store/zustand/wardrobeImageStore';
import Svg, {
  Polyline, Circle, Line, Text as SvgText,
  Defs, LinearGradient, Stop, Polygon, Path,
} from 'react-native-svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { COLORS } from '../../constants/colors';
import userApi from '../../api/userApi';
import { getTrendIcon, getTrendColor } from '../../utils/trendUtils';
import { useTheme } from '../../utils/ThemeContext';

const SCREEN_W = Dimensions.get('window').width;
const FULL_CARD_W = SCREEN_W - 16; // 8px padding each side (matches grid)
const CARD_H = 180;

// ─── Score Line Chart ─────────────────────────────────────────────────────────

const SPAD = { top: 24, bottom: 30, left: 26, right: 16 };
const SPLOT_H = 100;
const SPLOT_W = FULL_CARD_W - 32 - SPAD.left - SPAD.right;
const SCORE_SVG_H = SPLOT_H + SPAD.top + SPAD.bottom;

function smoothLinePath(pts) {
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], c = pts[i];
    const cpx = (p.x + c.x) / 2;
    d += ` C ${cpx},${p.y} ${cpx},${c.y} ${c.x},${c.y}`;
  }
  return d;
}

const ScoreCard = ({ history, loading }) => {
  const { theme } = useTheme();
  const scores = history.map(h => h.score);
  const hasData = scores.length > 0;

  const min = hasData ? Math.max(0, Math.min(...scores) - 1) : 0;
  const max = hasData ? Math.min(10, Math.max(...scores) + 1) : 10;
  const range = max - min || 1;

  const toX = (i) => SPAD.left + (i / Math.max(scores.length - 1, 1)) * SPLOT_W;
  const toY = (s) => SPAD.top + SPLOT_H - ((s - min) / range) * SPLOT_H;

  const pts = scores.map((s, i) => ({ x: toX(i), y: toY(s) }));
  const linePath = smoothLinePath(pts);
  const areaPath = hasData && pts.length > 0
    ? `${linePath} L ${pts[pts.length - 1].x},${SPAD.top + SPLOT_H} L ${pts[0].x},${SPAD.top + SPLOT_H} Z`
    : '';

  const xIndices = !hasData ? [] :
    scores.length <= 4 ? scores.map((_, i) => i) :
    [0, Math.floor((scores.length - 1) / 2), scores.length - 1];

  const latest = hasData ? scores[scores.length - 1] : null;
  const first = hasData ? scores[0] : null;
  const trend = hasData && scores.length > 1 ? latest - first : 0;
  const trendUp = trend >= 0;

  const lastPt = hasData ? pts[pts.length - 1] : null;
  const gridVals = [min + range * 0.25, min + range * 0.5, min + range * 0.75];

  return (
    <View style={[styles.scoreCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {/* Header */}
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <MaterialCommunityIcons name="chart-line" size={15} color={theme.primary} />
          <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Style Score History</Text>
        </View>
        {latest !== null && (
          <View style={[styles.trendBadge, { backgroundColor: trendUp ? '#EAF9F1' : '#FEF0F0' }]}>
            <MaterialCommunityIcons
              name={getTrendIcon(trendUp ? 'up' : 'down')}
              size={13}
              color={getTrendColor(trendUp ? 'up' : 'down', COLORS)}
            />
            <Text style={[styles.trendText, { color: getTrendColor(trendUp ? 'up' : 'down', COLORS) }]}>
              {trend > 0 ? '+' : ''}{trend.toFixed(1)}
            </Text>
          </View>
        )}
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={theme.primary} style={{ marginTop: 24 }} />
      ) : !hasData ? (
        <View style={styles.emptyChart}>
          <MaterialCommunityIcons name="chart-line-variant" size={28} color={theme.border} />
          <Text style={[styles.emptyText, { color: theme.text.secondary }]}>Analyze outfits to see your score history</Text>
        </View>
      ) : (
        <Svg width={FULL_CARD_W - 32} height={SCORE_SVG_H}>
          <Defs>
            <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={theme.primary} stopOpacity="0.30" />
              <Stop offset="1" stopColor={theme.primary} stopOpacity="0.00" />
            </LinearGradient>
            <LinearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="0"
              gradientUnits="objectBoundingBox">
              <Stop offset="0" stopColor={theme.primary} stopOpacity="0.4" />
              <Stop offset="1" stopColor={theme.primary} stopOpacity="1" />
            </LinearGradient>
          </Defs>

          {/* Dashed grid lines */}
          {gridVals.map((v, i) => (
            <Line key={i}
              x1={SPAD.left} y1={toY(v)}
              x2={FULL_CARD_W - 32 - SPAD.right} y2={toY(v)}
              stroke={theme.border} strokeWidth="1"
              strokeDasharray="4,4"
            />
          ))}

          {/* Area fill */}
          {pts.length > 1 && <Path d={areaPath} fill="url(#areaGrad)" />}

          {/* Smooth line */}
          {pts.length > 1 && (
            <Path d={linePath} fill="none"
              stroke="url(#lineGrad)" strokeWidth="3"
              strokeLinecap="round" strokeLinejoin="round"
            />
          )}

          {/* Non-latest dots */}
          {pts.slice(0, -1).map((p, i) => (
            <Circle key={i} cx={p.x} cy={p.y} r={3}
              fill={theme.surface} stroke={theme.primary} strokeWidth="1.5"
              strokeOpacity="0.5"
            />
          ))}

          {/* Latest point — glow ring + dot + label */}
          {lastPt && (
            <>
              <Circle cx={lastPt.x} cy={lastPt.y} r={11}
                fill={theme.primary} fillOpacity="0.12" />
              <Circle cx={lastPt.x} cy={lastPt.y} r={6}
                fill={theme.surface} stroke={theme.primary} strokeWidth="2.5" />
              <Circle cx={lastPt.x} cy={lastPt.y} r={2.5}
                fill={theme.primary} />
              {/* Score callout */}
              <Path
                d={`M ${lastPt.x - 14},${lastPt.y - 32}
                    Q ${lastPt.x - 14},${lastPt.y - 42} ${lastPt.x - 4},${lastPt.y - 42}
                    L ${lastPt.x + 4},${lastPt.y - 42}
                    Q ${lastPt.x + 14},${lastPt.y - 42} ${lastPt.x + 14},${lastPt.y - 32}
                    Q ${lastPt.x + 14},${lastPt.y - 22} ${lastPt.x + 4},${lastPt.y - 22}
                    L ${lastPt.x + 2},${lastPt.y - 22}
                    L ${lastPt.x},${lastPt.y - 18}
                    L ${lastPt.x - 2},${lastPt.y - 22}
                    L ${lastPt.x - 4},${lastPt.y - 22}
                    Q ${lastPt.x - 14},${lastPt.y - 22} ${lastPt.x - 14},${lastPt.y - 32} Z`}
                fill={theme.primary}
              />
              <SvgText x={lastPt.x} y={lastPt.y - 29}
                fontSize="10" fontWeight="700" fill={theme.white} textAnchor="middle">
                {latest}
              </SvgText>
            </>
          )}

          {/* X-axis date labels */}
          {xIndices.map(i => (
            <SvgText key={i} x={toX(i)} y={SPAD.top + SPLOT_H + 18}
              fontSize="9" fill={theme.text.tertiary} textAnchor="middle">
              {history[i].date}
            </SvgText>
          ))}

          {/* Y-axis labels */}
          <SvgText x={SPAD.left - 5} y={toY(max) + 4}
            fontSize="9" fill={theme.text.tertiary} textAnchor="end">{Math.round(max)}</SvgText>
          <SvgText x={SPAD.left - 5} y={toY(min) + 4}
            fontSize="9" fill={theme.text.tertiary} textAnchor="end">{Math.round(min)}</SvgText>
        </Svg>
      )}
    </View>
  );
};

// ─── Formality Donut ──────────────────────────────────────────────────────────

const FORMALITY_COLORS = {
  casual: '#FF8370',
  'smart casual': '#F5A623',
  business: '#4A90D9',
  formal: '#7B4AE8',
};
const FORMALITY_FALLBACK = '#CCCCCC';

const DONUT_R = 36;
const DONUT_r = 22;
const DONUT_CX = 44;
const DONUT_CY = 44;
const DONUT_SIZE = 88;
const GAP_DEG = 2;

function polarToXY(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function donutArc(cx, cy, R, r, startDeg, endDeg) {
  const s = polarToXY(cx, cy, R, startDeg);
  const e = polarToXY(cx, cy, R, endDeg);
  const si = polarToXY(cx, cy, r, startDeg);
  const ei = polarToXY(cx, cy, r, endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${s.x} ${s.y}`,
    `A ${R} ${R} 0 ${large} 1 ${e.x} ${e.y}`,
    `L ${ei.x} ${ei.y}`,
    `A ${r} ${r} 0 ${large} 0 ${si.x} ${si.y}`,
    'Z',
  ].join(' ');
}

const FormalityCard = ({ itemsByFormality }) => {
  const { theme } = useTheme();
  const entries = itemsByFormality ? Object.entries(itemsByFormality) : [];
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const hasData = total > 0;

  const sorted = [...entries].sort((a, b) => b[1] - a[1]);

  let cursor = 0;
  const segments = sorted.map(([level, count]) => {
    const sweep = (count / total) * 360 - GAP_DEG;
    const start = cursor + GAP_DEG / 2;
    const end = start + sweep;
    cursor += (count / total) * 360;
    return { level, count, start, end, color: FORMALITY_COLORS[level.toLowerCase()] || FORMALITY_FALLBACK };
  });

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <MaterialCommunityIcons name="chart-donut" size={15} color={theme.primary} />
          <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Formality</Text>
        </View>
      </View>

      {!hasData ? (
        <View style={styles.emptyChart}>
          <MaterialCommunityIcons name="chart-donut" size={28} color={theme.border} />
          <Text style={[styles.emptyText, { color: theme.text.secondary }]}>No items yet</Text>
        </View>
      ) : (
        <View style={styles.donutContent}>
          <View style={styles.donutWrapper}>
            <Svg width={DONUT_SIZE} height={DONUT_SIZE}>
              {segments.map(seg => (
                <Path
                  key={seg.level}
                  d={donutArc(DONUT_CX, DONUT_CY, DONUT_R, DONUT_r, seg.start, seg.end)}
                  fill={seg.color}
                />
              ))}
            </Svg>
            <View style={styles.donutCenter} pointerEvents="none">
              <Text style={[styles.donutTotal, { color: theme.text.primary }]}>{total}</Text>
              <Text style={[styles.donutLabel, { color: theme.text.tertiary }]}>items</Text>
            </View>
          </View>
          <View style={styles.donutLegend}>
            {segments.map(seg => (
              <View key={seg.level} style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: seg.color }]} />
                <Text style={[styles.legendText, { color: theme.text.primary }]} numberOfLines={1}>
                  {seg.level.charAt(0).toUpperCase() + seg.level.slice(1)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
};

// ─── Most Worn ────────────────────────────────────────────────────────────────

const MostWornCard = ({ items }) => {
  const { theme } = useTheme();
  const worn = (items || [])
    .filter(item => item.wear_count > 0)
    .sort((a, b) => b.wear_count - a.wear_count)
    .slice(0, 5);
  const maxWear = worn[0]?.wear_count || 1;
  const hasData = worn.length > 0;

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <MaterialCommunityIcons name="star-outline" size={15} color={theme.primary} />
          <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Most Worn</Text>
        </View>
        {hasData && (
          <Text style={[styles.cardSubtitle, { color: theme.text.secondary }]}>by wear count</Text>
        )}
      </View>

      {!hasData ? (
        <View style={styles.emptyChart}>
          <MaterialCommunityIcons name="hanger" size={28} color={theme.border} />
          <Text style={[styles.emptyText, { color: theme.text.secondary }]}>Wear count tracking starts after analysis</Text>
        </View>
      ) : (
        <View style={styles.wornContent}>
          {worn.map((item) => {
            const label = `${item.primary_color ? item.primary_color + ' ' : ''}${item.item_type}`;
            return (
              <View key={item.id} style={styles.wornRow}>
                <Text style={[styles.wornLabel, { color: theme.text.secondary }]} numberOfLines={1}>{label}</Text>
                <View style={[styles.wornTrack, { backgroundColor: theme.border }]}>
                  <View style={[styles.wornFill, { width: `${(item.wear_count / maxWear) * 100}%`, backgroundColor: theme.primary }]} />
                </View>
                <Text style={[styles.wornCount, { color: theme.text.primary }]}>{item.wear_count}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

// ─── Top Rated ────────────────────────────────────────────────────────────────

const RANK_COLORS = ['#F5A623', '#9B9B9B', '#C47A3A'];
const RANK_LABELS = ['1st', '2nd', '3rd'];

const TopRatedRow = ({ entry, index }) => {
  const { theme } = useTheme();
  const images = useWardrobeImageStore(state => state.images);
  const getImageByTs = useWardrobeImageStore(state => state.getImageByTs);
  const rankColor = RANK_COLORS[index] || theme.primary;
  const pct = (entry.score / 10) * 100;

  // Try wardrobe item IDs first, then fall back to timestamp match
  const localImage =
    (entry.wardrobe_item_ids || []).map(id => images[String(id)]).find(Boolean) ||
    (entry.ts ? getImageByTs(entry.ts) : null);

  return (
    <View style={styles.topRatedRow}>
      {/* Outfit thumbnail */}
      <View style={[styles.outfitThumb, { borderColor: rankColor, backgroundColor: theme.border }]}>
        {localImage ? (
          <Image source={{ uri: localImage }} style={styles.outfitThumbImg} resizeMode="cover" />
        ) : (
          <MaterialCommunityIcons name="hanger" size={20} color={rankColor} />
        )}
      </View>

      {/* Rank + date */}
      <View style={styles.topRatedMeta}>
        <View style={[styles.rankBadge, { backgroundColor: rankColor + '22' }]}>
          <Text style={[styles.rankText, { color: rankColor }]}>{RANK_LABELS[index]}</Text>
        </View>
        <Text style={[styles.topRatedDate, { color: theme.text.secondary }]}>{entry.date}</Text>
      </View>

      {/* Score bar */}
      <View style={[styles.topRatedTrack, { backgroundColor: theme.border }]}>
        <View style={[styles.topRatedFill, { width: `${pct}%`, backgroundColor: rankColor }]} />
      </View>

      {/* Score pill */}
      <View style={[styles.scorePill, { backgroundColor: rankColor + '18' }]}>
        <Text style={[styles.scorePillText, { color: rankColor }]}>{entry.score}/10</Text>
      </View>
    </View>
  );
};

const TopRatedCard = ({ history, loading }) => {
  const { theme } = useTheme();
  const top = [...(history || [])]
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const hasData = top.length > 0;

  return (
    <View style={[styles.scoreCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.cardHeader}>
        <View style={styles.cardTitleRow}>
          <MaterialCommunityIcons name="trophy-outline" size={15} color={theme.primary} />
          <Text style={[styles.cardTitle, { color: theme.text.secondary }]}>Top Rated Outfits</Text>
        </View>
        {hasData && (
          <Text style={[styles.cardSubtitle, { color: theme.text.secondary }]}>all time best</Text>
        )}
      </View>

      {loading ? (
        <ActivityIndicator size="small" color={theme.primary} style={{ marginTop: 16 }} />
      ) : !hasData ? (
        <View style={styles.emptyChart}>
          <MaterialCommunityIcons name="trophy-broken" size={28} color={theme.border} />
          <Text style={[styles.emptyText, { color: theme.text.secondary }]}>Analyze outfits to see your top scores</Text>
        </View>
      ) : (
        <View style={styles.topRatedContent}>
          {top.map((entry, i) => (
            <TopRatedRow key={i} entry={entry} index={i} />
          ))}
        </View>
      )}
    </View>
  );
};

// ─── Main Layout ──────────────────────────────────────────────────────────────

const WardrobeCharts = ({ stats, items }) => {
  const [scoreHistory, setScoreHistory] = useState([]);
  const [loadingScores, setLoadingScores] = useState(true);

  useEffect(() => {
    userApi.getScoreHistory(30)
      .then(res => setScoreHistory(res.data?.history || []))
      .catch(() => setScoreHistory([]))
      .finally(() => setLoadingScores(false));
  }, []);

  return (
    <View style={styles.wrapper}>
      <ScoreCard history={scoreHistory} loading={loadingScores} />
      <View style={styles.bottomRow}>
        <FormalityCard itemsByFormality={stats?.items_by_formality} />
        <MostWornCard items={items} />
      </View>
      <TopRatedCard history={scoreHistory} loading={loadingScores} />
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 10,
    marginBottom: 12,
    paddingHorizontal: 8,
    gap: 10,
  },
  bottomRow: {
    flexDirection: 'row',
    gap: 10,
  },

  // Card shell
  scoreCard: {
    padding: 16,
    minHeight: CARD_H,
    borderRadius: 8,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  card: {
    flex: 1,
    minHeight: CARD_H,
    padding: 16,
    borderRadius: 8,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  trendBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  trendText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 11,
  },

  // Empty state
  emptyChart: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 8,
  },
  emptyText: {
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 180,
  },

  // Formality donut
  donutContent: {
    alignItems: 'center',
    gap: 10,
  },
  donutWrapper: {
    width: 88,
    height: 88,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutTotal: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 18,
  },
  donutLabel: {
    fontSize: 11,
  },
  donutLegend: {
    gap: 5,
    alignSelf: 'stretch',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 7,
    height: 7,
  },
  legendText: {
    fontSize: 11,
    flex: 1,
  },

  // Most worn
  wornContent: {
    gap: 10,
  },
  wornRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  wornLabel: {
    width: 100,
    fontSize: 12,
    textTransform: 'capitalize',
  },
  wornTrack: {
    flex: 1,
    height: 2,
    overflow: 'hidden',
  },
  wornFill: {
    height: '100%',
  },
  wornCount: {
    width: 20,
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'right',
  },

  // Top rated
  topRatedContent: {
    gap: 12,
  },
  topRatedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  outfitThumb: {
    width: 44,
    height: 44,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outfitThumbImg: {
    width: '100%',
    height: '100%',
  },
  topRatedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: 82,
  },
  rankBadge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    alignItems: 'center',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  topRatedDate: {
    fontSize: 10,
    flexShrink: 1,
  },
  topRatedTrack: {
    flex: 1,
    height: 2,
    overflow: 'hidden',
  },
  topRatedFill: {
    height: '100%',
  },
  scorePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  scorePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});

export default WardrobeCharts;
