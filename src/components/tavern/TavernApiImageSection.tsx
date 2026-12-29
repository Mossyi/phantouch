import React, { useState } from 'react';
import { Check, Image as ImageIcon, RefreshCw } from 'lucide-react';
import {
  getTavernImageCredentialScope,
  VOLCENGINE_PLAN_IMAGE_BASE_URL,
  VOLCENGINE_PLAN_IMAGE_MODEL,
} from '../../core/tavern/tavernData';
import type { TavernImageModelConfig } from '../../core/tavern/tavernTypes';
import {
  loadTavernImageCaptionConfig,
  saveTavernImageCaptionConfig,
  TAVERN_CAPTION_PRESETS,
  type TavernCaptionPresetId,
  type TavernImageCaptionConfig,
} from '../../core/tavern/tavernImageCaption';
import {
  COMFYUI_DEFAULT_SAMPLER,
  COMFYUI_DEFAULT_SCHEDULER,
  DEFAULT_SILICONFLOW_IMAGE_MODEL,
  DEFAULT_SILICONFLOW_IMAGE_SIZE,
  DEFAULT_SILICONFLOW_IMAGE_STEPS,
  LOCAL_SD_DEFAULT_BACKEND,
  LOCAL_SD_DEFAULT_BASE_URL,
  LOCAL_SD_DEFAULT_CFG_SCALE,
  LOCAL_SD_DEFAULT_HEIGHT,
  LOCAL_SD_DEFAULT_SAMPLER,
  LOCAL_SD_DEFAULT_STEPS,
  LOCAL_SD_DEFAULT_WIDTH,
  LOCAL_SD_SAMPLERS,
  SILICONFLOW_IMAGE_BASE_URL,
  SILICONFLOW_IMAGE_MODELS,
  SILICONFLOW_QWEN_IMAGE_SIZES,
  isSiliconflowImageEditModel,
} from '../../core/tavern/tavernImageModels';

export interface TavernApiImageSectionProps {
  imageConfig: TavernImageModelConfig;
  setImageConfig: React.Dispatch<React.SetStateAction<TavernImageModelConfig>>;
  resetLocalSdResources: () => void;
  refreshLocalSdResources: () => Promise<void>;
  localSdResourcesLoading: boolean;
  localSdModels: string[];
  localSdSamplers: string[];
  localSdSchedulers: string[];
  localSdResourceMessage: string | null;
  imageSavedToast: boolean;
  handleImageConfigSave: () => void;
}

