import { useEffect, useState, type ComponentProps } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import {
  Button,
  Host,
  HStack,
  Image,
  Label,
  List,
  Picker,
  Section,
  Spacer,
  Text,
  Toggle,
  VStack,
} from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityHidden,
  background,
  buttonStyle,
  contentShape,
  disabled,
  font,
  foregroundStyle,
  listStyle,
  pickerStyle,
  scrollContentBackground,
  shapes,
  tag,
  tint,
} from '@expo/ui/swift-ui/modifiers';

import AppleWeatherKitModule from '../../../modules/apple-weatherkit/src/AppleWeatherKitModule';
import type { WeatherKitAttribution } from '../../../modules/apple-weatherkit/src/AppleWeatherKit.types';
import { TRANSPARENT } from '@/constants/theme';
import { CLIMATE_MESSAGES, RIDE_LENGTH_MESSAGES, describeClimateAdjustment } from '@/domain';
import { useResolvedTempUnit } from '@/hooks/settings-context';
import { useWheelyColors } from '@/hooks/use-theme';
import {
  APPEARANCE_LABELS,
  APPEARANCE_VALUES,
  EXPOSURE_LABELS,
  EXPOSURE_VALUES,
  PRIVACY_POLICY_URL,
  RIDE_DURATION_LABELS,
  RIDE_DURATION_VALUES,
  TEMP_UNIT_LABELS,
  TEMP_UNIT_VALUES,
  type ExposureLevel,
  type RideDuration,
  type SettingsFormProps,
} from './settings-form.types';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: TRANSPARENT,
  },
  listHost: {
    flex: 1,
    backgroundColor: TRANSPARENT,
  },
});

/**
 * Apple's required WeatherKit attribution data (legal link). Credits-only:
 * failures (unlinked module, network error) resolve to null silently.
 */
