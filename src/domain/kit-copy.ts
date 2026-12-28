import { formatTemperature, formatWindSpeed, type TempUnit } from '../utils/temperature';
import { fullHourLabel } from '../utils/timeFormat';
import type { KitReason, KitTiming, KitZone } from './kit-plan';

/**
 * Gear tips return a structured shape so the UI can render glanceable rows.
 * Each tip yields { items: [{ icon, label }] }.
 * Ride Kit is clothing-only: no hydration, food, or route guidance. Sleeve
 * and leg lengths are made explicit in labels so the rider sees the decision
 * at a glance. `outer` marks the warmth and wind layers, of which a kit takes
 * one (see mergeTipItems in gear.ts); rain layers aren't marked, since a
 * jacket worn for warmth doesn't keep the rain out.
 */
export const GEAR_TIPS = {
  CASUAL: {
    FREEZING: {
      items: [
        { slot: 'top', icon: 'LongSleeveShirt', label: 'Thermal base layer' },
        { icon: 'Jacket', label: 'Insulated jacket', outer: true },
        { slot: 'bottom', icon: 'Pants', label: 'Long pants' },
        { icon: 'Hand', label: 'Insulated gloves' },
        { icon: 'WoolCap', label: 'Wool cap and ear coverage' },
      ],
    },
    COLD: {
      items: [
        { slot: 'top', icon: 'LongSleeveShirt', label: 'Long-sleeve top' },
        { icon: 'Jacket', label: 'Jacket', outer: true },
        { slot: 'bottom', icon: 'Pants', label: 'Long pants' },
        { icon: 'Hand', label: 'Gloves' },
        { icon: 'WoolCap', label: 'Wool cap' },
      ],
    },
    COOL: {
      items: [
        { slot: 'top', icon: 'LongSleeveShirt', label: 'Long sleeves or hoodie' },
        { slot: 'bottom', icon: 'Pants', label: 'Pants or heavier shorts' },
        // Under 55°F a rider's own speed makes bare fingers numb.
        { icon: 'Hand', label: 'Light gloves' },
      ],
    },
    MILD_COOL: {
      items: [
        {
          slot: 'top',
          icon: 'Shirt',
          label: 'Short or light long sleeve',
        },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts or light pants' },
      ],
    },
    HOT: {
      items: [
        { slot: 'top', icon: 'Shirt', label: 'Short-sleeve top' },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts' },
      ],
    },
    SCORCHING: {
      items: [
        { slot: 'top', icon: 'Shirt', label: 'Light short-sleeve top' },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts' },
      ],
    },
    NEUTRAL: {
      items: [
        { slot: 'top', icon: 'Shirt', label: 'Short-sleeve top' },
        { slot: 'bottom', icon: 'CasualShorts', label: 'Shorts' },
      ],
    },
    TEMP_SWING: {
      items: [{ icon: 'Thermometer', label: 'Removable layer', outer: true }],
    },
    RAIN_HIGH: {
      items: [{ icon: 'Jacket', label: 'Rain jacket' }],
    },
    RAIN_POSSIBLE: {
      items: [{ icon: 'Jacket', label: 'Quick-dry layer' }],
    },
    WET_ROADS: {
      items: [{ icon: 'Jacket', label: 'Splash jacket' }],
    },
    WINDY: {
      items: [{ icon: 'Jacket', label: 'Windbreaker', outer: true }],
    },
    UV_EXTREME: {
      items: [
        { icon: 'Sunscreen', label: 'Sunscreen' },
        { icon: 'Glasses', label: 'Sunglasses' },
      ],
    },
    UV_HIGH: {
      items: [{ icon: 'Sunscreen', label: 'Sunscreen' }],
    },
    MUGGY: {
      items: [{ slot: 'top', icon: 'Shirt', label: 'Wicking top' }],
    },
  },
  PRO: {
    FREEZING: {
      items: [
        { icon: 'LongSleeveShirt', label: 'Thermal base layer' },
        { icon: 'CyclingJacket', label: 'Insulated jacket', outer: true },
        { slot: 'bottom', icon: 'BibTights', label: 'Winter bib tights' },
        { icon: 'ShoeCovers', label: 'Shoe covers' },
        { icon: 'CyclingGloves', label: 'Heavy full-finger gloves' },
        { icon: 'Balaclava', label: 'Ear and face coverage' },
      ],
    },
    COLD: {
      items: [
        { icon: 'LongSleeveShirt', label: 'Long-sleeve base layer' },
        { slot: 'top', icon: 'LongSleeveJersey', label: 'Long-sleeve jersey' },
        { slot: 'bottom', icon: 'BibTights', label: 'Thermal bib tights' },
        { icon: 'CyclingGloves', label: 'Full-finger gloves' },
        { icon: 'CyclingJacket', label: 'Vest or jacket', outer: true },
        // Ears go first at speed in the cold; a thin cap fits under a helmet.
        { icon: 'WoolCap', label: 'Skull cap or headband' },
      ],
    },
    COOL: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Short-sleeve jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
        { icon: 'ArmWarmers', label: 'Arm warmers' },
        { icon: 'KneeWarmers', label: 'Knee warmers' },
        { icon: 'Gilet', label: 'Gilet', outer: true },
        { icon: 'CyclingGloves', label: 'Light full-finger gloves' },
      ],
    },
    MILD_COOL: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Short-sleeve jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
        { icon: 'ArmWarmers', label: 'Arm warmers' },
      ],
    },
    HOT: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Lightweight jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
      ],
    },
    SCORCHING: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Lightweight jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
      ],
    },
    NEUTRAL: {
      items: [
        { slot: 'top', icon: 'Jersey', label: 'Short-sleeve jersey' },
        { slot: 'bottom', icon: 'BibShorts', label: 'Bib shorts' },
      ],
    },
    TEMP_SWING: {
      items: [{ icon: 'Gilet', label: 'Gilet', outer: true }],
    },
    RAIN_HIGH: {
      items: [
        { icon: 'CyclingJacket', label: 'Rain jacket' },
        { icon: 'ShoeCovers', label: 'Shoe covers' },
      ],
    },
    RAIN_POSSIBLE: {
      items: [{ icon: 'CyclingJacket', label: 'Packable rain shell' }],
    },
    WET_ROADS: {
      items: [
        { icon: 'ShoeCovers', label: 'Shoe covers' },
        { icon: 'CyclingJacket', label: 'Rain shell' },
      ],
    },
    WINDY: {
      items: [{ icon: 'Gilet', label: 'Wind vest', outer: true }],
    },
    UV_EXTREME: {
      items: [
        { icon: 'Sunscreen', label: 'Sunscreen' },
        { icon: 'CyclingGlasses', label: 'Sunglasses' },
      ],
    },
    UV_HIGH: {
      items: [{ icon: 'Sunscreen', label: 'Sunscreen' }],
    },
    MUGGY: {
      items: [{ icon: 'BaseLayer', label: 'Mesh base layer' }],
    },
  },
};

