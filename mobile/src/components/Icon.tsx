import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type IconName = 'tests' | 'groups' | 'athletes' | 'sessions' | 'search' | 'bell' | 'plus' | 'chevron' | 'bolt' | 'lock' | 'play' | 'filter' | 'sort' | 'trend' | 'edit' | 'camera' | 'sparkle' | 'shield' | 'target' | 'check' | 'alert' | 'doc' | 'share' | 'upload' | 'download' | 'crown';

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
      {name === 'edit' && <Path d="M4 20h4L19 9a2.8 2.8 0 00-4-4L4 16zM13.5 6.5l4 4" {...p} />}
      {name === 'camera' && (<><Path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z" {...p} /><Circle cx={12} cy={13} r={3.5} {...p} /></>)}
      {name === 'sparkle' && (<><Path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" {...p} /><Path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" {...p} /></>)}
      {name === 'shield' && <Path d="M12 3l7.5 3v5.5c0 4.5-3.2 8-7.5 9.5-4.3-1.5-7.5-5-7.5-9.5V6z" {...p} />}
      {name === 'target' && (<><Circle cx={12} cy={12} r={8} {...p} /><Circle cx={12} cy={12} r={4} {...p} /><Circle cx={12} cy={12} r={0.8} {...p} /></>)}
      {name === 'check' && <Path d="M5 12.5l4.5 4.5L19 7.5" {...p} />}
      {name === 'alert' && (<><Path d="M12 4l9 16H3z" {...p} /><Path d="M12 10v4.5M12 17.5v.1" {...p} /></>)}
      {name === 'share' && (<><Path d="M12 3v12M7.5 7.5L12 3l4.5 4.5" {...p} /><Path d="M5 12v7.5h14V12" {...p} /></>)}
      {name === 'upload' && (<><Path d="M12 16V4M7.5 8.5L12 4l4.5 4.5" {...p} /><Path d="M4 16v4h16v-4" {...p} /></>)}
      {name === 'download' && (<><Path d="M12 4v12M7.5 11.5L12 16l4.5-4.5" {...p} /><Path d="M4 16v4h16v-4" {...p} /></>)}
      {name === 'crown' && <Path d="M4 18h16l1-10-5 4-4-6-4 6-5-4z" {...p} />}
      {name === 'doc' && (<><Path d="M6 3h8l4 4v14H6z" {...p} /><Path d="M14 3v4h4M9 12h6M9 16h6" {...p} /></>)}
    </Svg>
  );
}