function useWeatherAttribution(): WeatherKitAttribution | null {
  const [attribution, setAttribution] = useState<WeatherKitAttribution | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!AppleWeatherKitModule) return;
    AppleWeatherKitModule.attribution()
      .then((result) => {
        if (!cancelled) setAttribution(result);
      })
      .catch(() => {
        /* credits-only section; ignore failures */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return attribution;
}

function ExternalLinkRow({
  title,
  systemImage,
  url,
}: Readonly<{
  title: string;
  systemImage: NonNullable<ComponentProps<typeof Label>['systemImage']>;
  url: string;
}>) {
  return (
    <Button
      modifiers={[buttonStyle('plain'), accessibilityAddTraits(['isLink'])]}
      onPress={() => {
        Linking.openURL(url).catch(() => {
          /* row is a courtesy link; ignore failures */
        });
      }}
    >
      <HStack modifiers={[contentShape(shapes.rectangle())]}>
        <Label title={title} systemImage={systemImage} />
        <Spacer />
        <Image
          systemName="arrow.up.right"
          size={13}
          modifiers={[
            foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
            accessibilityHidden(true),
          ]}
        />
      </HStack>
    </Button>
  );
}

function HomeClimateSectionIOS({
  homeOn,
  homeLabel,
  homeHint,
  canSetHome,
  exposureLevel,
  accentColor,
  onSetHome,
  onClearHome,
  onChangeHome,
  onExposureChange,
}: Readonly<{
  homeOn: boolean;
  homeLabel: string | null;
  homeHint: string;
  canSetHome: boolean;
  exposureLevel: ExposureLevel;
  accentColor: string;
  onSetHome: () => void;
  onClearHome: () => void;
  onChangeHome: () => void;
  onExposureChange: (level: ExposureLevel) => void;
}>) {
  return (
    <Section title="Home climate" footer={<Text>{homeHint}</Text>}>
      <Toggle
        isOn={homeOn}
        onIsOnChange={(value: boolean) => {
          if (value && canSetHome && !homeOn) onSetHome();
          else if (!value && homeOn) onClearHome();
        }}
        modifiers={[disabled(!homeOn && !canSetHome), tint(accentColor)]}
      >
        <Text>{CLIMATE_MESSAGES.TOGGLE}</Text>
      </Toggle>
      {/* Names the home and opens search to change it, like a Settings.app
          detail row, instead of toggling off, moving, and toggling back on. */}
      {homeOn && homeLabel && (
        <Button modifiers={[buttonStyle('plain')]} onPress={onChangeHome}>
          {/* Without a content shape only the text and chevron take taps; the
              gap between them read as a dead row. */}
          <HStack modifiers={[contentShape(shapes.rectangle())]}>
            <Text>{CLIMATE_MESSAGES.LOCATION}</Text>
            <Spacer />
            <Text modifiers={[foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>
              {homeLabel}
            </Text>
            <Image
              systemName="chevron.right"
              size={13}
              modifiers={[
                foregroundStyle({ type: 'hierarchical', style: 'tertiary' }),
                accessibilityHidden(true),
              ]}
            />
          </HStack>
        </Button>
      )}
      {/* One row: the question captions the picker. As its own row, plain
          text in a grouped list reads as something to tap. */}
      {homeOn && (
        <VStack alignment="leading" spacing={8}>
          <Text
            modifiers={[
              font({ textStyle: 'subheadline' }),
              foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
            ]}
          >
            {CLIMATE_MESSAGES.QUESTION}
          </Text>
          <Picker
            label={CLIMATE_MESSAGES.QUESTION}
            selection={exposureLevel}
            onSelectionChange={(value) => {
              onExposureChange(value);
            }}
            modifiers={[pickerStyle('segmented')]}
          >
            {EXPOSURE_VALUES.map((level, index) => (
              <Text key={level} modifiers={[tag(level)]}>
                {EXPOSURE_LABELS[index]}
              </Text>
            ))}
          </Picker>
        </VStack>
      )}
    </Section>
  );
}

function RideWindowSectionIOS({
  rideDuration,
  onRideDurationChange,
  nightRiding,
  onNightRidingChange,
  accentColor,
}: Readonly<{
  rideDuration: RideDuration;
  onRideDurationChange: (value: RideDuration) => void;
  nightRiding: boolean;
  onNightRidingChange: (value: boolean) => void;
  accentColor: string;
}>) {
  return (
    <Section
      title={RIDE_LENGTH_MESSAGES.SECTION}
      footer={<Text>{RIDE_LENGTH_MESSAGES.FOOTER(nightRiding)}</Text>}
    >
      {/* Seven lengths don't fit a segmented control. A menu row shows the
          choice like Settings.app does; secondary tint keeps the value
          gray like the Location row rather than the accent color. */}
      <Picker
        label={RIDE_LENGTH_MESSAGES.ROW}
        selection={rideDuration}
        onSelectionChange={(value) => {
          onRideDurationChange(value);
        }}
        modifiers={[pickerStyle('menu'), tint({ type: 'hierarchical', style: 'secondary' })]}
      >
        {RIDE_DURATION_VALUES.map((value, index) => (
          <Text key={value} modifiers={[tag(value)]}>
            {RIDE_DURATION_LABELS[index]}
          </Text>
        ))}
      </Picker>
      <Toggle
        isOn={nightRiding}
        onIsOnChange={(value: boolean) => {
          onNightRidingChange(value);
        }}
        modifiers={[tint(accentColor)]}
      >
        <Text>{RIDE_LENGTH_MESSAGES.NIGHT_RIDING}</Text>
      </Toggle>
    </Section>
  );
}

/**
 * iOS settings body — a native SwiftUI inset-grouped List (matching the
 * location search screen) with segmented pickers, the home-climate toggle,
 * and a combined credits section.
 */
export function SettingsForm({
  appearance,
  onAppearanceChange,
  tempUnit,
  onTempUnitChange,
  rideDuration,
  onRideDurationChange,
  nightRiding,
  onNightRidingChange,
  exposureLevel,
  onExposureChange,
  homeBaseline,
  homeLabel,
  activeLabel,
  homeAutoFromSearch,
  canSetHome,
  onSetHome,
  onClearHome,
  onChangeHome,
}: Readonly<SettingsFormProps>) {
  const c = useWheelyColors();
  const attribution = useWeatherAttribution();
  const unit = useResolvedTempUnit();
  const homeOn = !!homeLabel;
  // On: what the setting does, in ride-day temperatures. Off: how to use it.
  const homeHint = homeOn
    ? [
        ...describeClimateAdjustment(homeBaseline, exposureLevel, unit, homeLabel),
        ...(homeAutoFromSearch ? [CLIMATE_MESSAGES.AUTO_FROM_SEARCH] : []),
      ].join(' ')
    : CLIMATE_MESSAGES.HINT_OFF(activeLabel);

  return (
    <View style={styles.container}>
      <Host style={styles.listHost}>
        <List
          modifiers={[
            listStyle('insetGrouped'),
            // The app's paper instead of the system's grouped grey.
            scrollContentBackground('hidden'),
            background(c.background),
          ]}
        >
          <Section title="Appearance">
            <Picker
              label="Appearance"
              selection={appearance}
              onSelectionChange={(value) => {
                onAppearanceChange(value);
              }}
              modifiers={[pickerStyle('segmented')]}
            >
              {APPEARANCE_VALUES.map((value, index) => (
                <Text key={value} modifiers={[tag(value)]}>
                  {APPEARANCE_LABELS[index]}
                </Text>
              ))}
            </Picker>
          </Section>

          <Section title="Units">
            <Picker
              label="Temperature unit"
              selection={tempUnit}
              onSelectionChange={(value) => {
                onTempUnitChange(value);
              }}
              modifiers={[pickerStyle('segmented')]}
            >
              {TEMP_UNIT_VALUES.map((value, index) => (
                <Text key={value} modifiers={[tag(value)]}>
                  {TEMP_UNIT_LABELS[index]}
                </Text>
              ))}
            </Picker>
          </Section>

          <RideWindowSectionIOS
            rideDuration={rideDuration}
            onRideDurationChange={onRideDurationChange}
            nightRiding={nightRiding}
            onNightRidingChange={onNightRidingChange}
            accentColor={c.accent}
          />

          <HomeClimateSectionIOS
            homeOn={homeOn}
            homeLabel={homeLabel}
            homeHint={homeHint}
            canSetHome={canSetHome}
            exposureLevel={exposureLevel}
            accentColor={c.accent}
            onSetHome={onSetHome}
            onClearHome={onClearHome}
            onChangeHome={onChangeHome}
            onExposureChange={onExposureChange}
          />

          <Section>
            <ExternalLinkRow
              title="Privacy policy"
              systemImage="hand.raised"
              url={PRIVACY_POLICY_URL}
            />
          </Section>

          <Section
            title="Credits"
            footer={
              <Text>
                Apple Weather provides forecasts and severe weather alerts. Air quality and home
                climate data by Open-Meteo.com (CC BY 4.0).
              </Text>
            }
          >
            {attribution && (
              <ExternalLinkRow
                title="Apple Weather"
                systemImage="apple.logo"
                url={attribution.legalPageURL}
              />
            )}
            <ExternalLinkRow
              title="Open-Meteo"
              systemImage="aqi.medium"
              url="https://open-meteo.com/"
            />
          </Section>
        </List>
      </Host>
    </View>
  );
}
