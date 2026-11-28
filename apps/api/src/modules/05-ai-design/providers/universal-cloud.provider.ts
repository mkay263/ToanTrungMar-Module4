/**
 * Universal Cloud & Custom AI Image Provider Adapter
 * Supports flexible Official API OR 3rd-Party OpenAI-Compatible Gateway connectivity for:
 * - Black Forest Labs FLUX (`flux_bfl`):
 *     * Official `api.bfl.ml` / `*.bfl.ai` -> BFL native `x-key` header + `{ prompt, width, height }` + `polling_url`
 *     * 3rd-party OpenAI-compatible gateway -> `/images/generations` (`Authorization: Bearer`)
 * - Stability AI SD 3.5 / SDXL (`stability_ai`):
 *     * Official `api.stability.ai` -> `multipart/form-data` + `Accept: application/json` (`Authorization: Bearer`)
 *     * 3rd-party OpenAI-compatible gateway -> OpenAI JSON `/images/generations` (`Authorization: Bearer`)
 * - Any OpenAI-Compatible / OpenRouter / OneAPI / NewAPI / LiteLLM / Custom Gateway (`custom_endpoint`)
 * - SSRF protection (HTTPS-only, private/local IP blocking) enforced on all endpoints, polling URLs, and image downloads.
 */

import type { AiProviderId } from '@toantrung/contracts';
import {
  type AiDesignProvider,
  type BannerGenerationInput,
  type PerspectiveGenerationInput,
  type ProviderGenerationResult,
  type ProviderStatusInfo,
} from './types';
import { validateSafeHttpUrl } from './model-registry.service';

export interface UniversalCloudProviderOptions {
  providerId: AiProviderId;
  providerName: string;
  apiKey?: string | null;
  apiEndpoint?: string | null;
  baseUrl?: string | null;
  activeModel: string;
  costPerImageUsd: number;
  notes: string;
}

const BFL_POLL_MAX_ATTEMPTS = 40;
const BFL_POLL_INTERVAL_MS = 1200;

function roundToMultipleOf32(px: number, min = 256, max = 1440): number {
  const clamped = Math.max(min, Math.min(max, px));
  return Math.max(min, Math.min(max, Math.round(clamped / 32) * 32));
}

function resolveStabilityAspectRatio(widthPx: number, heightPx: number): string {
  if (!widthPx || !heightPx || widthPx === heightPx) return '1:1';
  const ratio = widthPx / heightPx;
  if (ratio >= 2.0) return '21:9';
  if (ratio >= 1.6) return '16:9';
  if (ratio >= 1.35) return '3:2';
  if (ratio >= 1.15) return '5:4';
  if (ratio <= 0.5) return '9:21';
  if (ratio <= 0.65) return '9:16';
  if (ratio <= 0.78) return '2:3';
  if (ratio <= 0.88) return '4:5';
  return '1:1';
}

function mapBflModelSlug(modelId: string): string {
  const clean = modelId.trim().toLowerCase();
  if (clean === 'flux-1.1-pro-ultra' || clean === 'flux-pro-1.1-ultra') return 'flux-pro-1.1-ultra';
  if (clean === 'flux-1.1-pro' || clean === 'flux-pro-1.1') return 'flux-pro-1.1';
  if (clean === 'flux-1-fill-pro' || clean === 'flux-pro-1.0-fill') return 'flux-pro-1.0-fill';
  if (clean === 'flux-1-pro' || clean === 'flux-pro') return 'flux-pro';
  if (clean === 'flux-1-dev' || clean === 'flux-dev') return 'flux-dev';
  return modelId.trim();
}

export class UniversalCloudAiProvider implements AiDesignProvider {
  readonly providerId: AiProviderId;
  private readonly providerName: string;
  private readonly apiKey: string | null;
  private readonly rawEndpoint: string;
  private readonly activeModel: string;
  private readonly costPerImageUsd: number;
  private readonly notes: string;

