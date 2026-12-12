import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface ProfilePhotoControlProps {
  onFlashNotice: (msg: string) => void;
  size?: 'sm' | 'md';
  showTextActions?: boolean;
}

export const ProfilePhotoControl: React.FC<ProfilePhotoControlProps> = ({
  onFlashNotice,
  size = 'md',
  showTextActions = true,
}) => {
  const { user, profile, updateAvatar, removeAvatar } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setImgFailed(false);
  }, [profile?.avatarUrl]);

  if (!user) return null;

  const displayName = profile?.displayName?.trim() || user.email || 'Cadence Member';
  const initial = displayName.charAt(0).toUpperCase() || 'C';
  const hasPhoto = Boolean(profile?.avatarUrl) && !imgFailed;
  const dim = size === 'sm' ? 'w-10 h-10' : 'w-12 h-12';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    const { error } = await updateAvatar(file);
    setUploading(false);
    if (error) {
      onFlashNotice(error);
    } else {
      onFlashNotice('Profile picture updated.');
    }
  };

  const handleRemove = async () => {
    if (uploading) return;
    setUploading(true);
    const { error } = await removeAvatar();
    setUploading(false);
    if (error) {
      onFlashNotice(error);
    } else {
      onFlashNotice('Profile picture removed.');
    }
  };

  return (
    <div className="flex items-center gap-sm flex-shrink-0">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/*"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Choose profile picture"
      />

      <button
        type="button"
        disabled={uploading}
        onClick={() => inputRef.current?.click()}
        aria-label={hasPhoto ? 'Change profile picture' : 'Add profile picture'}
        title={hasPhoto ? 'Change profile picture' : 'Upload profile picture'}
        className={`relative ${dim} rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-signal flex items-center justify-center transition-colors group disabled:opacity-60`}
      >
        {hasPhoto ? (
          <img
            src={profile?.avatarUrl}
            alt={displayName}
            onError={() => setImgFailed(true)}
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <span className="font-display text-headline-md text-light-primary dark:text-dark-signal leading-none select-none">
            {initial}
          </span>
        )}

        <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline flex items-center justify-center text-light-ink-secondary dark:text-dark-ink-secondary group-hover:text-light-primary dark:group-hover:text-dark-signal shadow-sm">
          {uploading ? (
            <Loader2 className="w-2.5 h-2.5 animate-spin" />
          ) : (
            <Camera className="w-2.5 h-2.5" />
          )}
        </span>
      </button>

      {showTextActions && (
        <div className="flex items-center gap-xs">
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="px-sm py-1 rounded-full bg-light-surface-well dark:bg-dark-surface-well border border-light-outline dark:border-dark-outline font-label text-[11px] text-light-on-surface dark:text-dark-on-surface hover:border-light-ink-muted transition-colors disabled:opacity-50"
          >
            {uploading ? 'Saving…' : hasPhoto ? 'Change Photo' : 'Add Photo'}
          </button>
          {hasPhoto && (
            <button
              type="button"
              disabled={uploading}
              onClick={handleRemove}
              aria-label="Remove profile picture"
              title="Remove profile picture"
              className="p-1.5 rounded-full text-light-ink-muted dark:text-dark-ink-muted hover:text-light-primary dark:hover:text-dark-signal transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
