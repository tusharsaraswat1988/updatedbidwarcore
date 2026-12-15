import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import type { CloudinaryImageUpload } from "@/lib/cloudinary-upload";
import { uploadImageFile, uploadRegistrationPhotoFile } from "@/lib/cloudinary-upload";
import Cropper, { type Area } from "react-easy-crop";
import "react-easy-crop/react-easy-crop.css";
import imageCompression from "browser-image-compression";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import {
  Upload, Crop as CropIcon, Wand2, RotateCw, X, Loader2, Check,
  Image as ImageIcon, AlertTriangle,
} from "lucide-react";

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";

type Props = {
  open: boolean;
  onClose: () => void;
  initialUrl?: string;
  aspect?: number;
  title?: string;
  onSave: (upload: CloudinaryImageUpload) => void;
  /** Max output dimension after crop (default 800 — use 1920 for LED banners). */
  exportMaxWidthOrHeight?: number;
  /** Max upload size in MB after compression (default 0.4). */
  exportMaxSizeMB?: number;
  exportHint?: string;
  /** Upload endpoint mode. Public registration pages must opt into "registration-photo". */
  uploadMode?: "authenticated" | "registration-photo";
};

// Crop a source image (URL or data URL) to the given pixel area, optionally
// rotating it first. Returns a JPEG/PNG Blob suitable for further processing.
async function getCroppedBlob(
  src: string,
  area: Area,
  rotation: number,
  mime: string = "image/png",
): Promise<Blob> {
  const img = await loadImage(src);
  const rad = (rotation * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  const bBoxWidth = naturalWidth * cos + naturalHeight * sin;
  const bBoxHeight = naturalWidth * sin + naturalHeight * cos;

  // Draw rotated image into an intermediate canvas first.
  const interCanvas = document.createElement("canvas");
  interCanvas.width = bBoxWidth;
  interCanvas.height = bBoxHeight;
  const interCtx = interCanvas.getContext("2d");
  if (!interCtx) throw new Error("Canvas context not available");
  interCtx.translate(bBoxWidth / 2, bBoxHeight / 2);
  interCtx.rotate(rad);
  interCtx.drawImage(img, -naturalWidth / 2, -naturalHeight / 2);

  // Then crop the requested area.
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(area.width));
  out.height = Math.max(1, Math.round(area.height));
  const outCtx = out.getContext("2d");
  if (!outCtx) throw new Error("Canvas context not available");
  outCtx.drawImage(
    interCanvas,
    area.x, area.y, area.width, area.height,
    0, 0, out.width, out.height,
  );
  return new Promise<Blob>((resolve, reject) => {
    out.toBlob(b => (b ? resolve(b) : reject(new Error("toBlob failed"))), mime, 0.95);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = src;
  });
}

// Apply a small auto-enhance pass: contrast bump + slight saturation boost.
async function autoEnhance(src: string): Promise<Blob> {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context not available");
  ctx.filter = "contrast(1.12) saturate(1.18) brightness(1.04)";
  ctx.drawImage(img, 0, 0);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/png", 0.95);
  });
}


