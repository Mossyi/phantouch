import { useRef, useState } from 'react';
import { exportBinaryFile } from '../../core/ui/exportFile';
import React from 'react';
import { Download, X } from 'lucide-react';
export const MatchImageViewer: React.FC<{ image: string; close: () => void }> = ({ image, close }) => {
  const running = useRef(false);
  const [status, setStatus] = useState('');
  const saveImage = async () => {
    if (running.current) return;
    running.current = true;
    setStatus('正在准备图片…');
    try {
      const blob = await (await fetch(image)).blob();
      const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
      await exportBinaryFile('match-photo-' + Date.now() + '.' + ext, blob);
      setStatus('');
    } catch { setStatus('保存图片失败，请重试。'); }
    finally { running.current = false; }
  };
  return (
    <>
      <div className="match-image-viewer-bar">
        <button type="button" className="match-image-save" aria-label="保存图片到本地" onClick={saveImage}>
          <Download size={16} /> 保存图片
        </button>
        <button type="button" aria-label="关闭图片预览" onClick={close}><X size={22} /></button>
      </div>
      {status && <p role="status">{status}</p>}
      <img src={image} alt="聊天大图" />
    </>
  );
};

