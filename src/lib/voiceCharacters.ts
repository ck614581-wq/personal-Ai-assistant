import alexAvatar from '../assets/images/voice_avatar_alex_1798039062031.jpg';
import davidAvatar from '../assets/images/voice_avatar_david_1798039060965.jpg';
import sophiaAvatar from '../assets/images/voice_avatar_sophia_1798039063101.jpg';
import emmaAvatar from '../assets/images/voice_avatar_emma_1798039065717.jpg';

export type NovaVoiceName = 'Puck' | 'Charon' | 'Kore' | 'Zephyr';

export type VoiceGender = 'male' | 'female';

export interface VoiceCharacter {
  id: 'alex' | 'david' | 'sophia' | 'emma';
  name: string;
  gender: VoiceGender;
  geminiVoice: NovaVoiceName;
  tagline: string;
  description: string;
  avatar: string;
  previewText: string;
  accentRing: string;
}

export const VOICE_CHARACTERS: VoiceCharacter[] = [
  {
    id: 'alex',
    name: 'Alex',
    gender: 'male',
    geminiVoice: 'Puck',
    tagline: 'Friendly & conversational',
    description: 'Natural, friendly, conversational male voice.',
    avatar: alexAvatar,
    previewText:
      "Hey there! I'm Alex. Think of me as your everyday teammate—ready to talk things through naturally whenever you need a hand.",
    accentRing: 'ring-blue-400/50',
  },
  {
    id: 'david',
    name: 'David',
    gender: 'male',
    geminiVoice: 'Charon',
    tagline: 'Deep & calm',
    description: 'Deep, mature, calm and professional male voice.',
    avatar: davidAvatar,
    previewText:
      "Hello, I'm David. I'm here whenever you want calm, steady focus and clear guidance on what matters most.",
    accentRing: 'ring-indigo-400/50',
  },
  {
    id: 'sophia',
    name: 'Sophia',
    gender: 'female',
    geminiVoice: 'Kore',
    tagline: 'Warm & soft',
    description: 'Warm, soft, natural and friendly female voice.',
    avatar: sophiaAvatar,
    previewText:
      "Hi there, I'm Sophia. I'm so glad we're talking—let's take your ideas one calm, thoughtful step at a time.",
    accentRing: 'ring-violet-400/50',
  },
  {
    id: 'emma',
    name: 'Emma',
    gender: 'female',
    geminiVoice: 'Zephyr',
    tagline: 'Energetic & expressive',
    description: 'Energetic, expressive, confident female voice.',
    avatar: emmaAvatar,
    previewText:
      "Hey! I'm Emma! Let's jump right in, spark some great ideas, and keep your momentum moving forward.",
    accentRing: 'ring-sky-400/50',
  },
];

export const MALE_VOICE_CHARACTERS = VOICE_CHARACTERS.filter((v) => v.gender === 'male');
export const FEMALE_VOICE_CHARACTERS = VOICE_CHARACTERS.filter((v) => v.gender === 'female');

export const DEFAULT_VOICE_NAME: NovaVoiceName = 'Kore';

export function isValidVoiceName(value: unknown): value is NovaVoiceName {
  return VOICE_CHARACTERS.some((v) => v.geminiVoice === value);
}

export function getVoiceCharacter(voice: NovaVoiceName): VoiceCharacter {
  return VOICE_CHARACTERS.find((v) => v.geminiVoice === voice) ?? VOICE_CHARACTERS[2];
}