export function ImageEditorDialog({
  open,
  onClose,
  initialUrl,
  aspect = 1,
  title = "Edit Image",
  onSave,
  exportMaxWidthOrHeight = 800,
  exportMaxSizeMB = 0.4,
  exportHint,
  uploadMode = "authenticated",
}: Props) {
  // Image source loaded into the cropper. Either an object URL from a chosen
  // file, the original initialUrl, or a data URL produced by an effect.
  const [src, setSrc] = useState<string | undefined>(undefined);
  const [crop, setCrop] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  // Track object URLs we created so we can revoke them on unmount/replace.
  const objectUrlRef = useRef<string | null>(null);

  // (Re)load when the dialog opens or initialUrl changes. Revoke any object
  // URL we created during a prior session so we don't leak Blobs across opens.
  useEffect(() => {
    if (!open) {
      revokeCurrentObjectUrl();
      return;
    }
    revokeCurrentObjectUrl();
    setError(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
    setCroppedAreaPixels(null);
    setSrc(initialUrl || undefined);
  }, [open, initialUrl]);

  // Cleanup object URL on unmount.
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  function revokeCurrentObjectUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }

  function setSrcFromBlob(blob: Blob) {
    revokeCurrentObjectUrl();
    const url = URL.createObjectURL(blob);
    objectUrlRef.current = url;
    setSrc(url);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }

  function handleDragLeave(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) onPickFile(file);
  }

  const onCropComplete = useCallback((_area: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  const onCropAreaChange = useCallback((_area: Area, areaPixels: Area) => {
    setCroppedAreaPixels(areaPixels);
  }, []);

  function onPickFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file (PNG, JPG, WebP).");
      return;
    }
    setError(null);
    setSrcFromBlob(file);
  }

  async function handleAutoEnhance() {
    if (!src) return;
    setError(null);
    setProcessing("Enhancing...");
    try {
      const blob = await autoEnhance(src);
      setSrcFromBlob(blob);
    } catch (e) {
      setError("Could not enhance this image (it may be cross-origin). Try uploading a fresh file.");
    } finally {
      setProcessing(null);
    }
  }

  async function handleSave() {
    if (!src) return;
    setError(null);
    setProcessing("Preparing image...");
    try {
      // 1. Crop (with rotation) using current crop area, or centered aspect crop if no
      // crop interaction occurred yet.
      let blob: Blob;
      if (croppedAreaPixels) {
        blob = await getCroppedBlob(src, croppedAreaPixels, rotation, "image/png");
      } else {
        const img = await loadImage(src);
        const naturalWidth = img.naturalWidth || img.width;
        const naturalHeight = img.naturalHeight || img.height;
        let cropW = naturalWidth;
        let cropH = naturalHeight;
        if (aspect && aspect > 0) {
          if (naturalWidth / naturalHeight > aspect) {
            cropW = Math.round(naturalHeight * aspect);
          } else {
            cropH = Math.round(naturalWidth / aspect);
          }
        }
        const fallbackArea: Area = {
          x: Math.max(0, Math.round((naturalWidth - cropW) / 2)),
          y: aspect && aspect < 1 ? 0 : Math.max(0, Math.round((naturalHeight - cropH) / 2)),
          width: cropW,
          height: cropH,
        };
        blob = await getCroppedBlob(src, fallbackArea, rotation, "image/png");
      }
      // 2. Compress + cap dimensions for broadcast use (preserve PNG alpha without re-encoding if already within budget).
      const maxBytes = exportMaxSizeMB * 1024 * 1024;
      const croppedFile = new File([blob], "image.png", { type: blob.type || "image/png" });
      const compressed =
        blob.type === "image/png" && blob.size <= maxBytes
          ? croppedFile
          : await imageCompression(croppedFile, {
              maxSizeMB: exportMaxSizeMB,
              maxWidthOrHeight: exportMaxWidthOrHeight,
              useWebWorker: true,
              fileType: blob.type || "image/png",
            });
      // 3. Upload via API → Cloudinary. The server returns a secure HTTPS URL.
      setProcessing("Uploading to cloud storage...");
      const uploaded =
        uploadMode === "registration-photo"
          ? await uploadRegistrationPhotoFile(compressed, "image.png")
          : await uploadImageFile(compressed, "image.png");
      onSave(uploaded);
      onClose();
    } catch (e) {
      setError(
        e instanceof Error
          ? `Save failed: ${e.message}`
          : "Save failed. Please try again."
      );
    } finally {
      setProcessing(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose(); }}>
      <DialogContent className="p-0 gap-0 flex flex-col overflow-hidden w-[calc(100vw-0.5rem)] max-w-3xl max-h-[95dvh] fixed inset-x-1 bottom-0 top-auto translate-x-0 translate-y-0 rounded-t-2xl rounded-b-none sm:inset-x-auto sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:translate-x-[-50%] sm:translate-y-[-50%] sm:max-h-[90vh] sm:rounded-lg z-[100]">
        <DialogHeader className="px-4 pt-4 pb-3 sm:px-6 sm:pt-5 sm:pb-4 border-b border-border bg-card/50 flex-shrink-0">
          <DialogTitle className="flex items-center gap-2 text-lg">
            <CropIcon className="w-5 h-5 text-primary" /> {title}
          </DialogTitle>
          <p className="text-xs text-muted-foreground mt-1">Crop, rotate, and enhance — image is compressed and uploaded to cloud storage.</p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-h-0">
          <div className="px-4 py-4 sm:px-6 sm:py-5 space-y-4">
            {/* Cropper or empty state */}
            <div
              className={`relative w-full h-[min(42dvh,280px)] sm:h-[320px] rounded-lg border overflow-hidden transition-colors ${isDragging ? "border-primary bg-primary/5" : "border-border bg-stage/40"}`}
              onDragOver={handleDragOver}
              onDragEnter={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              {src ? (
                <>
                  <Cropper
                    image={src}
                    crop={crop}
                    zoom={zoom}
                    rotation={rotation}
                    aspect={aspect}
                    onCropChange={setCrop}
                    onZoomChange={setZoom}
                    onRotationChange={setRotation}
                    onCropComplete={onCropComplete}
                    onCropAreaChange={onCropAreaChange}
                    showGrid={true}
                    objectFit="contain"
                  />
                  {aspect && aspect < 1 ? (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center z-10">
                      {/* Face & Headroom Guideline Oval for Player Portraits */}
                      <div className="relative w-28 h-36 sm:w-32 sm:h-44 border-2 border-dashed border-primary/70 rounded-[50%_50%_45%_45%] shadow-[0_0_15px_rgba(59,130,246,0.35)] flex items-start justify-center pt-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-background/90 px-2 py-0.5 rounded-full border border-primary/40 -mt-3 shadow-sm">
                          Keep Face Here
                        </span>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <button
                  type="button"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground"
                  onClick={() => galleryInputRef.current?.click()}
                >
                  <ImageIcon className="w-12 h-12 opacity-30" />
                  <p className="text-sm px-4">Tap to choose from gallery, or use the buttons below.</p>
                </button>
              )}
              {processing && (
                <div className="absolute inset-0 bg-background/80 backdrop-blur flex flex-col items-center justify-center gap-3 z-10">
                  <Loader2 className="w-8 h-8 text-primary animate-spin" />
                  <p className="text-sm font-semibold text-center max-w-md px-4">{processing}</p>
                </div>
              )}
            </div>

            {/* Guidance for vertical portrait / player photo uploads */}
            {src && aspect && aspect < 1 ? (
              <p className="text-xs text-primary font-medium flex items-center justify-center gap-1.5 bg-primary/10 py-1.5 px-3 rounded-md border border-primary/20 text-center">
                <span>💡</span>
                <span>LED Screen Best Framing: Chehra aur kandhe guide ke andar set karein taaki live screen par perfect dikhe.</span>
              </p>
            ) : null}

            {/* Sliders — only shown when an image is loaded */}
            {src && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground">Zoom</Label>
                    <span className="text-xs font-mono text-muted-foreground">{zoom.toFixed(2)}×</span>
                  </div>
                  <Slider min={1} max={5} step={0.01} value={[zoom]} onValueChange={v => setZoom(v[0] ?? 1)} />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs text-muted-foreground flex items-center gap-1.5"><RotateCw className="w-3 h-3" /> Rotation</Label>
                    <span className="text-xs font-mono text-muted-foreground">{rotation}°</span>
                  </div>
                  <Slider min={0} max={360} step={1} value={[rotation]} onValueChange={v => setRotation(v[0] ?? 0)} />
                </div>
              </div>
            )}

            {/* Action buttons */}
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2">
              <input
                ref={galleryInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                className="hidden"
                onChange={e => onPickFile(e.target.files?.[0])}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
                capture="environment"
                className="hidden"
                onChange={e => onPickFile(e.target.files?.[0])}
              />
              <Button
                variant="outline"
                className="gap-2 h-11 sm:h-9 w-full sm:w-auto"
                onClick={() => galleryInputRef.current?.click()}
                disabled={!!processing}
              >
                <Upload className="w-4 h-4" /> {src ? "Replace from Gallery" : "Choose from Gallery"}
              </Button>
              <Button
                variant="outline"
                className="gap-2 h-11 sm:h-9 w-full sm:w-auto sm:hidden"
                onClick={() => cameraInputRef.current?.click()}
                disabled={!!processing}
              >
                <Upload className="w-4 h-4" /> {src ? "Retake Photo" : "Take Photo"}
              </Button>
              <Button
                variant="outline"
                className="gap-2 h-11 sm:h-9 w-full sm:w-auto"
                onClick={handleAutoEnhance}
                disabled={!src || !!processing}
              >
                <Wand2 className="w-4 h-4" /> Auto Enhance
              </Button>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-xs">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <p className="text-[11px] text-muted-foreground">
              {exportHint ??
                "Tip: drag and zoom inside the frame to crop your photo. What you set inside this frame is exactly how your photo will appear across the operator panel and live LED screens."}
            </p>
          </div>
        </div>

        {/* Sticky footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 px-4 py-3 sm:px-6 sm:py-4 border-t border-border bg-card/50 flex-shrink-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 h-11 sm:h-9 text-muted-foreground hover:text-destructive w-full sm:w-auto"
            onClick={() => { revokeCurrentObjectUrl(); setSrc(undefined); setError(null); }}
            disabled={!src || !!processing}
          >
            <X className="w-3.5 h-3.5" /> Clear
          </Button>
          <div className="hidden sm:block flex-1" />
          <Button variant="outline" onClick={onClose} disabled={!!processing} className="h-11 sm:h-9 w-full sm:w-auto">Cancel</Button>
          <Button onClick={handleSave} disabled={!src || !!processing} className="min-w-0 sm:min-w-[140px] h-11 sm:h-9 gap-2 w-full sm:w-auto">
            <Check className="w-4 h-4" /> {processing ? "Working..." : "Save Image"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
