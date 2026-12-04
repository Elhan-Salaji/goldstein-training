/**
 * Schlichtes Liniendiagramm im Stil der Entwürfe: Gold auf dunklem Grund,
 * drei Hilfslinien, letzter Punkt markiert. Die Aussage steht zusätzlich als
 * Text im aria-label, das Diagramm selbst ist für Screenreader ein Bild.
 */
import { useState } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { colors } from './components.tsx';

export interface Point {
  /** Beschriftung unter der x-Achse, z. B. „Nov.“. */
  label: string;
  value: number;
}

const HEIGHT = 150;
/** SVG-Text erbt im Browser keine Schrift, ohne Angabe wäre er serif. */
const FONT = Platform.OS === 'web' ? { fontFamily: 'system-ui, sans-serif' } : {};
const LEFT = 36;
const TOP = 12;
const BOTTOM = 26;

export function LineChart({
  points,
  description,
  format = (value) => String(Math.round(value)),
}: {
  points: Point[];
  description: string;
  format?: (value: number) => string;
}) {
  const [width, setWidth] = useState(0);
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Bei nur einem Wert oder flacher Linie trotzdem etwas Spielraum zeigen.
  const span = max - min || Math.max(1, max * 0.1);
  const low = max === min ? min - span / 2 : min;
  const high = low + span;
  const plotWidth = Math.max(0, width - LEFT - 8);
  const plotHeight = HEIGHT - TOP - BOTTOM;
  const x = (index: number) =>
    LEFT + (points.length === 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth);
  const y = (value: number) => TOP + (1 - (value - low) / (high - low)) * plotHeight;
  const grid = [high, (high + low) / 2, low];
  const labelIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  const last = points.at(-1);

  return (
    <View
      role="img"
      aria-label={description}
      style={{ height: HEIGHT }}
      onLayout={(event) => {
        setWidth(event.nativeEvent.layout.width);
      }}
    >
      {width > 0 && points.length > 0 && (
        <Svg width={width} height={HEIGHT} aria-hidden>
          {grid.map((value) => (
            <Line
              key={value}
              x1={LEFT}
              x2={width}
              y1={y(value)}
              y2={y(value)}
              stroke={colors.surface}
            />
          ))}
          {grid.map((value) => (
            <SvgText
              key={`l${String(value)}`}
              x={0}
              y={y(value) + 4}
              fill={colors.muted}
              fontSize={11}
              {...FONT}
            >
              {format(value)}
            </SvgText>
          ))}
          <Polyline
            fill="none"
            stroke={colors.accent}
            strokeWidth={2.5}
            points={points
              .map((point, index) => `${String(x(index))},${String(y(point.value))}`)
              .join(' ')}
          />
          {last !== undefined && (
            <Circle cx={x(points.length - 1)} cy={y(last.value)} r={5} fill={colors.accent} />
          )}
          {labelIndexes.map((index) => (
            <SvgText
              key={`x${String(index)}`}
              x={x(index)}
              y={HEIGHT - 6}
              fill={colors.muted}
              fontSize={11}
              {...FONT}
              textAnchor={index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}
            >
              {points[index]?.label ?? ''}
            </SvgText>
          ))}
        </Svg>
      )}
    </View>
  );
}
