/**
 * ST `util/ThemeGenerator.js` Oklch 色彩空间自适应沉浸配色提取器 (Wave 25)
 *
 * 从角色场景壁纸提取主色，经 sRGB ↔ Linear RGB ↔ Oklch 色彩空间转换生成
 * 高对比度、护眼和谐的台词染色（dialogueColor）、旁白染色（italicsColor）与强调色方案。
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface OklchColor {
  L: number;
  C: number;
  /** radians */
  h: number;
}

export interface GeneratedWallpaperThemePalette {
  dominantHex: string;
  accentHex: string;
  dialogueColor: string;
  italicsColor: string;
  isDarkBackdrop: boolean;
}

const clampByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));

export const rgbToHex = ({ r, g, b }: RgbColor): string => (
  `#${clampByte(r).toString(16).padStart(2, '0')}${clampByte(g).toString(16).padStart(2, '0')}${clampByte(b).toString(16).padStart(2, '0')}`
);

const srgbToLinear = (c: number): number => {
  const n = Math.max(0, Math.min(255, c)) / 255;
  return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
};

const linearToSrgb = (c: number): number => {
  const clamped = Math.max(0, Math.min(1, c));
  const v = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  return clampByte(v * 255);
};

export const srgbToOklch = ({ r, g, b }: RgbColor): OklchColor => {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);

  const l_ = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m_ = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s_ = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
  const bk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;

  const C = Math.sqrt(a * a + bk * bk);
  const h = Math.atan2(bk, a);
  return { L, C, h };
};

export const oklchToSrgb = ({ L, C, h }: OklchColor): RgbColor => {
  const a = C * Math.cos(h);
  const bk = C * Math.sin(h);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * bk;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * bk;
  const s_ = L - 0.0894841775 * a - 1.2914855480 * bk;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const lr = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  return {
    r: linearToSrgb(lr),
    g: linearToSrgb(lg),
    b: linearToSrgb(lb),
  };
};

/**
 * 基于提取的主色在 Oklch 色彩空间计算高可读性台词色（偏深亮饱和）与旁白斜体色（互补偏移柔和灰调），
 * 适配白底液态气泡与暗夜沉浸模式。
 */
export const generateThemePaletteFromRgb = (dominant: RgbColor): GeneratedWallpaperThemePalette => {
  const base = srgbToOklch(dominant);
  const chroma = Math.max(0.08, Math.min(0.19, base.C < 0.03 ? 0.12 : base.C * 1.25));
  const hue = base.C < 0.02 ? 0.2 : base.h; // 无彩灰壁纸默认偏暖玫瑰色调

  const accentRgb = oklchToSrgb({ L: 0.56, C: chroma, h: hue });
  // 台词色：保证在浅色气泡中清晰醒目（L ≈ 0.45）
  const dialogueRgb = oklchToSrgb({ L: 0.44, C: Math.min(0.18, chroma * 1.1), h: hue });
  // 旁白斜体色：色相旋转 +35° 并降低饱和度，视觉层次分明
  const italicsRgb = oklchToSrgb({ L: 0.52, C: Math.min(0.09, chroma * 0.55), h: hue + (35 * Math.PI) / 180 });

  return {
    dominantHex: rgbToHex(dominant),
    accentHex: rgbToHex(accentRgb),
    dialogueColor: rgbToHex(dialogueRgb),
    italicsColor: rgbToHex(italicsRgb),
    isDarkBackdrop: base.L < 0.52,
  };
};

/** 在浏览器中对壁纸 URL（dataURL / 本地同源 / CORS 图）进行 24×24 离屏降采样提取主色 */
export const extractDominantRgbFromImageUrl = (url: string): Promise<RgbColor> => new Promise((resolve, reject) => {
  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    reject(new Error('当前环境不支持图像采样'));
    return;
  }
  const img = new Image();
  if (/^(?:https?:)?\/\//i.test(url)) {
    img.crossOrigin = 'anonymous';
  }
  img.onload = () => {
    try {
      const size = 24;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('无法创建离屏画布'));
        return;
      }
      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let weightSum = 0;
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 128) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        // 偏向高饱和且非极端纯黑纯白的像素，避免暗边主导主色
        const satWeight = 0.25 + ((max - min) / 255) * 1.5;
        rSum += r * satWeight;
        gSum += g * satWeight;
        bSum += b * satWeight;
        weightSum += satWeight;
      }
      if (weightSum <= 0) {
        resolve({ r: 196, g: 92, b: 132 });
        return;
      }
      resolve({
        r: clampByte(rSum / weightSum),
        g: clampByte(gSum / weightSum),
        b: clampByte(bSum / weightSum),
      });
    } catch {
      reject(new Error('该壁纸跨域受限，无法读取像素（请使用本地上传的壁纸图片）'));
    }
  };
  img.onerror = () => reject(new Error('壁纸图片加载失败'));
  img.src = url;
});