export const TavernApiImageSection: React.FC<TavernApiImageSectionProps> = ({
  imageConfig,
  setImageConfig,
  resetLocalSdResources,
  refreshLocalSdResources,
  localSdResourcesLoading,
  localSdModels,
  localSdSamplers,
  localSdSchedulers,
  localSdResourceMessage,
  imageSavedToast,
  handleImageConfigSave,
}) => {
  const [captionConfig, setCaptionConfig] = useState<TavernImageCaptionConfig>(() => loadTavernImageCaptionConfig());
  return (
  <>
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-pink-50 border border-pink-200 text-pink-600 shadow-sm">
        <ImageIcon className="h-5 w-5" />
      </div>
      <div>
        <h4 className="text-sm font-black text-slate-800">AI 生图通道</h4>
        <p className="mt-0.5 text-[10.5px] leading-relaxed text-slate-500">
          用于每条 AI 回复下方的小图片插图生成。底部六宫格仍生成免费本地图卡，两者互不影响。
        </p>
      </div>
    </div>

    <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-pink-50/60 p-1.5 border border-pink-100">
      {([
        ['system', '复用系统设置'],
        ['siliconflow', '硅基流动生图'],
        ['volcengine_plan', '火山 Plan 生图'],
        ['local_sd', '本地 SD / ComfyUI'],
        ['custom', '专用生图 API'],
      ] as const).map(([provider, label]) => {
        const isSelected = imageConfig.provider === provider;
        return (
          <button
            key={provider}
            type="button"
            aria-pressed={isSelected}
            onClick={() => {
              if (imageConfig.provider !== provider) resetLocalSdResources();
              setImageConfig((current) => {
                if (current.provider === provider) return current;
                if (provider === 'siliconflow') return {
                  ...current,
                  provider,
                  baseUrl: SILICONFLOW_IMAGE_BASE_URL,
                  model: DEFAULT_SILICONFLOW_IMAGE_MODEL,
                  imageSize: DEFAULT_SILICONFLOW_IMAGE_SIZE,
                  numInferenceSteps: DEFAULT_SILICONFLOW_IMAGE_STEPS,
                  seed: undefined,
                  negativePrompt: '',
                  apiKey: '',
                  rememberApiKey: false,
                };
                if (provider === 'volcengine_plan') return {
                  ...current,
                  provider,
                  baseUrl: VOLCENGINE_PLAN_IMAGE_BASE_URL,
                  model: VOLCENGINE_PLAN_IMAGE_MODEL,
                  apiKey: '',
                  rememberApiKey: false,
                };
                if (provider === 'local_sd') return {
                  ...current,
                  provider,
                  baseUrl: LOCAL_SD_DEFAULT_BASE_URL,
                  model: '',
                  numInferenceSteps: LOCAL_SD_DEFAULT_STEPS,
                  seed: undefined,
                  negativePrompt: '',
                  localSdBackend: LOCAL_SD_DEFAULT_BACKEND,
                  sdSampler: LOCAL_SD_DEFAULT_SAMPLER,
                  sdScheduler: COMFYUI_DEFAULT_SCHEDULER,
                  sdCfgScale: LOCAL_SD_DEFAULT_CFG_SCALE,
                  sdWidth: LOCAL_SD_DEFAULT_WIDTH,
                  sdHeight: LOCAL_SD_DEFAULT_HEIGHT,
                  apiKey: '',
                  rememberApiKey: false,
                };
                if (provider === 'system') return {
                  ...current,
                  provider,
                  baseUrl: '',
                  model: 'Kwai-Kolors/Kolors',
                  apiKey: '',
                  rememberApiKey: false,
                };
                return {
                  ...current,
                  provider,
                  baseUrl: SILICONFLOW_IMAGE_BASE_URL,
                  model: 'Kwai-Kolors/Kolors',
                  apiKey: '',
                  rememberApiKey: false,
                };
              });
            }}
            className={`rounded-xl px-2.5 py-2 text-xs font-bold transition ${
              isSelected
                ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm'
                : 'text-slate-600 hover:text-pink-600 hover:bg-white/60'
            } ${provider === 'custom' ? 'col-span-2' : ''}`}
          >
            {label}
          </button>
        );
      })}
    </div>

    {imageConfig.provider === 'siliconflow' ? (
      <div className="space-y-3.5">
        <div className="rounded-2xl border border-pink-200 bg-pink-50/70 p-3 text-xs leading-relaxed text-slate-700">
          固定调用 <span className="font-mono text-pink-600 font-bold">{SILICONFLOW_IMAGE_BASE_URL}/images/generations</span>。Image Edit 模型会自动将当前消息图片或角色立绘作为参考图。
        </div>
        <div>
          <label htmlFor="tavern-siliconflow-image-api-key" className="text-xs font-semibold text-slate-700">硅基流动 API Key</label>
          <input
            id="tavern-siliconflow-image-api-key"
            type="password"
            autoComplete="off"
            value={imageConfig.apiKey}
            onChange={(event) => setImageConfig({ ...imageConfig, apiKey: event.target.value })}
            placeholder="sk-..."
            className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>
        <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={imageConfig.rememberApiKey}
            onChange={(event) => setImageConfig({ ...imageConfig, rememberApiKey: event.target.checked })}
            className="h-3.5 w-3.5 rounded border-pink-200 bg-white accent-pink-500"
          />
          在此设备记住硅基流动生图 Key
        </label>
      </div>
    ) : imageConfig.provider === 'volcengine_plan' ? (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-900">
        使用 <span className="font-mono text-amber-700 font-bold">{VOLCENGINE_PLAN_IMAGE_BASE_URL}/images/generations</span> 与 <span className="font-mono text-amber-700 font-bold">{VOLCENGINE_PLAN_IMAGE_MODEL}</span>。需系统设置当前为火山方舟通道并自动复用其 Key；若要保留其他文字模型，请改用专用生图 API。
      </div>
    ) : imageConfig.provider === 'local_sd' ? (
      <div className="space-y-3.5">
        <div className="rounded-2xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs leading-relaxed text-sky-900">
          同时支持 ComfyUI 工作流 API 与 AUTOMATIC1111/Forge。电脑网页端使用 127.0.0.1；手机 App 请填写电脑的局域网 IP（例如 http://192.168.1.100:7860）。
        </div>
        <div>
          <p className="text-xs font-semibold text-slate-700">本地后端引擎</p>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl bg-pink-50/60 p-1 border border-pink-100">
            {([['auto', '自动识别'], ['a1111', 'A1111/Forge'], ['comfyui', 'ComfyUI']] as const).map(([backend, label]) => (
              <button
                key={backend}
                type="button"
                aria-pressed={(imageConfig.localSdBackend || LOCAL_SD_DEFAULT_BACKEND) === backend}
                onClick={() => {
                  resetLocalSdResources();
                  setImageConfig((current) => ({
                    ...current,
                    localSdBackend: backend,
                    sdSampler: backend === 'comfyui' ? COMFYUI_DEFAULT_SAMPLER : backend === 'a1111' ? LOCAL_SD_DEFAULT_SAMPLER : current.sdSampler,
                  }));
                }}
                className={`rounded-lg px-2 py-1.5 text-xs font-bold transition ${(imageConfig.localSdBackend || LOCAL_SD_DEFAULT_BACKEND) === backend ? 'bg-pink-500 text-white shadow-xs' : 'text-slate-600 hover:text-pink-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor="tavern-local-sd-base-url" className="text-xs font-semibold text-slate-700">本地 WebUI / ComfyUI 地址</label>
          <input
            id="tavern-local-sd-base-url"
            value={imageConfig.baseUrl}
            onChange={(event) => {
              resetLocalSdResources();
              setImageConfig({ ...imageConfig, baseUrl: event.target.value });
            }}
            placeholder="http://192.168.1.100:7860"
            className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>
      </div>
    ) : imageConfig.provider === 'system' ? (
      <div className="space-y-2">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs leading-relaxed text-emerald-900">
          复用“系统设置”的 API 地址与密钥，在此单独指定图片模型。当前端点必须支持 <span className="font-mono text-emerald-700 font-bold">/images/generations</span>。
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs leading-relaxed text-amber-900">
          火山方舟 Plan 属于专属纯文本对话通道，不支持图片生成。如需生图请改用专用生图 API 或硅基流动。
        </div>
      </div>
    ) : (
      <div className="space-y-3.5">
        <div>
          <label htmlFor="tavern-image-api-key" className="text-xs font-semibold text-slate-700">生图 API Key</label>
          <input
            id="tavern-image-api-key"
            type="password"
            autoComplete="off"
            value={imageConfig.apiKey}
            onChange={(event) => setImageConfig({ ...imageConfig, apiKey: event.target.value })}
            placeholder="sk-..."
            className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>
        <div>
          <label htmlFor="tavern-image-base-url" className="text-xs font-semibold text-slate-700">生图 API Base URL</label>
          <input
            id="tavern-image-base-url"
            value={imageConfig.baseUrl}
            onChange={(event) => setImageConfig((current) => {
              const next = { ...current, baseUrl: event.target.value };
              return getTavernImageCredentialScope(current) === getTavernImageCredentialScope(next)
                ? next
                : { ...next, apiKey: '', rememberApiKey: false };
            })}
            placeholder="https://api.siliconflow.cn/v1"
            className="mt-1 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>
        <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={imageConfig.rememberApiKey}
            onChange={(event) => setImageConfig({ ...imageConfig, rememberApiKey: event.target.checked })}
            className="h-3.5 w-3.5 rounded border-pink-200 bg-white accent-pink-500"
          />
          在此设备记住生图 API Key
        </label>
      </div>
    )}

    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="tavern-image-model" className="text-xs font-semibold text-slate-700">
          {imageConfig.provider === 'local_sd' ? 'SD 大模型 / Checkpoint' : '图片模型 ID'}
        </label>
        {imageConfig.provider === 'local_sd' && (
          <button
            type="button"
            disabled={localSdResourcesLoading}
            onClick={() => void refreshLocalSdResources()}
            className="flex items-center gap-1 rounded-xl border border-pink-200 bg-pink-50 px-2.5 py-1 text-[10px] font-bold text-pink-700 hover:bg-pink-100 disabled:opacity-50 transition"
          >
            <RefreshCw className={`h-3 w-3 ${localSdResourcesLoading ? 'animate-spin' : ''}`} />
            {localSdResourcesLoading ? '读取中' : '读取 WebUI'}
          </button>
        )}
      </div>
      {imageConfig.provider === 'local_sd' && localSdModels.length > 0 ? (
        <select
          id="tavern-image-model"
          value={imageConfig.model}
          onChange={(event) => setImageConfig({ ...imageConfig, model: event.target.value })}
          className="mt-1.5 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
        >
          <option value="">使用 WebUI 当前激活模型</option>
          {imageConfig.model && !localSdModels.includes(imageConfig.model) && <option value={imageConfig.model}>{imageConfig.model}</option>}
          {localSdModels.map((model) => <option key={model} value={model}>{model}</option>)}
        </select>
      ) : (
        <input
          id="tavern-image-model"
          value={imageConfig.model}
          readOnly={imageConfig.provider === 'siliconflow'}
          onChange={(event) => setImageConfig({ ...imageConfig, model: event.target.value })}
          placeholder={imageConfig.provider === 'local_sd' ? '留空使用 WebUI 当前模型，或点击右上角读取' : 'Kwai-Kolors/Kolors'}
          className="mt-1.5 w-full rounded-xl border border-pink-100 bg-pink-50/20 px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-200/50 read-only:opacity-80 transition"
        />
      )}
      {imageConfig.provider === 'local_sd' && localSdResourceMessage && (
        <p className={`mt-1.5 text-[10px] leading-4 ${localSdModels.length > 0 || localSdSamplers.length > 0 ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}`}>
          {localSdResourceMessage}
        </p>
      )}
      {imageConfig.provider !== 'local_sd' && imageConfig.provider !== 'volcengine_plan' && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(imageConfig.provider === 'siliconflow'
            ? SILICONFLOW_IMAGE_MODELS.map((model) => model.id)
            : ['Kwai-Kolors/Kolors', 'Qwen/Qwen-Image']
          ).map((model) => (
            <button
              key={model}
              type="button"
              onClick={() => setImageConfig({ ...imageConfig, model })}
              className={`rounded-full border px-2.5 py-1 font-mono text-[9px] font-semibold transition ${
                imageConfig.model === model
                  ? 'border-pink-400 bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-xs'
                  : 'border-pink-100 bg-pink-50/40 text-slate-600 hover:border-pink-200 hover:text-pink-700 hover:bg-white'
              }`}
            >
              {model}
            </button>
          ))}
        </div>
      )}
    </div>

    {imageConfig.provider === 'siliconflow' && (
      <div className="space-y-3.5 rounded-2xl border border-pink-100 bg-pink-50/30 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-800">硅基流动生成参数</span>
          <span className="rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[9px] font-bold text-pink-600">官方标准</span>
        </div>

        {!isSiliconflowImageEditModel(imageConfig.model) && (
          <div>
            <label htmlFor="sf-image-size" className="block text-xs font-semibold text-slate-700">图片比例与分辨率</label>
            <select
              id="sf-image-size"
              value={imageConfig.imageSize || DEFAULT_SILICONFLOW_IMAGE_SIZE}
              onChange={(event) => setImageConfig({ ...imageConfig, imageSize: event.target.value })}
              className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
            >
              {SILICONFLOW_QWEN_IMAGE_SIZES.map((size) => (
                <option key={size.id} value={size.id}>{size.label} · {size.id}</option>
              ))}
            </select>
          </div>
        )}

        {isSiliconflowImageEditModel(imageConfig.model) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[10px] text-amber-800">
            编辑模型自动以参考图片尺寸输出，无需设置固定分辨率。
          </div>
        )}

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">推理步数 Steps</span>
            <span className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
              {imageConfig.numInferenceSteps || DEFAULT_SILICONFLOW_IMAGE_STEPS}
            </span>
          </div>
          <input
            type="range"
            min="1"
            max="100"
            step="1"
            value={imageConfig.numInferenceSteps || DEFAULT_SILICONFLOW_IMAGE_STEPS}
            onChange={(event) => setImageConfig({ ...imageConfig, numInferenceSteps: Number(event.target.value) })}
            className="mt-2 w-full accent-pink-500 cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="sf-image-seed" className="block text-xs font-semibold text-slate-700">随机种子 Seed（留空随机）</label>
          <input
            id="sf-image-seed"
            type="number"
            min="0"
            max="9999999999"
            step="1"
            value={imageConfig.seed ?? ''}
            onChange={(event) => setImageConfig({ ...imageConfig, seed: event.target.value === '' ? undefined : Number(event.target.value) })}
            placeholder="0 - 9999999999"
            className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>

        <div>
          <label htmlFor="sf-negative-prompt" className="block text-xs font-semibold text-slate-700">负面提示词 Negative Prompt</label>
          <textarea
            id="sf-negative-prompt"
            value={imageConfig.negativePrompt || ''}
            onChange={(event) => setImageConfig({ ...imageConfig, negativePrompt: event.target.value })}
            maxLength={2000}
            rows={2}
            placeholder="例如：模糊、低清晰度、多余手指、文字、水印"
            className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
          />
          <span className="mt-0.5 block text-right text-[9px] text-slate-500">{(imageConfig.negativePrompt || '').length}/2000</span>
        </div>
      </div>
    )}

    {imageConfig.provider === 'local_sd' && (
      <div className="space-y-3.5 rounded-2xl border border-pink-100 bg-pink-50/30 p-3.5">
        <span className="text-xs font-bold text-slate-800">本地 SD / ComfyUI 生成参数</span>

        <div>
          <label htmlFor="sd-sampler" className="block text-xs font-semibold text-slate-700">采样器 Sampler</label>
          <select
            id="sd-sampler"
            value={imageConfig.sdSampler || LOCAL_SD_DEFAULT_SAMPLER}
            onChange={(event) => setImageConfig({ ...imageConfig, sdSampler: event.target.value })}
            className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
          >
            {[...new Set([
              imageConfig.sdSampler || LOCAL_SD_DEFAULT_SAMPLER,
              ...(localSdSamplers.length > 0 ? localSdSamplers : LOCAL_SD_SAMPLERS),
            ])].map((sampler) => <option key={sampler} value={sampler}>{sampler}</option>)}
          </select>
        </div>

        {((imageConfig.localSdBackend === 'comfyui') || localSdSchedulers.length > 0) && (
          <div>
            <label htmlFor="sd-scheduler" className="block text-xs font-semibold text-slate-700">ComfyUI 调度器 Scheduler</label>
            <select
              id="sd-scheduler"
              value={imageConfig.sdScheduler || COMFYUI_DEFAULT_SCHEDULER}
              onChange={(event) => setImageConfig({ ...imageConfig, sdScheduler: event.target.value })}
              className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
            >
              {[...new Set([imageConfig.sdScheduler || COMFYUI_DEFAULT_SCHEDULER, ...localSdSchedulers])].map((scheduler) => (
                <option key={scheduler} value={scheduler}>{scheduler}</option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="sd-width" className="block text-xs font-semibold text-slate-700">宽度 Width</label>
            <input
              id="sd-width"
              type="number"
              min="256"
              max="2048"
              step="8"
              value={imageConfig.sdWidth || LOCAL_SD_DEFAULT_WIDTH}
              onChange={(event) => setImageConfig({ ...imageConfig, sdWidth: Number(event.target.value) })}
              className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
            />
          </div>
          <div>
            <label htmlFor="sd-height" className="block text-xs font-semibold text-slate-700">高度 Height</label>
            <input
              id="sd-height"
              type="number"
              min="256"
              max="2048"
              step="8"
              value={imageConfig.sdHeight || LOCAL_SD_DEFAULT_HEIGHT}
              onChange={(event) => setImageConfig({ ...imageConfig, sdHeight: Number(event.target.value) })}
              className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">推理步数 Steps</span>
            <span className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
              {imageConfig.numInferenceSteps || LOCAL_SD_DEFAULT_STEPS}
            </span>
          </div>
          <input
            type="range"
            min="1"
            max="150"
            step="1"
            value={imageConfig.numInferenceSteps || LOCAL_SD_DEFAULT_STEPS}
            onChange={(event) => setImageConfig({ ...imageConfig, numInferenceSteps: Number(event.target.value) })}
            className="mt-2 w-full accent-pink-500 cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-700">CFG Scale</span>
            <span className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-mono text-[11px] font-bold text-pink-600 shadow-xs">
              {imageConfig.sdCfgScale || LOCAL_SD_DEFAULT_CFG_SCALE}
            </span>
          </div>
          <input
            type="range"
            min="1"
            max="30"
            step="0.5"
            value={imageConfig.sdCfgScale || LOCAL_SD_DEFAULT_CFG_SCALE}
            onChange={(event) => setImageConfig({ ...imageConfig, sdCfgScale: Number(event.target.value) })}
            className="mt-2 w-full accent-pink-500 cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="sd-seed" className="block text-xs font-semibold text-slate-700">随机种子 Seed（留空随机）</label>
          <input
            id="sd-seed"
            type="number"
            min="0"
            max="9999999999"
            step="1"
            value={imageConfig.seed ?? ''}
            onChange={(event) => setImageConfig({ ...imageConfig, seed: event.target.value === '' ? undefined : Number(event.target.value) })}
            placeholder="-1 / 随机"
            className="mt-1 w-full rounded-xl border border-pink-100 bg-white px-3 py-2 font-mono text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>

        <div>
          <label htmlFor="sd-negative-prompt" className="block text-xs font-semibold text-slate-700">负面提示词 Negative Prompt</label>
          <textarea
            id="sd-negative-prompt"
            value={imageConfig.negativePrompt || ''}
            onChange={(event) => setImageConfig({ ...imageConfig, negativePrompt: event.target.value })}
            maxLength={2000}
            rows={2}
            placeholder="例如：low quality, blurry, watermark, extra fingers"
            className="mt-1 w-full resize-y rounded-xl border border-pink-100 bg-white px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none focus:border-pink-400 focus:ring-2 focus:ring-pink-200/50 transition"
          />
        </div>
      </div>
    )}

    <button
      type="button"
      onClick={handleImageConfigSave}
      className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-pink-500 via-rose-500 to-pink-600 py-3 text-xs font-bold text-white shadow-md shadow-pink-500/25 transition active:scale-[0.98] hover:brightness-105"
    >
      {imageSavedToast ? <Check className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}
      {imageSavedToast ? '生图设置已保存' : '保存 AI 生图通道'}
    </button>

    {/* ST 1.19 `extensions/caption` 可视化识图预设与宏模板配置 */}
    <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/35 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-black text-indigo-900">👁️ 图片识图描述模板（ST Caption）</div>
          <div className="text-[9.5px] text-slate-500">
            用户上传图片时自动生成文本记忆，提示词支持 {'{{char}}'} / {'{{user}}'} 宏展开，即时生效
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {(['objective', 'literary', 'ocr', 'custom'] as TavernCaptionPresetId[]).map((pid) => {
            const label = pid === 'custom' ? '自定义' : TAVERN_CAPTION_PRESETS[pid].label.replace(/（默认）/, '');
            const active = captionConfig.preset === pid;
            return (
              <button
                key={pid}
                type="button"
                onClick={() => setCaptionConfig(saveTavernImageCaptionConfig({ preset: pid }))}
                className={`rounded-lg px-2 py-0.5 text-[9.5px] font-bold transition ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'border border-indigo-200 bg-white text-slate-600 hover:bg-indigo-50'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <label className="block text-[10px] font-semibold text-slate-600">
        <span>识图提问提示词（支持 {'{{char}}'} / {'{{user}}'} 宏）</span>
        <textarea
          rows={2}
          maxLength={800}
          value={captionConfig.prompt}
          onChange={(e) => setCaptionConfig(saveTavernImageCaptionConfig({ preset: 'custom', prompt: e.target.value }))}
          className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-[10.5px] text-slate-800 outline-none focus:border-indigo-400"
        />
      </label>
      <label className="block text-[10px] font-semibold text-slate-600">
        <span>写入上下文的包装模板（必须包含 {'{{caption}}'}）</span>
        <input
          type="text"
          maxLength={240}
          value={captionConfig.template}
          onChange={(e) => setCaptionConfig(saveTavernImageCaptionConfig({ template: e.target.value }))}
          placeholder="[图片描述：{{caption}}]"
          className="mt-1 w-full rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 font-mono text-[10px] text-slate-800 outline-none focus:border-indigo-400"
        />
      </label>
    </div>
  </>
  );
};
