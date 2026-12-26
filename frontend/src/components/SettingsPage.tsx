import type { UserView } from '../api';
import type { PushPermission } from '../notifications';
import { AvatarForm } from './AvatarForm';
import { NameForm } from './NameForm';
import { Note } from './Note';
import { NotificationSettings } from './NotificationSettings';
import { Page } from './Page';
import { PaneHeader } from './PaneHeader';
import { PrivacySettings } from './PrivacySettings';
import { PasswordForm } from './PasswordForm';
import { RecoveryCodeForm } from './RecoveryCodeForm';
import { ThemeSettings } from './ThemeSettings';
import type { Theme } from '../theme';

type SettingsPageProps = {
  user: UserView;
  name?: string | null;
  version?: string;
  pending?: boolean;
  notificationPermission: PushPermission;
  theme: Theme;
  onChangeTheme: (theme: Theme) => void;
  /** Omitted where screenshots can't be blocked (iOS, web). */
  screenCaptureAllowed?: boolean;
  onChangeScreenCapture: (allowed: boolean) => void;
  onEnableNotifications: () => void;
  onSaveName: (name: string) => void;
  /** Outcome of the last password change. */
  password?: { error?: string; notice?: string };
  onChangePassword: (currentPassword: string, newPassword: string) => void;
  /** Outcome of the last recovery code change: the new code, shown once, or why it failed. */
  recovery?: { error?: string; code?: string };
  onChangeRecoveryCode: (currentPassword: string) => void;
  avatarPending?: boolean;
  avatarError?: string;
  onUploadAvatar: (file: File) => void;
  onBack: () => void;
};

export function SettingsPage({ user, avatarPending, avatarError, onUploadAvatar, name, version, pending, notificationPermission, theme, onChangeTheme, screenCaptureAllowed, onChangeScreenCapture, onEnableNotifications, onSaveName, password, onChangePassword, recovery, onChangeRecoveryCode, onBack }: SettingsPageProps) {
  return (
    <Page>
      <PaneHeader title="Settings" onBack={onBack} />
      <AvatarForm user={user} pending={avatarPending} error={avatarError} onUpload={onUploadAvatar} />
      <NameForm name={name} pending={pending} onSave={onSaveName} />
      <PasswordForm pending={pending} error={password?.error} notice={password?.notice} onSave={onChangePassword} />
      <RecoveryCodeForm pending={pending} error={recovery?.error} code={recovery?.code} onChange={onChangeRecoveryCode} />
      <NotificationSettings permission={notificationPermission} onEnable={onEnableNotifications} />
      <ThemeSettings theme={theme} onChange={onChangeTheme} />
      {screenCaptureAllowed !== undefined && <PrivacySettings screenCaptureAllowed={screenCaptureAllowed} onChangeScreenCapture={onChangeScreenCapture} />}
      {version && <Note>Version {version}</Note>}
    </Page>
  );
}
