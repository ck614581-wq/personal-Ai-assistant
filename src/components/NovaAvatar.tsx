import { useState } from 'react';

const ORB_IMAGE_URL = '/src/assets/images/nova_orb_emblem_1798035681487.jpg';

interface NovaAvatarProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<NovaAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-16 h-16',
  xl: 'w-24 h-24',
};

export function NovaAvatar({ size = 'sm', className = '' }: NovaAvatarProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative rounded-full overflow-hidden shrink-0 bg-[#050508] ring-1 ring-white/12 flex items-center justify-center ${SIZE_CLASSES[size]} ${className}`}
    >
      {failed ? (
        <div
          className="w-full h-full bg-gradient-to-br from-blue-500 via-indigo-600 to-violet-600 flex items-center justify-center"
          aria-hidden="true"
        >
          <span className="font-display font-bold text-white/95 text-[42%] leading-none">N</span>
        </div>
      ) : (
        <img
          src={ORB_IMAGE_URL}
          alt="NOVA AI emblem"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover scale-125"
        />
      )}
    </div>
  );
}
