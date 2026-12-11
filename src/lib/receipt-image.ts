export interface ProcessedReceiptImage {
  previewDataUrl: string;
  ocrDataUrl: string;
  originalWidth: number;
  originalHeight: number;
  processedWidth: number;
  processedHeight: number;
  originalBytes: number;
  processedBytes: number;
}

export interface PreprocessOptions {
  maxWidth?: number;
  enhanceContrast?: boolean;
  jpegQuality?: number;
}

async function loadImageSource(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback ke HTMLImageElement jika browser gagal decode via createImageBitmap
    }
  }

  const objectUrl = URL.createObjectURL(file);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Gambar tidak dapat dibaca. Gunakan format JPG, PNG, atau WebP."));
    };
    img.src = objectUrl;
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const base64 = dataUrl.split(",")[1] || "";
  return Math.round((base64.length * 3) / 4);
}

/**
 * Mengompresi resolusi gambar nota dan meningkatkan kontras berbasis HTML5 Canvas
 * secara lokal di browser/WebView agar OCR Tesseract.js ringan dan akurat di HP.
 */
export async function preprocessReceiptImage(
  file: File,
  options: PreprocessOptions = {}
): Promise<ProcessedReceiptImage> {
  const maxWidth = options.maxWidth ?? 1400;
  const enhanceContrast = options.enhanceContrast ?? true;
  const jpegQuality = options.jpegQuality ?? 0.84;

  const { source, width: origW, height: origH, cleanup } = await loadImageSource(file);

  try {
    const scale = origW > maxWidth ? maxWidth / origW : 1;
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    // 1. Canvas pratinjau berwarna terkompresi (nyaman dibaca mata manusia)
    const previewCanvas = document.createElement("canvas");
    previewCanvas.width = targetW;
    previewCanvas.height = targetH;
    const previewCtx = previewCanvas.getContext("2d");
    if (!previewCtx) {
      throw new Error("Canvas 2D tidak tersedia pada perangkat ini.");
    }
    previewCtx.imageSmoothingEnabled = true;
    previewCtx.imageSmoothingQuality = "high";
    previewCtx.drawImage(source, 0, 0, targetW, targetH);

    const previewDataUrl = previewCanvas.toDataURL("image/jpeg", jpegQuality);

    if (!enhanceContrast) {
      return {
        previewDataUrl,
        ocrDataUrl: previewDataUrl,
        originalWidth: origW,
        originalHeight: origH,
        processedWidth: targetW,
        processedHeight: targetH,
        originalBytes: file.size,
        processedBytes: estimateDataUrlBytes(previewDataUrl),
      };
    }

    // 2. Canvas khusus OCR: grayscale + percentile contrast stretch + mild ink darkening
    const ocrCanvas = document.createElement("canvas");
    ocrCanvas.width = targetW;
    ocrCanvas.height = targetH;
    const ocrCtx = ocrCanvas.getContext("2d", { willReadFrequently: true });
    if (!ocrCtx) {
      return {
        previewDataUrl,
        ocrDataUrl: previewDataUrl,
        originalWidth: origW,
        originalHeight: origH,
        processedWidth: targetW,
        processedHeight: targetH,
        originalBytes: file.size,
        processedBytes: estimateDataUrlBytes(previewDataUrl),
      };
    }

    ocrCtx.drawImage(previewCanvas, 0, 0);
    const imgData = ocrCtx.getImageData(0, 0, targetW, targetH);
    const data = imgData.data;
    const pixelCount = targetW * targetH;

    // Hitung histogram luminance untuk auto-levels (menangani kertas struk gelap/bayangan)
    const gray = new Uint8Array(pixelCount);
    const hist = new Uint32Array(256);

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      const lum = Math.round(
        0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      );
      gray[p] = lum;
      hist[lum] += 1;
    }

    // Persentil ke-2 dan ke-96 agar latar kertas jadi putih bersih dan tinta lebih tegas
    const lowTarget = Math.floor(pixelCount * 0.02);
    const highTarget = Math.floor(pixelCount * 0.96);

    let lowClip = 0;
    let acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v];
      if (acc >= lowTarget) {
        lowClip = v;
        break;
      }
    }

    let highClip = 255;
    acc = 0;
    for (let v = 0; v < 256; v += 1) {
      acc += hist[v];
      if (acc >= highTarget) {
        highClip = v;
        break;
      }
    }

    const span = Math.max(16, highClip - lowClip);
    const contrastFactor = 1.35;

    for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
      // Stretch rentang luminance ke 0..255
      let val = ((gray[p] - lowClip) / span) * 255;
      // Tambah kontras di sekitar midpoint 145 agar kertas abu-abu muda terdorong ke putih
      val = (val - 145) * contrastFactor + 145;
      const clamped = val < 0 ? 0 : val > 255 ? 255 : Math.round(val);
      data[i] = clamped;
      data[i + 1] = clamped;
      data[i + 2] = clamped;
      data[i + 3] = 255;
    }

    ocrCtx.putImageData(imgData, 0, 0);
    const ocrDataUrl = ocrCanvas.toDataURL("image/jpeg", 0.9);

    return {
      previewDataUrl,
      ocrDataUrl,
      originalWidth: origW,
      originalHeight: origH,
      processedWidth: targetW,
      processedHeight: targetH,
      originalBytes: file.size,
      processedBytes: estimateDataUrlBytes(ocrDataUrl),
    };
  } finally {
    cleanup();
  }
}
