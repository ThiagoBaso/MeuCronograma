import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { usePalette } from '@/features/appearance/AppearanceProvider';

type IconActionButtonProps = {
  label: string;
  icon: ComponentProps<typeof FontAwesome>['name'];
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  large?: boolean;
};

export function IconActionButton({ label, icon, onPress, disabled = false, busy = false, large = false }: IconActionButtonProps) {
  const palette = usePalette();
  const blocked = disabled || busy;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: blocked, busy }}
    disabled={blocked} onPress={onPress}
    style={[styles.touchTarget, large && styles.large, disabled && !busy && styles.disabled]}>
    <View pointerEvents="none" style={[styles.button, large && styles.large, { backgroundColor: palette.primary }]}>
      {busy ? <ActivityIndicator accessible={false} size="small" color={palette.onPrimary} />
        : <FontAwesome name={icon} size={large ? 18 : 14} color={palette.onPrimary} />}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  touchTarget: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  button: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', elevation: 2 },
  large: { width: 52, height: 52, borderRadius: 16 },
  disabled: { opacity: 0.55 },
});
