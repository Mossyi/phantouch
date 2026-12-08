import React, {useEffect,useState} from 'react';
import {loadMatchImage} from '../../core/match/matchRooms';
import { MATCH_CHAT_AVATAR_GRID, type MatchProfile } from '../../core/match/matchProfiles';
import menIllustrated from '../../assets/match/match-avatars-men-illustrated.jpg';
import menPhoto from '../../assets/match/match-avatars-men-photo.jpg';
import menRoster from '../../assets/match/match-avatars-men-roster.jpg';
import womenIllustrated from '../../assets/match/match-avatars-women-illustrated.jpg';
import womenPhoto from '../../assets/match/match-avatars-women-photo.jpg';
import womenReference from '../../assets/match/match-avatars-women-reference.jpg';
import chatRoster from '../../assets/match/match-avatars-chat-roster.jpg';

const AVATAR_ATLASES = {
  男: { illustrated: menIllustrated, photo: menPhoto },
  女: { illustrated: womenIllustrated, photo: womenPhoto },
} as const;

export const resolveMatchAvatarAtlas = (profile: MatchProfile): {
  atlas: string;
  cols: number;
  rows: number;
  cell: number;
} => {
  const [style, cell] = profile.avatar;
  const [cols, rows] = style === 'chat-roster' ? MATCH_CHAT_AVATAR_GRID
    : style === 'women-reference' ? [8, 5] : [4, 4];
  const atlas = style === 'chat-roster' ? chatRoster
    : style === 'men-roster' ? menRoster
    : style === 'women-reference' ? womenReference
    : AVATAR_ATLASES[profile.gender][style];
  return { atlas, cols, rows, cell };
};

export const MatchAvatar = React.memo(function MatchAvatar({
  profile,
  size = 'md',
}: { profile: MatchProfile; size?: 'sm' | 'md' | 'lg' }) {
  const { atlas, cols, rows, cell } = resolveMatchAvatarAtlas(profile);
  const [stored,setStored]=useState<{id:string;data:string}|null>(null);
  useEffect(()=>{let alive=true;const id=profile.avatarImageId;if(id) void loadMatchImage(id).then(data=>{if(alive&&data)setStored({id,data});}).catch(()=>{});return()=>{alive=false;};},[profile.avatarImageId]);
  const portrait = stored?.id === profile.avatarImageId ? stored?.data : undefined;
  const x = (cell % cols) * 100 / Math.max(1, cols - 1);
  const y = Math.floor(cell / cols) * 100 / Math.max(1, rows - 1);
  return (
    <span
      className={`match-avatar${size !== 'md' ? ` match-avatar-${size}` : ''}`}
      aria-hidden="true"
      style={{ backgroundColor: profile.color }}
    >
      {Array.from(profile.name).at(-1) ?? ''}
      {portrait ? <img className="match-avatar-portrait match-custom-avatar" src={portrait} alt="" /> : (!profile.isCustom||profile.avatarAtlas) && <span
        className="match-avatar-portrait"
        style={{
          backgroundImage: `url("${atlas}")`,
          backgroundSize: `${cols * 100}% ${rows * 100}%`,
          backgroundPosition: `${x}% ${y}%`,
        }}
      />}
    </span>
  );
});

/**
 * 将图集中的单个匹配角色头像裁剪为 256x256 JPEG Data URL，用于「一键转为酒馆角色卡」保留原立绘头像。
 */
export const extractMatchAvatarDataUrl = async (profile: MatchProfile, size = 256): Promise<string | undefined> => {
  if(profile.isCustom&&profile.avatarImageId){const image=await loadMatchImage(profile.avatarImageId);if(image)return image;}
  if(profile.isCustom&&!profile.avatarAtlas)return undefined;
  if (typeof document === 'undefined' || typeof Image === 'undefined') return undefined;
  const { atlas, cols, rows, cell } = resolveMatchAvatarAtlas(profile);
  const col = cell % cols;
  const row = Math.floor(cell / cols);
  return await new Promise<string | undefined>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const cellW = img.naturalWidth / cols;
        const cellH = img.naturalHeight / rows;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.fillStyle = profile.color;
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, col * cellW, row * cellH, cellW, cellH, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        canvas.width = 1;
        canvas.height = 1;
        resolve(dataUrl.length <= (size > 256 ? 800_000 : 280_000) ? dataUrl : undefined);
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = atlas;
  });
};
