import { authFormStyles } from '@/components/auth/formStyles';
import { COLORS } from '@/constants/profileConfig';
import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from 'react-native';

type Props = {
  visible: boolean;
  onPress: () => void;
  disabled?: boolean;
  bothFields?: boolean;
};

export default function PasswordVisibilityButton({ visible, onPress, disabled, bothFields }: Props) {
  const target = bothFields ? 'les deux mots de passe' : 'le mot de passe';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={authFormStyles.eyeButton}
      accessibilityRole="button"
      accessibilityLabel={`${visible ? 'Masquer' : 'Afficher'} ${target}`}
      accessibilityState={{ disabled, expanded: visible }}
    >
      <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={COLORS.sub} />
    </TouchableOpacity>
  );
}
