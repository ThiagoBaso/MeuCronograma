import { IconActionButton } from './IconActionButton';

export function AddButton({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <IconActionButton label={label} icon="plus" onPress={onPress} disabled={disabled} large />;
}
