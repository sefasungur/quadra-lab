import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'tests' | 'groups' | 'athletes' | 'sessions' | 'search' | 'bell' | 'plus' | 'chevron' | 'bolt' | 'lock' | 'play' | 'filter' | 'sort' | 'trend';

/** Çizgi ikonları (24×24). */
export function Icon({ name, size = 22, color = '#fff', strokeWidth = 1.8 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  const p = { stroke: color, strokeWidth, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'tests' && (<>
        <Rect x={3.5} y={3.5} width={7} height={7} rx={2} {...p} />
        <Rect x={13.5} y={3.5} width={7} height={7} rx={2} {...p} />
        <Rect x={3.5} y={13.5} width={7} height={7} rx={2} {...p} />
        <Rect x={13.5} y={13.5} width={7} height={7} rx={2} {...p} />
      </>)}
      {name === 'groups' && (<>
        <Circle cx={9} cy={8} r={3.2} {...p} />
        <Path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5" {...p} />
        <Circle cx={17} cy={9} r={2.4} {...p} />
        <Path d="M16.5 14c2.3.2 3.9 1.7 4.5 4.2" {...p} />
      </>)}
      {name === 'athletes' && (<>
        <Circle cx={14} cy={4.5} r={2} {...p} />
        <Path d="M7 10.5l4-2.5 3.5 1.5 2.5 3.5M11 8l-1.5 6 4 3-1 4.5M9.5 14l-4 1.5" {...p} />
      </>)}
      {name === 'sessions' && (<>
        <Circle cx={12} cy={13} r={7.5} {...p} />
        <Path d="M12 9v4l2.5 2.5M9.5 2.5h5M12 2.5v3" {...p} />
      </>)}
      {name === 'search' && (<><Circle cx={11} cy={11} r={6.5} {...p} /><Path d="M16 16l4.5 4.5" {...p} /></>)}
      {name === 'bell' && <Path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15zM10 20.5a2 2 0 004 0" {...p} />}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === 'chevron' && <Path d="M9 5l7 7-7 7" {...p} />}
      {name === 'bolt' && <Path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z" {...p} />}
      {name === 'lock' && (<><Rect x={5} y={10.5} width={14} height={10} rx={2.5} {...p} /><Path d="M8 10.5V8a4 4 0 018 0v2.5" {...p} /></>)}
      {name === 'play' && <Path d="M8 5.5v13l10.5-6.5z" {...p} />}
      {name === 'filter' && <Path d="M4 6h16M7 12h10M10 18h4" {...p} />}
      {name === 'sort' && <Path d="M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3" {...p} />}
      {name === 'trend' && <Path d="M3 17l6-6 4 4 8-8M15 7h6v6" {...p} />}
    </Svg>
  );
}
