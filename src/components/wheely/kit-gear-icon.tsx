import {
  Image,
  View,
  Platform,
  StyleSheet,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SymbolView, type SFSymbol } from 'expo-symbols';

import kitSheet from '@/assets/images/riso/kit.png';

import { CloudRain, Snowflake, Sun, Umbrella, Wind, type IconComponent } from './icons';
import { KIT_CELLS, KIT_COLUMNS, KIT_ROWS } from './kit-icon-cells';
import { resolveKitIcon, type KitWeatherKey } from './kit-icon-keys';

interface KitGearIconProps {
  iconKey: string;
  size: number;
  color: string;
  style?: StyleProp<ViewStyle>;
}

/** Weather tips: the app's icon set on web and Android, the matching SF Symbol on iOS. */
const WEATHER_GLYPHS: Record<KitWeatherKey, { icon: IconComponent; sf: SFSymbol }> = {
  Sun: { icon: Sun, sf: 'sun.max.fill' },
  CloudRain: { icon: CloudRain, sf: 'cloud.rain.fill' },
  Umbrella: { icon: Umbrella, sf: 'umbrella.fill' },
  Wind: { icon: Wind, sf: 'wind' },
  Snowflake: { icon: Snowflake, sf: 'snowflake' },
};

// Crop a single static drawing from the shared ink sheet.
export function KitGearIcon({ iconKey, size, color, style }: Readonly<KitGearIconProps>) {
  const resolved = resolveKitIcon(iconKey);
  if (resolved.kind === 'weather') {
    const { icon: WeatherIcon, sf } = WEATHER_GLYPHS[resolved.key];
    return Platform.OS === 'ios' ? (
      <SymbolView name={sf} size={size} tintColor={color} style={style} />
    ) : (
      <WeatherIcon size={size} color={color} fill={color} style={style} />
    );
  }
  const cell = KIT_CELLS[resolved.kind === 'kit' ? resolved.name : 'Shirt'];
  return (
    <View style={[styles.crop, { width: size, height: size }, style]} accessible={false}>
      <Image
        accessible={false}
        source={kitSheet}
        fadeDuration={0}
        resizeMode="stretch"
        style={[
          styles.sheet,
          {
            width: KIT_COLUMNS * size,
            height: KIT_ROWS * size,
            left: -(cell % KIT_COLUMNS) * size,
            top: -Math.floor(cell / KIT_COLUMNS) * size,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  crop: { overflow: 'hidden' },
  sheet: {
    position: 'absolute',
    ...(Platform.OS === 'web' ? ({ imageRendering: 'pixelated' } as ImageStyle) : {}),
  },
});
