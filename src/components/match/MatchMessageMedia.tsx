import React, { useState, useEffect } from 'react';
import { loadMatchImage, parseMatchMessageSegments, type MatchMessage } from '../../core/match/matchRooms';
export const MatchStoredImage: React.FC<{ message: MatchMessage; onOpen: (data: string) => void }> = ({ message, onOpen }) => {
  const [data, setData] = useState<string | null | undefined>();
  useEffect(() => {
    let live = true;
    void loadMatchImage(message.id).then(value => { if (live) setData(value); });
    return () => { live = false; };
  }, [message.id]);
  const label = message.imageKind === 'generated'
    ? (message.aiImageContext ? 'TA 发来的照片' : 'AI 生成图片')
    : '聊天图片';
  if (!data) return <span className="match-media-label">{data === undefined ? '图片正在加载…' : '图片在此设备上不可用'}</span>;
  return (
    <button className="match-chat-picture" type="button" aria-label={`查看大图：${label}`} onClick={() => onOpen(data)}>
      <img src={data} alt={label} loading="lazy" />
      <span>{label}</span>
    </button>
  );
};

export const matchMessageSummary = (message: MatchMessage) =>
  (message.content && matchPreviewText(message.content)) || (message.imageKind === 'generated' ? '[AI 生成图片]' : message.imageKind === 'upload' ? '[图片]' : '');

export const timeLabel = (timestamp: number): string => {
  const date = new Date(timestamp);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    : date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
};

export const matchPreviewText = (text: string): string => parseMatchMessageSegments(text).map(segment => segment.type === 'attachment' ? '[📷 附带影像]' : segment.content).join(' ');

export function highlightMatchSearch(text: string, query: string): React.ReactNode {
  const words = [...new Set(query.trim().split(/\s+/).filter(Boolean))].sort((a,b) => b.length - a.length);
  if (!words.length) return text;
  const lower = text.toLowerCase();
  const pieces: React.ReactNode[] = [];
  for (let index = 0; index < text.length;) {
    const word = words.find(value => lower.startsWith(value.toLowerCase(), index));
    if (word) { pieces.push(<mark key={index}>{text.slice(index, index + word.length)}</mark>); index += word.length; }
    else {
      const from = index++;
      while (index < text.length && !words.some(value => lower.startsWith(value.toLowerCase(), index))) index++;
      pieces.push(text.slice(from, index));
    }
  }
  return pieces;
}
