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
  | 'forward'
  | 'down'
  | 'more'
  | 'star'
  | 'plus'
  | 'close'
  | 'community'
  | 'heart'
  | 'comment'
  | 'search'
  | 'alert'
  | 'up'
  | 'minus'
  | 'list'
  | 'chart'
  | 'ruler'
  | 'coach'
  | 'sliders';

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
  forward: <Path d="M9 5l7 7-7 7" />,
  down: <Path d="M6 9l6 6 6-6" />,
  up: <Path d="M6 15l6-6 6 6" />,
  more: (
    <>
      <Circle cx="5" cy="12" r="1.2" />
      <Circle cx="12" cy="12" r="1.2" />
      <Circle cx="19" cy="12" r="1.2" />
    </>
  ),
  star: <Path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2L12 17.4l-5.6 2.9 1.1-6.2L3 9.7l6.2-.9z" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  list: <Path d="M9 6h11M9 12h11M9 18h11M4 6h.5M4 12h.5M4 18h.5" />,
  chart: <Path d="M4 20h16M7 20v-7M12 20V5M17 20v-10" />,
  ruler: <Path d="M3 9h18v6H3zM7 9v3M11 9v3M15 9v3" />,
  coach: (
    <>
      <Circle cx="10" cy="8" r="4" />
      <Path d="M3 21c1-4 3.5-6 7-6 1.6 0 3 .4 4 1.2M15 19l2 2 4-4.5" />
    </>
  ),
  sliders: <Path d="M4 7h10M18 7h2M14 4v6M4 17h2M10 17h10M10 14v6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  community: (
    <>
      <Circle cx="9" cy="8" r="3.5" />
      <Circle cx="17" cy="9" r="2.5" />
      <Path d="M2 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5M15 14.6c3 .1 5.2 1.8 6 5.4" />
    </>
  ),
  heart: <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  comment: <Path d="M4 5h16v11H9l-5 4z" />,
  alert: (
    <>
      <Path d="M12 3l10 17H2z" />
      <Path d="M12 10v4M12 17v.5" />
    </>
  ),
  search: (
    <>
      <Circle cx="11" cy="11" r="7" />
      <Path d="M20 20l-4-4" />
    </>
  ),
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