  constructor(opts: UniversalCloudProviderOptions) {
    this.providerId = opts.providerId;
    this.providerName = opts.providerName;
    this.apiKey = opts.apiKey || null;
    const defaultEndpoint =
      opts.providerId === 'flux_bfl'
        ? 'https://api.bfl.ml/v1/flux-pro-1.1-ultra'
        : opts.providerId === 'stability_ai'
          ? 'https://api.stability.ai/v2beta/stable-image/generate/sd3'
          : 'https://api.openai.com/v1/images/generations';
    const ep = (opts.baseUrl || opts.apiEndpoint || defaultEndpoint)
      .trim()
      .replace(/\.+$/, '')
      .replace(/\/+$/, '');
    this.rawEndpoint = ep;
    this.activeModel = opts.activeModel;
    this.costPerImageUsd = opts.costPerImageUsd;
    this.notes = opts.notes;
  }

  private getValidatedUrl(): URL {
    const check = validateSafeHttpUrl(this.rawEndpoint);
    if (!check.valid) {
      throw new Error(check.error || 'Endpoint AI không hợp lệ theo chính sách SSRF.');
    }
    return new URL(this.rawEndpoint);
  }

  private isOfficialBflHost(url: URL): boolean {
    if (this.providerId !== 'flux_bfl') return false;
    const host = url.hostname.toLowerCase();
    return host === 'api.bfl.ml' || host.endsWith('.bfl.ml') || host === 'api.bfl.ai' || host.endsWith('.bfl.ai');
  }

  private isOfficialStabilityHost(url: URL): boolean {
    if (this.providerId !== 'stability_ai') return false;
    const host = url.hostname.toLowerCase();
    return host === 'api.stability.ai' || host.endsWith('.stability.ai');
  }

