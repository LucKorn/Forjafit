import React, {createContext,useContext,useMemo} from 'react';
import { COLORS, LIGHT_COLORS } from './colors';
export const ThemeContext=createContext(COLORS);
export const paletteFor=theme=>theme==='light'?LIGHT_COLORS:COLORS;
export function useThemeStyles(factory){
  const colors=useContext(ThemeContext);
  const styles=useMemo(()=>factory(colors),[colors,factory]);
  return {colors,styles};
}
