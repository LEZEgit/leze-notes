import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';

/** SF Symbol (constitution IV: native look). */
export function Icon({
  name,
  size = 22,
  color,
  weight = 'regular',
}: {
  name: SFSymbol;
  size?: number;
  color: ColorValue;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
}) {
  return <SymbolView name={name} size={size} tintColor={color} weight={weight} type="monochrome" />;
}