  private resolveOpenAiEndpoints(url: URL): { generationsUrl: string; editsUrl: string } {
    const clean = `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    if (/\/images\/generations$/i.test(clean)) {
      return {
        generationsUrl: clean,
        editsUrl: clean.replace(/\/images\/generations$/i, '/images/edits'),
      };
    }
    if (/\/images\/edits$/i.test(clean)) {
      return {
        generationsUrl: clean.replace(/\/images\/edits$/i, '/images/generations'),
        editsUrl: clean,
      };
    }
    if (url.pathname === '' || url.pathname === '/') {
      return {
        generationsUrl: `${url.origin}/v1/images/generations`,
        editsUrl: `${url.origin}/v1/images/edits`,
      };
    }
    return {
      generationsUrl: `${clean}/images/generations`,
      editsUrl: `${clean}/images/edits`,
    };
  }

  getStatusInfo(): ProviderStatusInfo {
    const isConfigured = Boolean(this.apiKey);
    return {
      provider: this.providerId,
      providerName: this.providerName,
      isConfigured,
      statusLabel: isConfigured
        ? `Đã kết nối (${this.activeModel})`
        : 'Chưa cấu hình API Key · Sẵn sàng tự động dùng Engine Studio',
      activeModel: this.activeModel,
      costPerImageUsd: this.costPerImageUsd,
      supportsInpainting: true,
      notes: this.notes,
    };
  }

  private async invokeBflOfficial(
    url: URL,
    prompt: string,
    effectiveModel: string,
    widthPx: number,
    heightPx: number,
    started: number,
    referenceImageBuffer?: Buffer,
    maskImageBuffer?: Buffer
  ): Promise<ProviderGenerationResult> {
    const cleanPath = url.pathname.replace(/\/+$/, '');
    const slug = mapBflModelSlug(effectiveModel);
    let submitUrl: string;
    if (cleanPath === '' || cleanPath === '/v1') {
      submitUrl = `${url.origin}/v1/${encodeURIComponent(slug)}`;
    } else {
      submitUrl = `${url.origin}${cleanPath}`;
    }

    const bflPayload: Record<string, unknown> = {
      prompt,
      width: roundToMultipleOf32(widthPx),
      height: roundToMultipleOf32(heightPx),
    };
    if (referenceImageBuffer && referenceImageBuffer.length > 0) {
      if (maskImageBuffer && maskImageBuffer.length > 0) {
        bflPayload.image = referenceImageBuffer.toString('base64');
        bflPayload.mask = maskImageBuffer.toString('base64');
      } else {
        bflPayload.image_prompt = referenceImageBuffer.toString('base64');
      }
    }

    const submitRes = await fetch(submitUrl, {
      method: 'POST',
      headers: {
        'x-key': this.apiKey!,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(bflPayload),
      signal: AbortSignal.timeout(45000),
    });

    if (!submitRes.ok) {
      const errText = await submitRes.text();
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs: Date.now() - started,
        modelUsed: effectiveModel,
        requestedModel: effectiveModel,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'failed',
        errorCode: `UPSTREAM_HTTP_${submitRes.status}`,
        errorMessage: `${this.providerName} BFL Error [${submitRes.status}]: ${errText.slice(0, 240)}`,
      };
    }

    const submitJson = (await submitRes.json()) as {
      id?: string;
      polling_url?: string;
    };
    const pollingUrl =
      submitJson.polling_url ||
      (submitJson.id ? `${url.origin}/v1/get_result?id=${encodeURIComponent(submitJson.id)}` : '');

    if (!pollingUrl) {
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs: Date.now() - started,
        modelUsed: effectiveModel,
        requestedModel: effectiveModel,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'failed',
        errorCode: 'BFL_MISSING_POLLING_URL',
        errorMessage: `${this.providerName} không trả về polling_url hoặc task id hợp lệ.`,
      };
    }

    const pollSafety = validateSafeHttpUrl(pollingUrl);
    if (!pollSafety.valid) {
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs: Date.now() - started,
        modelUsed: effectiveModel,
        requestedModel: effectiveModel,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'failed',
        errorCode: 'SSRF_BLOCKED_POLLING_URL',
        errorMessage: pollSafety.error || 'polling_url bị chặn theo chính sách SSRF.',
      };
    }

    const pollDelayMs = process.env.NODE_TEST_CONTEXT ? 10 : BFL_POLL_INTERVAL_MS;
    for (let attempt = 0; attempt < BFL_POLL_MAX_ATTEMPTS; attempt += 1) {
      if (attempt > 0) {
        await new Promise((r) => setTimeout(r, pollDelayMs));
      }
      const pollRes = await fetch(pollingUrl, {
        method: 'GET',
        headers: {
          'x-key': this.apiKey!,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(20000),
      });
      if (!pollRes.ok) {
        const pollErr = await pollRes.text();
        return {
          imageBuffer: Buffer.alloc(0),
          mimeType: 'image/png',
          durationMs: Date.now() - started,
          modelUsed: effectiveModel,
          requestedModel: effectiveModel,
          reportedModel: null,
          tokensActual: false,
          costState: 'unknown',
          provider: this.providerId,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costMicros: 0n,
          costCurrency: 'USD',
          status: 'failed',
          errorCode: `UPSTREAM_HTTP_${pollRes.status}`,
          errorMessage: `${this.providerName} Polling Error [${pollRes.status}]: ${pollErr.slice(0, 240)}`,
        };
      }

      const pollJson = (await pollRes.json()) as {
        status?: string;
        result?: { sample?: string };
        error?: string;
      };
      const statusLower = (pollJson.status || '').toLowerCase();

      if (statusLower === 'ready') {
        const sample = pollJson.result?.sample;
        if (!sample) {
          return {
            imageBuffer: Buffer.alloc(0),
            mimeType: 'image/png',
            durationMs: Date.now() - started,
            modelUsed: effectiveModel,
            requestedModel: effectiveModel,
            reportedModel: null,
            tokensActual: false,
            costState: 'unknown',
            provider: this.providerId,
            promptTokens: 0,
            completionTokens: 0,
            totalTokens: 0,
            costMicros: 0n,
            costCurrency: 'USD',
            status: 'failed',
            errorMessage: `${this.providerName} hoàn tất nhưng không trả về URL ảnh kết quả.`,
          };
        }

        let imageBuffer: Buffer;
        if (/^https?:\/\//i.test(sample)) {
          const sampleSafety = validateSafeHttpUrl(sample);
          if (!sampleSafety.valid) {
            return {
              imageBuffer: Buffer.alloc(0),
              mimeType: 'image/png',
              durationMs: Date.now() - started,
              modelUsed: effectiveModel,
              requestedModel: effectiveModel,
              reportedModel: null,
              tokensActual: false,
              costState: 'unknown',
              provider: this.providerId,
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              costMicros: 0n,
              costCurrency: 'USD',
              status: 'failed',
              errorCode: 'SSRF_BLOCKED_IMAGE_URL',
              errorMessage: sampleSafety.error || 'URL ảnh kết quả bị chặn theo chính sách SSRF.',
            };
          }
          const imgRes = await fetch(sample, { signal: AbortSignal.timeout(25000) });
          if (!imgRes.ok) {
            return {
              imageBuffer: Buffer.alloc(0),
              mimeType: 'image/png',
              durationMs: Date.now() - started,
              modelUsed: effectiveModel,
              requestedModel: effectiveModel,
              reportedModel: null,
              tokensActual: false,
              costState: 'unknown',
              provider: this.providerId,
              promptTokens: 0,
              completionTokens: 0,
              totalTokens: 0,
              costMicros: 0n,
              costCurrency: 'USD',
              status: 'failed',
              errorMessage: `${this.providerName} không tải được ảnh kết quả [${imgRes.status}].`,
            };
          }
          imageBuffer = Buffer.from(await imgRes.arrayBuffer());
        } else {
          imageBuffer = Buffer.from(sample, 'base64');
        }

        return {
          imageBuffer,
          mimeType: 'image/png',
          durationMs: Date.now() - started,
          modelUsed: effectiveModel,
          requestedModel: effectiveModel,
          reportedModel: slug,
          provider: this.providerId,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          tokensActual: false,
          costMicros: BigInt(Math.round(this.costPerImageUsd * 1_000_000)),
          costCurrency: 'USD',
          costState: 'estimated',
          isCostEstimated: true,
          status: 'success',
        };
      }

      if (
        statusLower === 'error' ||
        statusLower === 'failed' ||
        statusLower === 'content moderated' ||
        statusLower === 'request moderated'
      ) {
        return {
          imageBuffer: Buffer.alloc(0),
          mimeType: 'image/png',
          durationMs: Date.now() - started,
          modelUsed: effectiveModel,
          requestedModel: effectiveModel,
          reportedModel: null,
          tokensActual: false,
          costState: 'unknown',
          provider: this.providerId,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costMicros: 0n,
          costCurrency: 'USD',
          status: 'failed',
          errorMessage: `${this.providerName} từ chối/lỗi tác vụ (${pollJson.status}): ${pollJson.error || 'Không rõ nguyên nhân'}.`,
        };
      }
    }

    return {
      imageBuffer: Buffer.alloc(0),
      mimeType: 'image/png',
      durationMs: Date.now() - started,
      modelUsed: effectiveModel,
      requestedModel: effectiveModel,
      reportedModel: null,
      tokensActual: false,
      costState: 'unknown',
      provider: this.providerId,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costMicros: 0n,
      costCurrency: 'USD',
      status: 'timeout',
      errorMessage: `${this.providerName} quá thời gian chờ kết quả polling.`,
    };
  }

  private async invokeStabilityOfficial(
    url: URL,
    prompt: string,
    effectiveModel: string,
    widthPx: number,
    heightPx: number,
    started: number,
    referenceImageBuffer?: Buffer,
    referenceImageMimeType?: string,
    maskImageBuffer?: Buffer
  ): Promise<ProviderGenerationResult> {
    const hasSitePhoto = Boolean(referenceImageBuffer && referenceImageBuffer.length > 0);
    const hasMask = Boolean(maskImageBuffer && maskImageBuffer.length > 0);
    const cleanPath = url.pathname.replace(/\/+$/, '');

    let targetUrl: string;
    if (cleanPath === '' || cleanPath === '/v2beta') {
      targetUrl =
        hasSitePhoto && hasMask
          ? `${url.origin}/v2beta/stable-image/edit/inpaint`
          : `${url.origin}/v2beta/stable-image/generate/sd3`;
    } else if (hasSitePhoto && hasMask && /\/stable-image\/generate\//i.test(cleanPath)) {
      targetUrl = `${url.origin}/v2beta/stable-image/edit/inpaint`;
    } else {
      targetUrl = `${url.origin}${cleanPath}`;
    }

    const form = new FormData();
    form.append('prompt', prompt);
    form.append('output_format', 'png');
    if (/\/generate\/sd3$/i.test(targetUrl)) {
      form.append('model', effectiveModel);
    }

    if (hasSitePhoto && referenceImageBuffer) {
      form.append(
        'image',
        new Blob([new Uint8Array(referenceImageBuffer)], {
          type: referenceImageMimeType || 'image/png',
        }),
        'site-photo.png'
      );
      if (hasMask && maskImageBuffer) {
        form.append(
          'mask',
          new Blob([new Uint8Array(maskImageBuffer)], { type: 'image/png' }),
          'mask.png'
        );
      } else {
        form.append('mode', 'image-to-image');
        form.append('strength', '0.65');
      }
    } else {
      form.append('aspect_ratio', resolveStabilityAspectRatio(widthPx, heightPx));
    }

    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey!}`,
        Accept: 'application/json',
      },
      body: form,
      signal: AbortSignal.timeout(75000),
    });

    const durationMs = Date.now() - started;
    if (!response.ok) {
      const text = await response.text();
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs,
        modelUsed: effectiveModel,
        requestedModel: effectiveModel,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'failed',
        errorCode: `UPSTREAM_HTTP_${response.status}`,
        errorMessage: `${this.providerName} Error [${response.status}]: ${text.slice(0, 240)}`,
      };
    }

    const json = (await response.json()) as {
      image?: string;
      finish_reason?: string;
      artifacts?: Array<{ base64?: string; finishReason?: string }>;
    };
    const b64 = json.image || json.artifacts?.[0]?.base64;
    if (!b64) {
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs,
        modelUsed: effectiveModel,
        requestedModel: effectiveModel,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'failed',
        errorMessage: `${this.providerName} không trả về dữ liệu ảnh base64 hợp lệ.`,
      };
    }

    return {
      imageBuffer: Buffer.from(b64, 'base64'),
      mimeType: 'image/png',
      durationMs,
      modelUsed: effectiveModel,
      requestedModel: effectiveModel,
      reportedModel: effectiveModel,
      provider: this.providerId,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      tokensActual: false,
      costMicros: BigInt(Math.round(this.costPerImageUsd * 1_000_000)),
      costCurrency: 'USD',
      costState: 'estimated',
      isCostEstimated: true,
      status: 'success',
    };
  }

  private async invokeEndpoint(
    prompt: string,
    modelId: string,
    widthPx: number,
    heightPx: number,
    simulateTimeout?: boolean,
    referenceImageBuffer?: Buffer,
    referenceImageMimeType?: string,
    productReferenceBuffers?: Array<{ buffer: Buffer; mimeType: string; name: string }>,
    requireReferenceEdit?: boolean,
    maskImageBuffer?: Buffer,
    quality: 'draft' | 'high_quality' = 'draft'
  ): Promise<ProviderGenerationResult> {
    const started = Date.now();
    if (simulateTimeout) {
      await new Promise((r) => setTimeout(r, 120));
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs: Date.now() - started,
        modelUsed: modelId,
        requestedModel: modelId,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'timeout',
        errorMessage: `${this.providerName} quá thời gian phản hồi 75s (Simulated UC06 E1).`,
      };
    }

    if (!this.apiKey) {
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs: Date.now() - started,
        modelUsed: modelId,
        requestedModel: modelId,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: 'failed',
        errorMessage: `Chưa cấu hình API Key cho ${this.providerName}.`,
      };
    }

    try {
      const validatedUrl = this.getValidatedUrl();
      const effectiveModel = modelId.trim() || this.activeModel;
      const hasSitePhoto = Boolean(referenceImageBuffer && referenceImageBuffer.length > 0);
      const hasProductPhotos = Boolean(productReferenceBuffers && productReferenceBuffers.length > 0);
      const mustUseReferenceEdit = Boolean(requireReferenceEdit || hasSitePhoto || hasProductPhotos);

      if (requireReferenceEdit && !hasSitePhoto && !hasProductPhotos) {
        return {
          imageBuffer: Buffer.alloc(0),
          mimeType: 'image/png',
          durationMs: Date.now() - started,
          modelUsed: effectiveModel,
          requestedModel: effectiveModel,
          reportedModel: null,
          tokensActual: false,
          costState: 'unknown',
          provider: this.providerId,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costMicros: 0n,
          costCurrency: 'USD',
          status: 'failed',
          errorCode: 'MISSING_REFERENCE_IMAGE_BUFFER',
          errorMessage: 'Tác vụ chỉnh sửa yêu cầu ảnh gốc hoặc ảnh tham chiếu hợp lệ trên máy chủ.',
        };
      }

      // Official BFL (api.bfl.ml / *.bfl.ai) native protocol: x-key + { prompt, width, height } + polling_url
      if (this.isOfficialBflHost(validatedUrl)) {
        const fullBleedPrompt = `${prompt.trim()}. Full-bleed edge-to-edge composition filling 100% of the frame with no margins, no borders, ultra-sharp crisp high-resolution details.`;
        return this.invokeBflOfficial(
          validatedUrl,
          fullBleedPrompt,
          effectiveModel,
          widthPx,
          heightPx,
          started,
          referenceImageBuffer,
          maskImageBuffer
        );
      }

      // Official Stability AI (api.stability.ai) native protocol: multipart/form-data + Accept: application/json
      if (this.isOfficialStabilityHost(validatedUrl)) {
        const fullBleedPrompt = `${prompt.trim()}. Full-bleed edge-to-edge composition filling 100% of the frame with no margins, no borders, ultra-sharp crisp high-resolution details.`;
        return this.invokeStabilityOfficial(
          validatedUrl,
          fullBleedPrompt,
          effectiveModel,
          widthPx,
          heightPx,
          started,
          referenceImageBuffer,
          referenceImageMimeType,
          maskImageBuffer
        );
      }

      // 3rd-party OpenAI-compatible gateway mode (OpenRouter, OneAPI, NewAPI, LiteLLM, custom proxy, etc.)
      const { generationsUrl, editsUrl } = this.resolveOpenAiEndpoints(validatedUrl);
      const isGptImageFamily = /^gpt-image|^gpt-2\.5-image/i.test(effectiveModel);
      const chosenSize =
        widthPx === heightPx
          ? '1024x1024'
          : isGptImageFamily
            ? widthPx > heightPx
              ? '1536x1024'
              : '1024x1536'
            : widthPx > heightPx
              ? '1792x1024'
              : '1024x1792';

      let response: Response;
      if (mustUseReferenceEdit) {
        // Strict image editing path (/v1/images/edits): NEVER silently fall back to text-only /images/generations
        const hasMask = Boolean(maskImageBuffer && maskImageBuffer.length > 0);

        const buildEditForm = (includeMask: boolean, includeQuality: boolean): FormData => {
          const form = new FormData();
          form.append('model', effectiveModel);
          const editInstruction = hasSitePhoto
            ? `STRICTLY preserve the exact original provided photo background, structure, objects, lighting, and camera angle. Only apply the user's exact requested edit cleanly onto the provided image: ${prompt}`
            : `Design a crisp, high-contrast commercial banner strictly following every instruction in this user prompt (background, colors, theme, headline, layout, lighting). Place the attached company product reference image faithfully as a hero visual inside the banner without altering its real product shape, proportions, or logo: ${prompt}`;
          form.append('prompt', editInstruction);
          form.append('size', chosenSize);
          if (includeQuality && isGptImageFamily) {
            // FinOps: 'low' in draft mode cuts output image tokens ~85-90% (~$0.01 vs ~$0.17 for 'high')
            form.append('quality', quality === 'high_quality' ? 'high' : 'low');
          }

          const totalImageInputs =
            (hasSitePhoto && referenceImageBuffer ? 1 : 0) +
            (hasProductPhotos && productReferenceBuffers ? productReferenceBuffers.length : 0);
          const imageFieldName = totalImageInputs > 1 ? 'image[]' : 'image';

          if (hasSitePhoto && referenceImageBuffer) {
            const blob = new Blob([new Uint8Array(referenceImageBuffer)], {
              type: referenceImageMimeType || 'image/png',
            });
            form.append(imageFieldName, blob, 'site-photo.png');
          }
          if (includeMask && maskImageBuffer && maskImageBuffer.length > 0) {
            const maskBlob = new Blob([new Uint8Array(maskImageBuffer)], {
              type: 'image/png',
            });
            form.append('mask', maskBlob, 'mask.png');
          }
          if (hasProductPhotos && productReferenceBuffers) {
            productReferenceBuffers.forEach((prod, idx) => {
              const blob = new Blob([new Uint8Array(prod.buffer)], {
                type: prod.mimeType || 'image/png',
              });
              form.append(
                imageFieldName,
                blob,
                prod.name || `product-${idx + 1}.png`
              );
            });
          }
          return form;
        };

        response = await fetch(editsUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
          },
          body: buildEditForm(hasMask, true),
          signal: AbortSignal.timeout(75000),
        });

        // Graceful fallback if third-party proxy rejects optional `mask` or `quality` parameter on /images/edits
        if (!response.ok && (response.status === 400 || response.status === 422)) {
          response = await fetch(editsUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${this.apiKey}`,
            },
            body: buildEditForm(false, false),
            signal: AbortSignal.timeout(75000),
          });
        }
      } else {
        const fullBleedPrompt = `${prompt.trim()}. Full-bleed edge-to-edge composition, no margins, no borders, no rounded frame corners.`;
        const payloadBody: Record<string, unknown> = {
          model: effectiveModel,
          prompt: fullBleedPrompt,
          n: 1,
          size: chosenSize,
        };
        if (isGptImageFamily) {
          // FinOps: 'low' in draft mode cuts output image tokens ~85-90%; only use 'high' for Final HD
          payloadBody.quality = quality === 'high_quality' ? 'high' : 'low';
        } else if (/^dall-e-3/i.test(effectiveModel)) {
          payloadBody.quality = quality === 'high_quality' ? 'hd' : 'standard';
          payloadBody.response_format = 'b64_json';
        } else {
          payloadBody.response_format = 'b64_json';
        }

        response = await fetch(generationsUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payloadBody),
          signal: AbortSignal.timeout(75000),
        });

        // Graceful fallback if third-party gateway rejects `quality` or non-square `size`
        if (!response.ok && (response.status === 400 || response.status === 422)) {
          const fallbackBody: Record<string, unknown> = {
            model: effectiveModel,
            prompt: fullBleedPrompt,
            n: 1,
            size: '1024x1024',
          };
          if (!isGptImageFamily) {
            fallbackBody.response_format = 'b64_json';
          }
          response = await fetch(generationsUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${this.apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(fallbackBody),
            signal: AbortSignal.timeout(75000),
          });
        }
      }

      const durationMs = Date.now() - started;
      if (!response.ok) {
        const text = await response.text();
        return {
          imageBuffer: Buffer.alloc(0),
          mimeType: 'image/png',
          durationMs,
          modelUsed: effectiveModel,
          requestedModel: effectiveModel,
          reportedModel: null,
          tokensActual: false,
          costState: 'unknown',
          provider: this.providerId,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costMicros: 0n,
          costCurrency: 'USD',
          status: 'failed',
          errorCode: `UPSTREAM_HTTP_${response.status}`,
          errorMessage: `${this.providerName} Error [${response.status}]: ${text.slice(0, 240)}`,
        };
      }

      const json = (await response.json()) as {
        model?: string;
        data?: Array<{ b64_json?: string; url?: string }>;
        predictions?: Array<{ bytesBase64Encoded?: string }>;
        images?: string[];
        image_base64?: string;
        usage?: {
          prompt_tokens?: number;
          completion_tokens?: number;
          total_tokens?: number;
          input_tokens?: number;
          output_tokens?: number;
        };
      };
      const b64 =
        json.data?.[0]?.b64_json ||
        json.predictions?.[0]?.bytesBase64Encoded ||
        json.images?.[0] ||
        json.image_base64;

      let imageBuffer: Buffer | null = null;
      if (b64) {
        imageBuffer = Buffer.from(b64, 'base64');
      } else if (json.data?.[0]?.url) {
        const dlCheck = validateSafeHttpUrl(json.data[0].url);
        if (dlCheck.valid) {
          try {
            const imgFetch = await fetch(json.data[0].url, { signal: AbortSignal.timeout(25000) });
            if (imgFetch.ok) {
              const arr = await imgFetch.arrayBuffer();
              imageBuffer = Buffer.from(arr);
            }
          } catch {
            // ignore fetch error
          }
        }
      }

      if (!imageBuffer || imageBuffer.length === 0) {
        return {
          imageBuffer: Buffer.alloc(0),
          mimeType: 'image/png',
          durationMs,
          modelUsed: effectiveModel,
          requestedModel: effectiveModel,
          reportedModel: typeof json.model === 'string' && json.model.trim() ? json.model.trim() : null,
          tokensActual: false,
          costState: 'unknown',
          provider: this.providerId,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          costMicros: 0n,
          costCurrency: 'USD',
          status: 'failed',
          errorMessage: `${this.providerName} không trả về dữ liệu ảnh base64 hoặc URL hợp lệ.`,
        };
      }

      const usage = json.usage;
      const hasUsage =
        usage &&
        (typeof usage.total_tokens === 'number' ||
          typeof usage.prompt_tokens === 'number' ||
          typeof usage.input_tokens === 'number');
      const promptTokens = Number(usage?.prompt_tokens ?? usage?.input_tokens ?? 0);
      const completionTokens = Number(usage?.completion_tokens ?? usage?.output_tokens ?? 0);
      const totalTokens = Number(usage?.total_tokens ?? promptTokens + completionTokens);
      const reportedModel =
        typeof json.model === 'string' && json.model.trim() ? json.model.trim() : null;
      const reportedModelNote = reportedModel
        ? null
        : 'Gateway không trả field `model` trong phản hồi ảnh; chỉ ghi nhận alias đã yêu cầu.';

      return {
        imageBuffer,
        mimeType: 'image/png',
        durationMs,
        modelUsed: effectiveModel,
        requestedModel: effectiveModel,
        reportedModel,
        reportedModelNote,
        provider: this.providerId,
        promptTokens,
        completionTokens,
        totalTokens,
        tokensActual: Boolean(hasUsage),
        costMicros: 0n,
        costCurrency: 'USD',
        costState: 'unknown',
        isCostEstimated: false,
        status: 'success',
      };
    } catch (err) {
      const isTimeout = err instanceof Error && /abort|timeout/i.test(err.name + ' ' + err.message);
      return {
        imageBuffer: Buffer.alloc(0),
        mimeType: 'image/png',
        durationMs: Date.now() - started,
        modelUsed: modelId,
        requestedModel: modelId,
        reportedModel: null,
        tokensActual: false,
        costState: 'unknown',
        provider: this.providerId,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        costMicros: 0n,
        costCurrency: 'USD',
        status: isTimeout ? 'timeout' : 'failed',
        errorMessage: err instanceof Error ? err.message : `Lỗi kết nối ${this.providerName}.`,
      };
    }
  }

  async generatePerspectiveDraft(
    input: PerspectiveGenerationInput
  ): Promise<ProviderGenerationResult> {
    const modelId = input.modelId || this.activeModel;
    return this.invokeEndpoint(
      input.prompt,
      modelId,
      1536,
      1024,
      input.simulateTimeout,
      input.referenceImageBuffer,
      input.referenceImageMimeType,
      input.productReferenceBuffers,
      input.requireReferenceEdit,
      input.maskImageBuffer,
      input.quality || 'draft'
    );
  }

  async generateBannerDraft(input: BannerGenerationInput): Promise<ProviderGenerationResult> {
    const modelId = input.modelId || this.activeModel;
    return this.invokeEndpoint(
      input.prompt,
      modelId,
      input.dimensions.widthPx,
      input.dimensions.heightPx,
      input.simulateTimeout,
      input.referenceImageBuffer,
      input.referenceImageMimeType,
      input.productReferenceBuffers,
      input.requireReferenceEdit,
      input.maskImageBuffer,
      input.quality || 'draft'
    );
  }
}