/** Row labels down the kit card: body zones head to toe, then the shelves. */
export const KIT_ZONE_LABELS: Record<KitZone | 'pack' | 'prep', string> = {
  head: 'Head',
  torso: 'Torso',
  arms: 'Arms',
  hands: 'Hands',
  legs: 'Legs',
  feet: 'Feet',
  pack: 'Pack',
  prep: 'Before you go',
};

/** Why an item is in the kit: "46° start", "17 mph wind", "40% chance of rain". */
export function formatKitReason(reason: KitReason, unit: TempUnit): string {
  switch (reason.kind) {
    case 'cold': {
      const temperature = formatTemperature(reason.temperature, unit);
      if (reason.when === 'low') return `Low of ${temperature}`;
      return `${temperature} ${reason.when}`;
    }
    case 'swing': {
      // A difference, not a reading: no 32° offset in Celsius.
      const degrees = unit === 'celsius' ? (reason.degrees * 5) / 9 : reason.degrees;
      return `${Math.round(degrees)}° swing`;
    }
    case 'rain': {
      return `${Math.round(reason.chance)}% chance of ${reason.snow ? 'snow' : 'rain'}`;
    }
    case 'wetRoads': {
      return 'Wet roads';
    }
    case 'wind': {
      return `${formatWindSpeed(reason.speed, unit)} ${reason.gusts ? 'gusts' : 'wind'}`;
    }
    case 'uv': {
      return `UV ${Math.round(reason.index)}`;
    }
    case 'muggy': {
      return `${formatTemperature(reason.dewpoint, unit)} dew point`;
    }
  }
}

/** When a removable piece is worn: "Off by 11 AM", "Off 10 AM–5 PM". */
export function formatKitTiming(timing: KitTiming): string {
  switch (timing.kind) {
    case 'offBy': {
      return `Off by ${fullHourLabel(timing.hour)}`;
    }
    case 'offBetween': {
      return `Off ${fullHourLabel(timing.from)}–${fullHourLabel(timing.to)}`;
    }
    case 'onBy': {
      return `On by ${fullHourLabel(timing.hour)}`;
    }
    case 'only': {
      return `${fullHourLabel(timing.from)}–${fullHourLabel(timing.to)} only`;
    }
  }
}
