/**
 * Linien-Icons aus den freigegebenen Entwürfen. Alle Icons sind dekorativ,
 * die Beschriftung trägt immer der Button oder Link drumherum.
 */
import type { ColorValue } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName =
  | 'start'
  | 'history'
  | 'exercises'
  | 'profile'
  | 'swap'
  | 'trophy'
  | 'check'
  | 'back'
  | 'down'
  | 'more'
  | 'star'
  | 'plus'
  | 'close';

const SHAPES: Record<IconName, React.ReactNode> = {
  start: <Path d="M3 11l9-7 9 7v9H3z" />,
  history: (
    <>
      <Rect x="3" y="5" width="18" height="16" />
      <Path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  exercises: <Path d="M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8" />,
  profile: (
    <>
      <Circle cx="12" cy="8" r="4" />
      <Path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
    </>
  ),
  swap: <Path d="M4 7h13l-3-3M20 17H7l3 3" />,
  trophy: (
    <>
      <Path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" />
      <Path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" />
    </>
  ),
  check: <Path d="M5 12l5 5 9-10" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  down: <Path d="M6 9l6 6 6-6" />,
  more: (
    <>
      <Circle cx="5" cy="12" r="1.2" />
      <Circle cx="12" cy="12" r="1.2" />
      <Circle cx="19" cy="12" r="1.2" />
    </>
  ),
  star: <Path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
};

export function Icon({
  name,
  color,
  size = 22,
  strokeWidth = 1.8,
  filled = false,
}: {
  name: IconName;
  color: ColorValue;
  size?: number;
  strokeWidth?: number;
  filled?: boolean;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? color : 'none'}
      stroke={color}
      strokeWidth={strokeWidth}
      aria-hidden
    >
      {SHAPES[name]}
    </Svg>
  );
}
