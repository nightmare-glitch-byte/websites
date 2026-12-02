"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ImagePlus, Plus, Save, Trash2 } from "lucide-react";
import Image from "next/image";
import {
  getAurathonSponsors,
  getAurathonWinners,
  getEventGalleryItems,
  normalizeTeamMember,
  type AurathonSponsor,
  type AurathonWinner,
  type CmsRecord,
} from "@/lib/cms-content";
import { useCmsContent } from "@/components/use-cms-content";

type CollectionKey = "galleryItems" | "events" | "departments" | "aurathonEditions" | "team";
type EditorCollectionKey = CollectionKey | "founder";

type EditorField = {
  key: string;
  label: string;
  multiline?: boolean;
  required?: boolean;
};

const collectionFields: Record<EditorCollectionKey, EditorField[]> = {
  galleryItems: [
    { key: "title", label: "Photo title", required: true },
    { key: "category", label: "Gallery folder", required: true },
    { key: "meta", label: "Caption or event details" },
    { key: "image", label: "Uploaded image path" },
  ],
  events: [
    { key: "title", label: "Event name", required: true },
    { key: "date", label: "Date or timing", required: true },
    { key: "location", label: "Location" },
    { key: "summary", label: "Event description", multiline: true, required: true },
    { key: "poster", label: "Event poster" },
  ],
  departments: [
    { key: "name", label: "Department name", required: true },
    { key: "description", label: "Department description", multiline: true, required: true },
    { key: "focus", label: "Focus areas (one per line)", multiline: true },
  ],
  aurathonEditions: [
    { key: "year", label: "Edition year", required: true },
    { key: "title", label: "Edition title", required: true },
    { key: "subtitle", label: "Headline" },
    { key: "description", label: "Edition details", multiline: true, required: true },
    { key: "stats", label: "Statistics (value | label, one per line)", multiline: true },
    { key: "tracks", label: "Tracks (one per line)", multiline: true },
    { key: "faqs", label: "FAQs (question | answer, one per line)", multiline: true },
    { key: "history", label: "Edition history", multiline: true },
    { key: "image", label: "Uploaded image path" },
  ],
  team: [
    { key: "name", label: "Person's name", required: true },
    { key: "position", label: "Position / title", required: true },
    { key: "role", label: "Team or department" },
    { key: "detail", label: "Bio", multiline: true },
    { key: "image", label: "Uploaded image path" },
  ],
  founder: [
    { key: "name", label: "Founder name", required: true },
    { key: "position", label: "Title / role" },
    { key: "year", label: "Founding year" },
    { key: "detail", label: "Biography", multiline: true },
    { key: "image", label: "Uploaded photo" },
  ],
};

const collectionLabels: Record<EditorCollectionKey, string> = {
  galleryItems: "Gallery photos",
  events: "Events",
  departments: "Departments",
  aurathonEditions: "AURATHON editions",
  team: "Team",
  founder: "Founder profile",
};

const panelNames = ["1. Add event", "2. Add photos", "Departments", "AURATHON editions", "AURA copy", "Team"] as const;
type PanelName = (typeof panelNames)[number];

const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;
const TARGET_OPTIMIZED_SIZE_BYTES = 1536 * 1024;
const MAX_SOURCE_IMAGE_SIZE_BYTES = 50 * 1024 * 1024;
const MAX_OPTIMIZED_IMAGE_DIMENSION = 1920;

function makeBlankRecord(fields: EditorField[]): CmsRecord {
  return Object.fromEntries([["id", ""], ...fields.map(({ key }) => [key, ""])]) as CmsRecord;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("The browser could not compress this image."));
    }, type, quality);
  });
}

async function compressImageIfNeeded(file: File) {
  if (file.size > MAX_SOURCE_IMAGE_SIZE_BYTES) {
    throw new Error("Choose an image smaller than 50 MB before compression.");
  }
  if (file.type === "image/gif") {
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      throw new Error("Animated GIFs over 10 MB cannot be compressed without losing animation. Choose a smaller GIF.");
    }
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("The selected image could not be decoded for compression.");
  }

  if (
    file.size <= TARGET_OPTIMIZED_SIZE_BYTES &&
    Math.max(bitmap.width, bitmap.height) <= MAX_OPTIMIZED_IMAGE_DIMENSION
  ) {
    bitmap.close();
    return file;
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("The browser could not start image compression.");
  }

  const maxDimension = Math.max(bitmap.width, bitmap.height);
  let scale = Math.min(1, MAX_OPTIMIZED_IMAGE_DIMENSION / maxDimension);
  const outputType = file.type === "image/png" ? "image/webp" : file.type;
  const qualities = [0.88, 0.84, 0.8, 0.76];

  try {
    for (let resizeAttempt = 0; resizeAttempt < 9; resizeAttempt += 1) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of qualities) {
        const blob = await canvasToBlob(canvas, outputType, quality);
        if (blob.size <= TARGET_OPTIMIZED_SIZE_BYTES) {
          const extensionByType: Record<string, string> = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
          };
          const extension = extensionByType[blob.type];
          if (!extension) throw new Error("The browser returned an unsupported compressed image format.");
          const name = file.name.replace(/\.[^.]+$/, "");
          return new File([blob], `${name}.${extension}`, {
            type: blob.type,
            lastModified: file.lastModified,
          });
        }
      }

      scale *= 0.9;
    }
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }

  throw new Error("This image could not be optimized to 1.5 MB. Try a smaller image.");
}

async function readJsonResponse(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text.trim()) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

async function uploadImage(file: File) {
  const uploadFile = await compressImageIfNeeded(file);
  const prepareResponse = await fetch("/api/media/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mimeType: uploadFile.type, size: uploadFile.size }),
  });
  const prepareBody = await readJsonResponse(prepareResponse);
  if (!prepareResponse.ok) {
    const message = prepareBody && typeof prepareBody === "object" && "error" in prepareBody
      ? String(prepareBody.error)
      : `Could not prepare this image upload (HTTP ${prepareResponse.status}).`;
    throw new Error(message);
  }
  if (
    !prepareBody ||
    typeof prepareBody !== "object" ||
    !("id" in prepareBody) ||
    typeof prepareBody.id !== "string" ||
    !("uploadUrl" in prepareBody) ||
    typeof prepareBody.uploadUrl !== "string" ||
    !("headers" in prepareBody) ||
    !prepareBody.headers ||
    typeof prepareBody.headers !== "object" ||
    !("Content-Type" in prepareBody.headers) ||
    typeof prepareBody.headers["Content-Type"] !== "string"
  ) {
    throw new Error("The server returned an invalid image upload authorization.");
  }

  const storageResponse = await fetch(prepareBody.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": prepareBody.headers["Content-Type"] },
    body: uploadFile,
  });
  if (!storageResponse.ok) {
    throw new Error(`The image could not be uploaded to storage (HTTP ${storageResponse.status}). Check the bucket's allowed origins and try again.`);
  }

  const completeResponse = await fetch("/api/media/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: prepareBody.id }),
  });
  const completeBody = await readJsonResponse(completeResponse);
  if (!completeResponse.ok) {
    const message = completeBody && typeof completeBody === "object" && "error" in completeBody
      ? String(completeBody.error)
      : `Could not finish registering this image (HTTP ${completeResponse.status}).`;
    throw new Error(message);
  }
  if (
    !completeBody ||
    typeof completeBody !== "object" ||
    !("id" in completeBody) ||
    typeof completeBody.id !== "string" ||
    !("url" in completeBody) ||
    typeof completeBody.url !== "string"
  ) {
    throw new Error("The server returned an invalid completed image response.");
  }

  return { id: completeBody.id, url: completeBody.url };
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function getUniqueEventFolder(title: string, categories: string[], events: CmsRecord[], excludedEventId: string) {
  const base = title.trim().slice(0, 100) || "Event";
  const usedFolders = new Set(categories.map((category) => category.toLowerCase()));
  for (const event of events) {
    if (event.id !== excludedEventId && event.galleryFolder) {
      usedFolders.add(event.galleryFolder.toLowerCase());
    }
  }
  if (!usedFolders.has(base.toLowerCase())) return base;

  for (let suffix = 2; ; suffix += 1) {
    const ending = ` (${suffix})`;
    const candidate = `${base.slice(0, 100 - ending.length)}${ending}`;
    if (!usedFolders.has(candidate.toLowerCase())) return candidate;
  }
}

function getMediaId(image: string) {
  return /^\/api\/media\/([0-9a-f-]{36})$/i.exec(image)?.[1] ?? "";
}

function CollectionEditor({
  collection,
  items,
  categories,
  onSave,
  onDelete,
  hasAlbum,
  onCreateAlbum,
  onDeleteAlbum,
  onSelectItem,
}: {
  collection: EditorCollectionKey;
  items: CmsRecord[];
  categories: string[];
  onSave: (record: CmsRecord, options?: { createGalleryAlbum: boolean }) => Promise<boolean>;
  onDelete: (id: string) => Promise<void>;
  hasAlbum?: (record: CmsRecord) => boolean;
  onCreateAlbum?: (id: string) => Promise<boolean>;
  onDeleteAlbum?: (id: string) => Promise<boolean>;
  onSelectItem?: (id: string) => void;
}) {
  const fields = collectionFields[collection];
  const [draft, setDraft] = useState(() => makeBlankRecord(fields));
  const [editingId, setEditingId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [detachedImages, setDetachedImages] = useState<string[]>([]);
  const [detachedImagesReady, setDetachedImagesReady] = useState(false);
  const [createGalleryAlbum, setCreateGalleryAlbum] = useState(true);
  const [albumActionBusy, setAlbumActionBusy] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const editingRecord = items.find((item) => item.id === editingId);
  const editingRecordHasAlbum = Boolean(editingRecord && hasAlbum?.(editingRecord));

  const beginNew = () => {
    setDraft(makeBlankRecord(fields));
    setEditingId("");
    setMessage("");
    setDetachedImages([]);
    setDetachedImagesReady(false);
    setCreateGalleryAlbum(true);
  };

  const edit = (record: CmsRecord) => {
    setDraft(collection === "team" ? normalizeTeamMember(record) : { ...record });
    setEditingId(record.id);
    onSelectItem?.(record.id);
    setMessage("");
    setDetachedImages([]);
    setDetachedImagesReady(false);
    setCreateGalleryAlbum(Boolean(record.galleryFolder?.trim()));
  };

  const trackDetachedImages = (removed: string[], retained: string[]) => {
    const retainedSet = new Set(retained);
    const newlyDetached = removed.filter((image) => image && !retainedSet.has(image) && getMediaId(image));
    if (newlyDetached.length || retainedSet.size) {
      setDetachedImages((current) => [
        ...new Set([...current.filter((image) => !retainedSet.has(image)), ...newlyDetached]),
      ]);
      setDetachedImagesReady(false);
    }
  };

  const updateField = (key: string, value: string) => {
    const currentImage = draft[key];
    if ((key === "image" || key === "poster") && currentImage && currentImage !== value && getMediaId(currentImage)) {
      trackDetachedImages([currentImage], [
        value,
        ...getAurathonSponsors(draft).map((sponsor) => sponsor.logo),
        ...getAurathonWinners(draft).map((winner) => winner.image),
      ]);
    }
    if ((key === "image" || key === "poster") && value) {
      setDetachedImages((current) => current.filter((image) => image !== value));
    }
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const updateSponsors = (sponsors: AurathonSponsor[]) => {
    trackDetachedImages(
      getAurathonSponsors(draft).map((sponsor) => sponsor.logo),
      [
        ...sponsors.map((sponsor) => sponsor.logo),
        ...getAurathonWinners(draft).map((winner) => winner.image),
        draft.image ?? "",
      ],
    );
    setDraft((current) => ({
      ...current,
      sponsorDetails: JSON.stringify(sponsors),
      sponsors: sponsors.map((sponsor) => sponsor.name.trim()).filter(Boolean).join("\n"),
    }));
  };

  const updateWinners = (winners: AurathonWinner[]) => {
    trackDetachedImages(
      getAurathonWinners(draft).map((winner) => winner.image),
      [
        ...winners.map((winner) => winner.image),
        ...getAurathonSponsors(draft).map((sponsor) => sponsor.logo),
        draft.image ?? "",
      ],
    );
    setDraft((current) => ({
      ...current,
      winnerDetails: JSON.stringify(winners),
      winners: winners
        .map((winner) => `${winner.placement.trim()} | ${winner.team.trim()}`.trim())
        .filter((winner) => winner !== "|")
        .join("\n"),
    }));
  };

  const uploadStructuredImage = async (file: File, onUploaded: (url: string) => void) => {
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) || file.size > MAX_SOURCE_IMAGE_SIZE_BYTES) {
      setMessage("Choose a PNG, JPEG, WebP, or GIF image no larger than 50 MB.");
      return;
    }
    setBusy(true);
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      setMessage(file.type === "image/gif"
        ? "Large GIFs cannot be compressed without losing animation."
        : "Compressing this image to about 5 MB…");
    }
    try {
      const uploaded = await uploadImage(file);
      onUploaded(uploaded.url);
      setMessage("Image uploaded. Save the edition to publish it.");
    } catch (error) {
      console.error("Unable to upload AURATHON image.", error);
      setMessage(error instanceof Error ? error.message : "Could not upload this image.");
    } finally {
      setBusy(false);
    }
  };

  const deleteDetachedImage = async (image: string) => {
    const mediaId = getMediaId(image);
    if (!mediaId || !window.confirm("Permanently delete this unused image from storage?")) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/media/${mediaId}`, { method: "DELETE" });
      const responseText = await response.text();
      let body: unknown;
      try {
        body = responseText ? JSON.parse(responseText) : null;
      } catch {
        throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
      }
      if (!response.ok) {
        const errorMessage = body && typeof body === "object" && "error" in body
          ? String(body.error)
          : `Could not delete the image (HTTP ${response.status}).`;
        throw new Error(errorMessage);
      }
      setDetachedImages((current) => current.filter((item) => item !== image));
      setMessage("Unused image and database record deleted.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not delete the image.");
    } finally {
      setBusy(false);
    }
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const missing = fields.find(({ key, required }) => required && !draft[key]?.trim());
    if (missing) {
      setMessage(`${missing.label} is required.`);
      return;
    }
    if (collection === "aurathonEditions") {
      if (getAurathonSponsors(draft).some((sponsor) => !sponsor.name.trim())) {
        setMessage("Every sponsor needs a name.");
        return;
      }
      if (getAurathonWinners(draft).some((winner) => !winner.placement.trim() || !winner.team.trim())) {
        setMessage("Every winner needs a placement and team name.");
        return;
      }
    }
    setBusy(true);
    try {
      if (!await onSave(
        { ...draft, id: editingId || newId() },
        collection === "events" && !editingId ? { createGalleryAlbum } : undefined,
      )) {
        setMessage("Unable to save. See the error above and try again.");
        return;
      }
      setMessage("Changes saved to the database and published on the site.");
      setEditingId(editingId);
      if (detachedImages.length) setDetachedImagesReady(true);
      if (!editingId) {
        setDraft(makeBlankRecord(fields));
        setDetachedImages([]);
        setDetachedImagesReady(false);
        setCreateGalleryAlbum(true);
      }
    } catch (error) {
      console.error("Unable to save AURA content.", error);
      setMessage(error instanceof Error ? error.message : "Could not save changes to the database.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
      <div className="space-y-3">
        <button type="button" onClick={beginNew} className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-4 py-3 text-sm font-bold text-slate-950">
          <Plus size={17} /> Add {collectionLabels[collection].replace(/s$/, "")}
        </button>
        {items.map((item) => (
          <div key={item.id} className={`flex items-center gap-2 rounded-2xl border p-3 ${editingId === item.id ? "border-[#ffb347]/50 bg-[#ffb347]/10" : "border-white/10 bg-slate-950/30"}`}>
            <button type="button" onClick={() => edit(item)} className="min-w-0 flex-1 text-left">
              <span className="block truncate font-semibold text-white">{item.title || item.name || item.position || (item.year ? `${item.year} edition` : "Untitled")}</span>
              <span className="mt-1 block truncate text-xs text-slate-400">{item.position || item.category || item.role || item.date || item.year || ""}</span>
            </button>
            <button
              type="button"
              aria-label={`Delete ${item.title || item.name || item.year}`}
              disabled={busy}
              onClick={async () => {
                if (window.confirm("Delete this item? This cannot be undone.")) {
                  try {
                    await onDelete(item.id);
                    if (editingId === item.id) beginNew();
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : "Could not delete this item.");
                  }
                }
              }}
              className="rounded-xl p-2 text-slate-400 hover:bg-red-400/10 hover:text-red-300"
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {items.length === 0 ? <p className="rounded-2xl border border-dashed border-white/10 p-4 text-sm text-slate-400">No items yet. Add the first one to get started.</p> : null}
      </div>

      <form onSubmit={save} className="space-y-4 rounded-[26px] border border-white/10 bg-slate-950/30 p-5">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">{editingId ? "Edit item" : "New item"}</div>
          <h3 className="mt-2 text-xl font-bold text-white">{collectionLabels[collection]}</h3>
        </div>
        {fields.map((field) => (
          <div key={field.key}>
            {field.key === "image" || field.key === "poster" ? (
              <div>
                <div className="text-sm font-medium text-slate-300">{field.label}</div>
                <span className="mt-2 flex flex-wrap items-center gap-3">
                <span className="text-xs text-slate-400">Choose a PNG, JPEG, WebP, or GIF up to 50 MB. Images over 10 MB are compressed before upload.</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-xs font-semibold text-white hover:border-white/30 disabled:opacity-50"
                >
                  <ImagePlus size={14} /> {field.key === "poster" ? "Choose poster" : "Choose image"}
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  aria-label={field.key === "poster" ? "Upload event poster" : "Upload image"}
                  disabled={busy}
                  className="sr-only"
                  onChange={async (event) => {
                    const input = event.currentTarget;
                    const file = input.files?.[0];
                    if (!file) return;
                    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) || file.size > MAX_SOURCE_IMAGE_SIZE_BYTES) {
                      setMessage("Choose a PNG, JPEG, WebP, or GIF image no larger than 50 MB.");
                      input.value = "";
                      return;
                    }
                    setBusy(true);
                    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
                      setMessage(file.type === "image/gif"
                        ? "Large GIFs cannot be compressed without losing animation."
                        : "Compressing this image to about 5 MB…");
                    }
                    try {
                      const uploaded = await uploadImage(file);
                      updateField(field.key, uploaded.url);
                      setMessage("Image uploaded to private storage. Save the item to publish it.");
                    } catch (error) {
                      console.error("Unable to upload image.", error);
                      setMessage(error instanceof Error ? error.message : "Could not upload this image.");
                    } finally {
                      setBusy(false);
                      input.value = "";
                    }
                  }}
                />
                </span>
                {field.key === "poster" && getMediaId(draft[field.key] ?? "") ? (
                  <Image
                    unoptimized
                    src={draft[field.key]}
                    alt="Event poster preview"
                    width={160}
                    height={220}
                    className="mt-3 max-h-56 w-auto rounded-xl border border-white/10 object-contain"
                  />
                ) : null}
              </div>
            ) : (
              <label className="block text-sm font-medium text-slate-300">
                {field.label}
                {field.multiline ? (
                  <textarea
                    rows={field.key === "faqs" ? 5 : 3}
                    required={field.required}
                    value={draft[field.key] ?? ""}
                    onChange={(event) => updateField(field.key, event.target.value)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                  />
                ) : field.key === "category" || field.key === "galleryFolder" ? (
                  <select
                    required={field.required}
                    value={draft[field.key] ?? ""}
                    onChange={(event) => updateField(field.key, event.target.value)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                  >
                    <option value="">{field.required ? "Select a gallery folder" : "No gallery folder"}</option>
                    {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                ) : (
                  <input
                    type={field.key === "year" ? "number" : "text"}
                    min={field.key === "year" ? "1900" : undefined}
                    max={field.key === "year" ? "9999" : undefined}
                    step={field.key === "year" ? "1" : undefined}
                    required={field.required}
                    value={draft[field.key] ?? ""}
                    onChange={(event) => updateField(field.key, event.target.value)}
                    className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                  />
                )}
              </label>
            )}
            {field.key === "image" || field.key === "poster" ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {getMediaId(draft[field.key] ?? "") ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateField(field.key, "")}
                    className="rounded-full border border-white/10 px-3 py-2 text-xs text-slate-200 hover:border-white/30 disabled:opacity-50"
                  >
                    {field.key === "poster" ? "Remove poster from this event" : "Remove image from this item"}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
        {detachedImagesReady && detachedImages.length ? (
          <div className="rounded-xl border border-red-300/20 bg-red-300/[0.04] p-4">
            <div className="text-sm font-semibold text-red-100">Unused uploaded images</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {detachedImages.map((image, index) => (
                <button
                  key={image}
                  type="button"
                  disabled={busy}
                  onClick={() => deleteDetachedImage(image)}
                  className="rounded-full border border-red-300/20 px-3 py-2 text-xs text-red-200 hover:border-red-300/50 disabled:opacity-50"
                >
                  Delete removed image {index + 1}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {collection === "aurathonEditions" ? (
          <div className="space-y-6 rounded-2xl border border-[#ffb347]/20 bg-[#ffb347]/[0.04] p-4 sm:p-5">
            <p className="text-sm text-slate-300">
              The edition with the latest year is featured at the top of the public page. Older editions stay in the collapsible archive.
            </p>
            <section>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-white">Sponsors</h4>
                  <p className="mt-1 text-xs text-slate-400">Add each partner’s name and logo.</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateSponsors([...getAurathonSponsors(draft), { name: "", logo: "" }])}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Plus size={14} /> Add sponsor
                </button>
              </div>
              <div className="mt-4 space-y-3">
                {getAurathonSponsors(draft).map((sponsor, index) => (
                  <div key={`sponsor-${index}`} className="grid gap-3 rounded-xl border border-white/10 bg-slate-950/40 p-3 sm:grid-cols-[1fr_auto_auto] sm:items-center">
                    <input
                      type="text"
                      value={sponsor.name}
                      placeholder="Sponsor name"
                      aria-label={`Sponsor ${index + 1} name`}
                      disabled={busy}
                      onChange={(event) => updateSponsors(getAurathonSponsors(draft).map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}
                      className="w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-white"
                    />
                    {sponsor.logo ? (
                      <Image unoptimized src={sponsor.logo} alt={`${sponsor.name || "Sponsor"} logo preview`} width={96} height={64} className="max-h-16 w-24 rounded-lg bg-white object-contain p-2" />
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-white hover:border-white/30">
                        {sponsor.logo ? "Replace logo" : "Upload logo"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          aria-label={`Upload logo for ${sponsor.name || `sponsor ${index + 1}`}`}
                          disabled={busy}
                          className="sr-only"
                          onChange={async (event) => {
                            const input = event.currentTarget;
                            const file = input.files?.[0];
                            if (!file) return;
                            await uploadStructuredImage(file, (logo) =>
                              updateSponsors(getAurathonSponsors(draft).map((item, itemIndex) => itemIndex === index ? { ...item, logo } : item)),
                            );
                            input.value = "";
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Remove sponsor ${sponsor.name || index + 1}`}
                        onClick={() => updateSponsors(getAurathonSponsors(draft).filter((_, itemIndex) => itemIndex !== index))}
                        className="rounded-full border border-red-300/20 p-2 text-red-200 disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section className="border-t border-white/10 pt-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="font-bold text-white">Winners</h4>
                  <p className="mt-1 text-xs text-slate-400">Add a placement, team name, and optional team photo.</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateWinners([...getAurathonWinners(draft), { placement: "", team: "", image: "" }])}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Plus size={14} /> Add winner
                </button>
              </div>
              <div className="mt-4 space-y-3">
                {getAurathonWinners(draft).map((winner, index) => (
                  <div key={`winner-${index}`} className="grid gap-3 rounded-xl border border-white/10 bg-slate-950/40 p-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={winner.placement}
                      placeholder="Placement (e.g. 1st place)"
                      aria-label={`Winner ${index + 1} placement`}
                      disabled={busy}
                      onChange={(event) => updateWinners(getAurathonWinners(draft).map((item, itemIndex) => itemIndex === index ? { ...item, placement: event.target.value } : item))}
                      className="w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-white"
                    />
                    <input
                      type="text"
                      value={winner.team}
                      placeholder="Team name"
                      aria-label={`Winner ${index + 1} team name`}
                      disabled={busy}
                      onChange={(event) => updateWinners(getAurathonWinners(draft).map((item, itemIndex) => itemIndex === index ? { ...item, team: event.target.value } : item))}
                      className="w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-white"
                    />
                    <div className="flex items-center gap-3 sm:col-span-2">
                      {winner.image ? (
                        <Image unoptimized src={winner.image} alt={`${winner.team || "Winner"} photo preview`} width={96} height={72} className="max-h-20 w-24 rounded-lg object-cover" />
                      ) : null}
                      <label className="cursor-pointer rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-white hover:border-white/30">
                        {winner.image ? "Replace photo" : "Upload team photo"}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          aria-label={`Upload photo for ${winner.team || `winner ${index + 1}`}`}
                          disabled={busy}
                          className="sr-only"
                          onChange={async (event) => {
                            const input = event.currentTarget;
                            const file = input.files?.[0];
                            if (!file) return;
                            await uploadStructuredImage(file, (image) =>
                              updateWinners(getAurathonWinners(draft).map((item, itemIndex) => itemIndex === index ? { ...item, image } : item)),
                            );
                            input.value = "";
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Remove winner ${winner.team || index + 1}`}
                        onClick={() => updateWinners(getAurathonWinners(draft).filter((_, itemIndex) => itemIndex !== index))}
                        className="ml-auto rounded-full border border-red-300/20 p-2 text-red-200 disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : null}
        {collection === "events" && !editingId ? (
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={createGalleryAlbum}
              onChange={(event) => setCreateGalleryAlbum(event.target.checked)}
              className="mt-1 accent-[#ffb347]"
            />
            <span>
              <span className="block font-semibold text-white">Create a photo album for this event</span>
              <span className="mt-1 block text-xs text-slate-400">You can also create the album later from Step 2.</span>
            </span>
          </label>
        ) : null}
        {collection === "events" && editingId ? (
          <button
            type="button"
            disabled={busy || albumActionBusy}
            onClick={async () => {
              setAlbumActionBusy(true);
              try {
                if (editingRecordHasAlbum) {
                  if (await onDeleteAlbum?.(editingId)) {
                    const updatedDraft = { ...draft };
                    delete updatedDraft.galleryFolder;
                    delete updatedDraft.galleryCoverImage;
                    setDraft(updatedDraft);
                    setCreateGalleryAlbum(false);
                    setMessage("Album deleted. The event remains.");
                  }
                } else if (await onCreateAlbum?.(editingId)) {
                  setMessage("Album added. You can upload its photos in Step 2.");
                }
              } catch (error) {
                console.error("Unable to update event album.", error);
                setMessage(error instanceof Error ? error.message : "Could not update this event album.");
              } finally {
                setAlbumActionBusy(false);
              }
            }}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-50 ${
              editingRecordHasAlbum
                ? "border-red-300/20 text-red-200"
                : "border-white/15 text-white"
            }`}
          >
            {editingRecordHasAlbum ? <Trash2 size={15} /> : <Plus size={15} />}
            {albumActionBusy
              ? editingRecordHasAlbum ? "Deleting album…" : "Adding album…"
              : editingRecordHasAlbum ? "Delete this event’s album" : "Add album to this event"}
          </button>
        ) : null}
        {message ? <p role="status" className="text-sm text-[#ffdca8]">{message}</p> : null}
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50">
          <Save size={16} /> {busy ? "Saving..." : "Save changes"}
        </button>
      </form>
    </div>
  );
}

function AboutEditor({ values, onSave }: { values: Record<string, string>; onSave: (values: Record<string, string>) => Promise<boolean> }) {
  const fields = [
    ["headline", "About headline"],
    ["description", "About AURA"],
    ["objective", "Objective"],
    ["vision", "Vision"],
    ["values", "Values"],
    ["teamIntro", "Team introduction"],
  ];
  const [draft, setDraft] = useState(values);
  const [message, setMessage] = useState("");

  return (
    <form
      className="max-w-3xl space-y-4 rounded-[26px] border border-white/10 bg-slate-950/30 p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        try {
          setMessage(await onSave(draft) ? "AURA copy saved to the database." : "Unable to save. See the error above and try again.");
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Could not save AURA copy.");
        }
      }}
    >
      {fields.map(([key, label]) => (
        <label key={key} className="block text-sm font-medium text-slate-300">
          {label}
          <textarea
            rows={key === "headline" ? 2 : 4}
            value={draft[key] ?? ""}
            onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
            className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
          />
        </label>
      ))}
      {message ? <p role="status" className="text-sm text-[#ffdca8]">{message}</p> : null}
      <button type="submit" className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-5 py-3 text-sm font-bold text-slate-950">
        <Save size={16} /> Save AURA copy
      </button>
    </form>
  );
}

export function AdminContentManager() {
  const { content, saveContent, refreshContent, storageError, loaded } = useCmsContent();
  const [panel, setPanel] = useState<PanelName>("1. Add event");
  const [categoryName, setCategoryName] = useState("");
  const [categoryMessage, setCategoryMessage] = useState("");
  const [selectedEventId, setSelectedEventId] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [uploadProgress, setUploadProgress] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [coverSaving, setCoverSaving] = useState(false);
  const [albumDeleting, setAlbumDeleting] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [teamYearInput, setTeamYearInput] = useState("");
  const [teamArchiveMessage, setTeamArchiveMessage] = useState("");
  const [teamArchiveError, setTeamArchiveError] = useState("");
  const [teamTransitionBusy, setTeamTransitionBusy] = useState(false);
  const [teamYearSaving, setTeamYearSaving] = useState(false);
  const [archiveSaving, setArchiveSaving] = useState(false);
  const [archiveYearSaving, setArchiveYearSaving] = useState(false);
  const [selectedArchiveId, setSelectedArchiveId] = useState("");
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const updateRecords = async (
    collection: CollectionKey,
    record: CmsRecord,
    options?: { createGalleryAlbum: boolean },
  ) => {
    const items = content[collection];
    const exists = items.some((item) => item.id === record.id);
    const existingRecord = exists ? items.find((item) => item.id === record.id) : undefined;
    let updatedRecord = record;
    let updatedCategories = content.galleryCategories;
    let updatedGalleryItems = content.galleryItems;
    let updatedEvents = content.events;
    if (collection === "events") {
      const existingFolder = existingRecord?.galleryFolder?.trim();
      const shouldCreateAlbum = existingRecord
        ? Boolean(existingFolder) || options?.createGalleryAlbum === true
        : options?.createGalleryAlbum ?? true;
      if (shouldCreateAlbum) {
        const requestedFolder = record.galleryFolder?.trim() || existingFolder;
        const folderIsUsedByAnotherEvent = requestedFolder
          ? content.events.some(
              (event) =>
                event.id !== record.id &&
                event.galleryFolder?.trim().toLowerCase() === requestedFolder.toLowerCase(),
            )
          : false;
        const folder = requestedFolder && !folderIsUsedByAnotherEvent
          ? updatedCategories.find((category) => category.toLowerCase() === requestedFolder.toLowerCase()) || requestedFolder
          : getUniqueEventFolder(record.title, updatedCategories, content.events, record.id);
        updatedRecord = {
          ...record,
          galleryFolder: folder,
          galleryCoverImage: record.galleryCoverImage ?? existingRecord?.galleryCoverImage ?? "",
        };
        const previousAlbumPhotos = existingRecord
          ? getEventGalleryItems(existingRecord, content.events, content.galleryItems)
          : [];
        if (existingRecord?.galleryFolder?.trim().toLowerCase() !== folder.toLowerCase()) {
          const previousAlbumPhotoIds = new Set(previousAlbumPhotos.map((photo) => photo.id));
          updatedGalleryItems = content.galleryItems.map((photo) =>
            previousAlbumPhotoIds.has(photo.id) ? { ...photo, category: folder } : photo,
          );
        }
        if (!updatedCategories.some((category) => category.toLowerCase() === folder.toLowerCase())) {
          updatedCategories = [...updatedCategories, folder];
        }
      } else {
        updatedRecord = { ...record };
        delete updatedRecord.galleryFolder;
        delete updatedRecord.galleryCoverImage;
      }
    }
    const updatedCollectionRecords = exists
      ? items.map((item) => item.id === updatedRecord.id ? updatedRecord : item)
      : [...items, updatedRecord];
    if (collection === "events") updatedEvents = updatedCollectionRecords;
    if (
      collection === "galleryItems" &&
      existingRecord &&
      (existingRecord.image !== record.image || existingRecord.category !== record.category)
    ) {
      updatedEvents = content.events.map((event) =>
        event.galleryCoverImage === existingRecord.image ? { ...event, galleryCoverImage: "" } : event,
      );
    }

    try {
      await saveContent({
        ...content,
        galleryCategories: updatedCategories,
        galleryItems: collection === "galleryItems" ? updatedCollectionRecords : updatedGalleryItems,
        events: updatedEvents,
        [collection]: updatedCollectionRecords,
      });
      if (collection === "events") {
        setSelectedEventId(updatedRecord.id);
        setUploadMessage(updatedRecord.galleryFolder
          ? `Event saved. Its gallery folder is “${updatedRecord.galleryFolder}”.`
          : "Event saved without an album. You can create one later in Step 2.");
      }
      setSaveError("");
      return true;
    } catch (error) {
      console.error("Unable to save AURA content.", error);
      setSaveError(error instanceof Error ? error.message : "Could not save changes to the database.");
      return false;
    }
  };

  const createNewTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const newYear = teamYearInput.trim();
    const currentYear = content.teamYear || "2025-26";
    const archives = content.teamArchives ?? [];
    const archivedMembers = content.teamArchiveMembers ?? [];
    if (!newYear || newYear.length > 50) {
      setTeamArchiveError("Enter a team year or label of up to 50 characters.");
      return;
    }
    if ([currentYear, ...archives.map((archive) => archive.year)].some(
      (year) => year.trim().toLowerCase() === newYear.toLowerCase(),
    )) {
      setTeamArchiveError("That team year already exists. Choose a different year.");
      return;
    }
    if (!window.confirm(
      `Archive AURA Team ${currentYear} and start a new ${newYear} team? The current names, positions, details, and photos will be preserved.`,
    )) return;

    setTeamTransitionBusy(true);
    setTeamArchiveError("");
    setTeamArchiveMessage("");
    const archiveId = newId();
    try {
      await saveContent({
        ...content,
        teamYear: newYear,
        team: [],
        teamArchives: [...archives, { id: archiveId, year: currentYear }],
        teamArchiveMembers: [
          ...archivedMembers,
          ...content.team.map((member) => ({
            ...normalizeTeamMember(member),
            archiveId,
          })),
        ],
      });
      setTeamYearInput("");
      setSelectedArchiveId(archiveId);
      setTeamArchiveMessage(`AURA Team ${currentYear} is archived. Add the ${newYear} team members below.`);
      setSaveError("");
    } catch (error) {
      console.error("Unable to create a new AURA team.", error);
      setTeamArchiveError(error instanceof Error ? error.message : "Could not archive the current team.");
    } finally {
      setTeamTransitionBusy(false);
    }
  };

  const updateCurrentTeamYear = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const year = String(formData.get("teamYear") ?? "").trim();
    const archives = content.teamArchives ?? [];
    if (!year || year.length > 50) {
      setTeamArchiveError("Enter a current team year or label of up to 50 characters.");
      return;
    }
    if (archives.some((archive) => archive.year.trim().toLowerCase() === year.toLowerCase())) {
      setTeamArchiveError("That year already belongs to a previous team.");
      return;
    }

    setTeamYearSaving(true);
    setTeamArchiveError("");
    setTeamArchiveMessage("");
    try {
      await saveContent({ ...content, teamYear: year });
      setTeamArchiveMessage(`Current team year updated to ${year}.`);
      setSaveError("");
    } catch (error) {
      console.error("Unable to update the current team year.", error);
      setTeamArchiveError(error instanceof Error ? error.message : "Could not update the current team year.");
    } finally {
      setTeamYearSaving(false);
    }
  };

  const createPreviousTeam = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const year = String(formData.get("archiveYear") ?? "").trim();
    const archives = content.teamArchives ?? [];
    const currentYear = content.teamYear || "2025-26";
    if (!year || year.length > 50) {
      setTeamArchiveError("Enter a previous team year or label of up to 50 characters.");
      return;
    }
    if ([currentYear, ...archives.map((archive) => archive.year)].some(
      (existingYear) => existingYear.trim().toLowerCase() === year.toLowerCase(),
    )) {
      setTeamArchiveError("That team year already exists. Choose a different year.");
      return;
    }

    setArchiveSaving(true);
    setTeamArchiveError("");
    setTeamArchiveMessage("");
    const archiveId = newId();
    try {
      await saveContent({
        ...content,
        teamArchives: [...archives, { id: archiveId, year }],
        teamArchiveMembers: content.teamArchiveMembers ?? [],
      });
      setSelectedArchiveId(archiveId);
      setTeamArchiveMessage(`AURA Team ${year} was added. Add its members below.`);
      setSaveError("");
      form.reset();
    } catch (error) {
      console.error("Unable to add a previous AURA team.", error);
      setTeamArchiveError(error instanceof Error ? error.message : "Could not add the previous team.");
    } finally {
      setArchiveSaving(false);
    }
  };

  const updatePreviousTeamYear = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const archive = (content.teamArchives ?? []).find((item) => item.id === selectedArchiveId);
    if (!archive) return;
    const formData = new FormData(event.currentTarget);
    const year = String(formData.get("archiveYear") ?? "").trim();
    if (!year || year.length > 50) {
      setTeamArchiveError("Enter a previous team year or label of up to 50 characters.");
      return;
    }
    if (
      [content.teamYear || "2025-26", ...(content.teamArchives ?? [])
        .filter((item) => item.id !== archive.id)
        .map((item) => item.year)]
        .some((existingYear) => existingYear.trim().toLowerCase() === year.toLowerCase())
    ) {
      setTeamArchiveError("That team year already exists. Choose a different year.");
      return;
    }

    setArchiveYearSaving(true);
    setTeamArchiveError("");
    setTeamArchiveMessage("");
    try {
      await saveContent({
        ...content,
        teamArchives: (content.teamArchives ?? []).map((item) =>
          item.id === archive.id ? { ...item, year } : item,
        ),
      });
      setTeamArchiveMessage(`Previous team year updated to ${year}.`);
      setSaveError("");
    } catch (error) {
      console.error("Unable to update a previous team year.", error);
      setTeamArchiveError(error instanceof Error ? error.message : "Could not update the previous team year.");
    } finally {
      setArchiveYearSaving(false);
    }
  };

  const saveArchivedMember = async (archiveId: string, record: CmsRecord) => {
    const members = content.teamArchiveMembers ?? [];
    const archivedMember = { ...record, archiveId };
    const updatedMembers = members.some((member) => member.id === record.id)
      ? members.map((member) => member.id === record.id ? archivedMember : member)
      : [...members, archivedMember];
    try {
      await saveContent({ ...content, teamArchiveMembers: updatedMembers });
      setSaveError("");
      return true;
    } catch (error) {
      console.error("Unable to save a previous team member.", error);
      setSaveError(error instanceof Error ? error.message : "Could not save this previous team member.");
      return false;
    }
  };

  const removeArchivedMember = async (archiveId: string, memberId: string) => {
    try {
      await saveContent({
        ...content,
        teamArchiveMembers: (content.teamArchiveMembers ?? []).filter(
          (member) => member.archiveId !== archiveId || member.id !== memberId,
        ),
      });
      setSaveError("");
    } catch (error) {
      console.error("Unable to delete a previous team member.", error);
      setSaveError(error instanceof Error ? error.message : "Could not delete this previous team member.");
      throw error;
    }
  };

  const saveFounder = async (record: CmsRecord) => {
    try {
      await saveContent({ ...content, founder: record });
      setSaveError("");
      return true;
    } catch (error) {
      console.error("Unable to save the AURA founder profile.", error);
      setSaveError(error instanceof Error ? error.message : "Could not save the founder profile.");
      return false;
    }
  };

  const removeFounder = async (id: string) => {
    if (content.founder?.id !== id) return;
    const contentWithoutFounder = { ...content };
    delete contentWithoutFounder.founder;
    try {
      await saveContent(contentWithoutFounder);
      setSaveError("");
    } catch (error) {
      console.error("Unable to remove the AURA founder profile.", error);
      setSaveError(error instanceof Error ? error.message : "Could not remove the founder profile.");
      throw error;
    }
  };

  const removeRecord = async (collection: CollectionKey, id: string) => {
    try {
      const removedItem = collection === "galleryItems"
        ? content.galleryItems.find((item) => item.id === id)
        : undefined;
      const updatedEvents = removedItem
        ? content.events.map((event) =>
            event.galleryCoverImage === removedItem.image ? { ...event, galleryCoverImage: "" } : event,
          )
        : content.events;
      await saveContent({
        ...content,
        events: updatedEvents,
        [collection]: content[collection].filter((item) => item.id !== id),
      });
      if (collection === "events" && selectedEventId === id) {
        setSelectedEventId("");
        setUploadMessage("");
      }
      setSaveError("");
    } catch (error) {
      console.error("Unable to delete AURA content.", error);
      setSaveError(error instanceof Error ? error.message : "Could not save this deletion to the database.");
      throw error;
    }
  };

  const addCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name) {
      setCategoryMessage("Enter a folder name first.");
      return;
    }
    if (content.galleryCategories.some((category) => category.toLowerCase() === name.toLowerCase())) {
      setCategoryMessage("That folder already exists.");
      return;
    }
    try {
      await saveContent({ ...content, galleryCategories: [...content.galleryCategories, name] });
      setCategoryName("");
      setSaveError("");
      setCategoryMessage("Folder created.");
    } catch (error) {
      console.error("Unable to save gallery category.", error);
      setSaveError(error instanceof Error ? error.message : "Could not save this category to the database.");
      setCategoryMessage("Could not save this folder.");
    }
  };

  const selectedEvent = content.events.find((event) => event.id === selectedEventId);
  const selectedAlbumItems = selectedEvent
    ? getEventGalleryItems(selectedEvent, content.events, content.galleryItems)
    : [];
  const selectedEventPhotos = selectedAlbumItems.filter((item) => Boolean(item.image));
  const selectedEventHasAlbum = Boolean(selectedEvent?.galleryFolder?.trim() || selectedAlbumItems.length);

  const saveAlbumCover = async (image: string) => {
    if (!selectedEvent) return;
    setCoverSaving(true);
    setUploadError("");
    setUploadMessage("");
    try {
      await saveContent({
        ...content,
        events: content.events.map((event) =>
          event.id === selectedEvent.id ? { ...event, galleryCoverImage: image } : event,
        ),
      });
      setUploadMessage(image ? `Album cover updated for “${selectedEvent.title}”.` : "Album cover cleared; the first photo will be used.");
    } catch (error) {
      console.error("Unable to save event album cover.", error);
      setUploadError(error instanceof Error ? error.message : "Could not save this album cover.");
    } finally {
      setCoverSaving(false);
    }
  };

  const createEventAlbum = async (eventId?: string) => {
    const event = eventId
      ? content.events.find((item) => item.id === eventId)
      : selectedEvent;
    if (!event) return false;
    const albumItems = getEventGalleryItems(event, content.events, content.galleryItems);
    if (event.galleryFolder?.trim() || albumItems.length) return false;
    setCoverSaving(true);
    setUploadError("");
    setUploadMessage("");
    try {
      if (await updateRecords("events", event, { createGalleryAlbum: true })) {
        setUploadMessage(`Album created for “${event.title}”. You can now add photos.`);
        return true;
      }
      return false;
    } finally {
      setCoverSaving(false);
    }
  };

  const deleteEventAlbum = async (eventId?: string) => {
    const event = eventId
      ? content.events.find((item) => item.id === eventId)
      : selectedEvent;
    if (!event) return false;
    const albumItems = getEventGalleryItems(event, content.events, content.galleryItems);
    if (!event.galleryFolder?.trim() && albumItems.length === 0) return false;
    const photoCount = albumItems.filter((item) => Boolean(item.image)).length;
    const photoLabel = photoCount === 1 ? "1 image" : `${photoCount} images`;
    if (!window.confirm(
      `Delete the album for “${event.title}” and remove its ${photoLabel} from storage? The event will remain.`,
    )) return false;

    setAlbumDeleting(true);
    setUploadError("");
    setUploadMessage("");
    try {
      const response = await fetch(`/api/admin/events/${encodeURIComponent(event.id)}/album`, {
        method: "DELETE",
      });
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        if (response.ok) throw new Error("The album service returned an invalid response.");
      }
      const refreshed = await refreshContent({ force: true });
      if (!response.ok) {
        const message = body && typeof body === "object" && "error" in body
          ? String(body.error)
          : "Could not delete this event album.";
        if (!refreshed) {
          throw new Error(`${message} The latest content could not be refreshed; reload the page to check the album status.`);
        }
        throw new Error(message);
      }
      if (!refreshed) {
        throw new Error("The album was deleted, but the latest content could not be refreshed. Reload the page.");
      }
      setUploadMessage(`Album deleted for “${event.title}”. The event remains.`);
      return true;
    } finally {
      setAlbumDeleting(false);
    }
  };

  const deleteSelectedEventAlbum = async () => {
    try {
      await deleteEventAlbum(selectedEvent?.id);
    } catch (error) {
      console.error("Unable to delete event album.", error);
      setUploadError(error instanceof Error ? error.message : "Could not delete this event album.");
    }
  };

  const uploadPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    if (files.length === 0) return;

    const selectedEvent = content.events.find((event) => event.id === selectedEventId);
    if (!selectedEvent) {
      setUploadError("Select an event first. You can create one in Step 1.");
      input.value = "";
      return;
    }
    const unsupportedFile = files.find(
      (file) =>
        !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type) ||
          file.size > MAX_SOURCE_IMAGE_SIZE_BYTES,
    );
    if (unsupportedFile) {
        setUploadError(`${unsupportedFile.name}: choose a PNG, JPEG, WebP, or GIF image up to 50 MB.`);
      input.value = "";
      return;
    }

    setUploadBusy(true);
    setUploadError("");
    setUploadMessage("");
    let nextContent = content;
    let uploadedCount = 0;
    try {
      let eventFolder = selectedEvent.galleryFolder?.trim();
      const folderUsedByAnotherEvent = content.events.some(
        (event) =>
          event.id !== selectedEvent.id &&
          event.galleryFolder?.trim().toLowerCase() === eventFolder?.toLowerCase(),
      );
      const eventFolderCategoryExists = eventFolder && nextContent.galleryCategories.some(
        (category) => category.toLowerCase() === eventFolder?.toLowerCase(),
      );
      if (!eventFolder || folderUsedByAnotherEvent || !eventFolderCategoryExists) {
        eventFolder = getUniqueEventFolder(selectedEvent.title, nextContent.galleryCategories, nextContent.events, selectedEvent.id);
        const updatedEvent = { ...selectedEvent, galleryFolder: eventFolder };
        const previousAlbumPhotoIds = new Set(
          getEventGalleryItems(selectedEvent, content.events, content.galleryItems).map((photo) => photo.id),
        );
        nextContent = {
          ...nextContent,
          galleryCategories: [...nextContent.galleryCategories, eventFolder],
          galleryItems: nextContent.galleryItems.map((photo) =>
            previousAlbumPhotoIds.has(photo.id) ? { ...photo, category: eventFolder } : photo,
          ),
          events: nextContent.events.map((event) => event.id === selectedEvent.id ? updatedEvent : event),
        };
        await saveContent(nextContent);
      }
      eventFolder = nextContent.galleryCategories.find(
        (category) => category.toLowerCase() === eventFolder?.toLowerCase(),
      ) ?? eventFolder;

      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        setUploadProgress(
          `${file.type === "image/gif" ? "Uploading" : "Preparing and uploading"} ${index + 1} of ${files.length}: ${file.name}`,
        );
        const uploaded = await uploadImage(file);
        const event = nextContent.events.find((item) => item.id === selectedEvent.id);
        const photo: CmsRecord = {
          id: newId(),
          title: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Untitled photo",
          category: eventFolder,
          meta: event ? `${event.title}${event.date ? ` · ${event.date}` : ""}` : "",
          image: uploaded.url,
        };
        nextContent = {
          ...nextContent,
          galleryItems: [...nextContent.galleryItems, photo],
        };
        try {
          await saveContent(nextContent);
        } catch (saveError) {
          let cleanupResponse: Response;
          try {
            cleanupResponse = await fetch(`/api/admin/media/${uploaded.id}`, { method: "DELETE" });
          } catch (cleanupError) {
            const cleanupMessage = cleanupError instanceof Error ? cleanupError.message : "The cleanup request failed.";
            throw new Error(`Could not publish ${file.name}; the uploaded image may need cleanup: ${cleanupMessage}`);
          }
          if (!cleanupResponse.ok) {
            throw new Error(`Could not confirm publishing ${file.name}; cleanup returned HTTP ${cleanupResponse.status}. Refresh the gallery before trying again.`);
          }
          throw saveError;
        }
        uploadedCount += 1;
      }
      setUploadMessage(`${uploadedCount} ${uploadedCount === 1 ? "photo" : "photos"} added to “${selectedEvent.title}” and published.`);
    } catch (error) {
      console.error("Unable to upload gallery photos.", error);
      const message = error instanceof Error ? error.message : "Could not upload the selected photos.";
      setUploadError(uploadedCount > 0
        ? `${uploadedCount} photo${uploadedCount === 1 ? "" : "s"} were published before the upload stopped: ${message}`
        : message);
    } finally {
      setUploadBusy(false);
      setUploadProgress("");
      input.value = "";
    }
  };

  const collectionsByPanel: Record<PanelName, CollectionKey | null> = {
    "1. Add event": "events",
    "2. Add photos": null,
    Departments: "departments",
    "AURATHON editions": "aurathonEditions",
    "AURA copy": null,
    Team: "team",
  };
  const activeCollection = collectionsByPanel[panel];
  const selectedArchive = (content.teamArchives ?? []).find((archive) => archive.id === selectedArchiveId);
  const selectedArchivedMembers = selectedArchive
    ? (content.teamArchiveMembers ?? []).filter((member) => member.archiveId === selectedArchive.id)
    : [];

  if (!loaded) {
    if (storageError) {
      return <section role="alert" className="mt-10 rounded-[30px] border border-red-300/20 bg-red-300/10 p-7 text-red-200">{storageError}</section>;
    }
    return <section className="mt-10 rounded-[30px] border border-white/10 bg-[#091b2a] p-7 text-slate-300">Loading website content…</section>;
  }

  return (
    <section className="mt-10 rounded-[30px] border border-white/10 bg-[#091b2a] p-5 sm:p-7">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ffb347]">Website content</div>
          <h2 className="mt-2 text-2xl font-black text-white">Manage the public pages</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-300">Saved changes are written to the database and appear on the public website.</p>
        </div>
        <span className="rounded-full border border-emerald-300/20 bg-emerald-200/10 px-3 py-2 text-xs font-semibold text-emerald-100">Persistent database · administrator access</span>
      </div>

      {storageError || saveError ? <p role="alert" className="mb-4 rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-sm text-red-200">{storageError || saveError}</p> : null}

      <div className="mb-6 flex gap-2 overflow-x-auto pb-2">
        {panelNames.map((name) => (
          <button key={name} type="button" onClick={() => setPanel(name)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${panel === name ? "border-transparent bg-gradient-to-r from-[#ffb347] to-[#2ec5c4] text-slate-950" : "border-white/10 bg-white/5 text-slate-200"}`}>
            {name}
          </button>
        ))}
      </div>

      {panel === "1. Add event" ? (
        <p className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-6 text-slate-300">
          Step 1: Enter the event name, date, location, and description. Choose whether to create an album now; you can also add one later from Step 2.
        </p>
      ) : null}

      {panel === "2. Add photos" ? (
        <div className="space-y-5">
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">Step 2 of 2</div>
            <h3 className="mt-2 text-xl font-bold text-white">Choose an event, then choose photos</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              Select an existing event or create one in Step 1. If it has no album yet, create one here or choose photos to create it automatically.
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
              <label className="block text-sm font-medium text-slate-300">
                Event
                <select
                  value={selectedEventId}
                  disabled={uploadBusy || coverSaving || albumDeleting}
                  onChange={(event) => {
                    setSelectedEventId(event.target.value);
                    setUploadError("");
                    setUploadMessage("");
                  }}
                  className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900/80 px-4 py-3 text-white"
                >
                  <option value="">Select an event</option>
                  {content.events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.title}{event.date ? ` · ${event.date}` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  disabled={uploadBusy || coverSaving || albumDeleting || !content.events.some((event) => event.id === selectedEventId)}
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-5 py-3 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  <ImagePlus size={17} /> {uploadBusy ? "Uploading…" : "Choose photos"}
                </button>
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  aria-label="Choose gallery photos"
                  disabled={uploadBusy || coverSaving || albumDeleting}
                  className="sr-only"
                  onChange={uploadPhotos}
                />
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-400">PNG, JPEG, WebP, or GIF · up to 50 MB selected · files over 10 MB compress to 5 MB · large GIFs must be under 10 MB</p>
            {selectedEvent && !selectedEventHasAlbum ? (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5">
                <div>
                  <h4 className="font-semibold text-white">No album yet</h4>
                  <p className="mt-1 text-xs text-slate-400">Create an album now, or choose photos to create one automatically.</p>
                </div>
                <button
                  type="button"
                  disabled={coverSaving || uploadBusy || albumDeleting}
                  onClick={() => void createEventAlbum()}
                  className="rounded-full border border-white/15 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {coverSaving ? "Creating…" : "Create album"}
                </button>
              </div>
            ) : null}
            {selectedEvent && selectedEventHasAlbum ? (
              <div className="mt-6 border-t border-white/10 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-semibold text-white">Album: {selectedEvent.galleryFolder?.trim() || selectedEvent.title}</h4>
                    <p className="mt-1 text-xs text-slate-400">Linked to {selectedEvent.title}. Choose a photo already uploaded to this event; the first photo is used until you choose a cover.</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selectedEvent.galleryCoverImage ? (
                      <button
                        type="button"
                        disabled={coverSaving || uploadBusy || albumDeleting}
                        onClick={() => void saveAlbumCover("")}
                        className="rounded-full border border-white/10 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50"
                      >
                        Use first photo
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={coverSaving || uploadBusy || albumDeleting}
                      onClick={() => void deleteSelectedEventAlbum()}
                      className="inline-flex items-center gap-2 rounded-full border border-red-300/20 px-3 py-2 text-xs font-semibold text-red-200 disabled:opacity-50"
                    >
                      <Trash2 size={14} /> {albumDeleting ? "Deleting…" : "Delete album"}
                    </button>
                  </div>
                </div>
                {selectedEventPhotos.length ? (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {selectedEventPhotos.map((photo, index) => {
                      const isCover = selectedEvent.galleryCoverImage
                        ? selectedEvent.galleryCoverImage === photo.image
                        : index === 0;
                      return (
                        <button
                          key={photo.id}
                          type="button"
                          aria-pressed={isCover}
                          disabled={coverSaving || uploadBusy || albumDeleting}
                          onClick={() => void saveAlbumCover(photo.image)}
                          className={`overflow-hidden rounded-xl border text-left transition disabled:opacity-50 ${
                            isCover ? "border-[#ffb347] ring-2 ring-[#ffb347]/30" : "border-white/10 hover:border-white/30"
                          }`}
                        >
                          <div className="relative h-28 bg-slate-900">
                            <Image unoptimized fill sizes="25vw" src={photo.image} alt="" className="object-cover" />
                            {isCover ? (
                              <span className="absolute left-2 top-2 rounded-full bg-slate-950/80 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#ffcf82]">
                                Album cover
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-4 rounded-xl border border-dashed border-white/10 p-4 text-sm text-slate-400">
                    Upload a photo to this event first; then you can choose it as the album cover.
                  </p>
                )}
              </div>
            ) : null}
            {uploadProgress ? <p role="status" className="mt-4 text-sm text-[#ffdca8]">{uploadProgress}</p> : null}
            {uploadError ? <p role="alert" className="mt-4 rounded-xl border border-red-300/20 bg-red-300/10 p-3 text-sm text-red-200">{uploadError}</p> : null}
            {uploadMessage ? <p role="status" className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100">{uploadMessage}</p> : null}
          </section>

          <details className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <summary className="cursor-pointer font-semibold text-white">Create or manage folders</summary>
            <form onSubmit={addCategory} className="mt-4 flex flex-wrap gap-2">
              <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} aria-label="New gallery folder" placeholder="Folder name" className="min-w-52 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2 text-sm text-white" />
              <button type="submit" className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white"><Plus size={15} /> Create folder</button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              {content.galleryCategories.map((folder) => (
                <span key={folder} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-slate-950/40 px-3 py-1.5 text-xs text-slate-200">
                  {folder}
                  <button type="button" aria-label={`Remove ${folder} folder`} onClick={async () => {
                    if (
                      content.galleryItems.some((item) => item.category === folder) ||
                      content.events.some((item) => item.galleryFolder === folder)
                    ) {
                      setCategoryMessage("Move the photos and unlink events from this folder before removing it.");
                      return;
                    }
                    try {
                      await saveContent({ ...content, galleryCategories: content.galleryCategories.filter((item) => item !== folder) });
                      setSaveError("");
                      setCategoryMessage("Folder removed.");
                    } catch (error) {
                      console.error("Unable to remove gallery folder.", error);
                      setSaveError(error instanceof Error ? error.message : "Could not save the folder change.");
                      setCategoryMessage("Could not save the folder change.");
                    }
                  }} className="font-bold text-slate-400 hover:text-red-300">×</button>
                </span>
              ))}
            </div>
            {categoryMessage ? <p role="status" className="mt-3 text-xs text-[#ffdca8]">{categoryMessage}</p> : null}
          </details>

          <details className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <summary className="cursor-pointer font-semibold text-white">Advanced: edit photo titles or remove photos</summary>
            <div className="mt-4">
              <CollectionEditor
                collection="galleryItems"
                items={content.galleryItems}
                categories={content.galleryCategories}
                onSave={(record) => updateRecords("galleryItems", record)}
                onDelete={(id) => removeRecord("galleryItems", id)}
              />
            </div>
          </details>
        </div>
      ) : activeCollection ? (
        <>
          {activeCollection === "team" ? (
            <>
              <section className="mb-6 rounded-[26px] border border-white/10 bg-slate-950/30 p-5">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">Society founder</div>
                <h3 className="mt-2 text-xl font-bold text-white">Founder profile</h3>
                <p className="mt-2 text-sm leading-6 text-slate-300">
                  This profile appears on the public Team page once a name is saved.
                </p>
                <div className="mt-5">
                  <CollectionEditor
                    key={`founder-${content.founder?.id ?? "new"}`}
                    collection="founder"
                    items={content.founder ? [content.founder] : []}
                    categories={content.galleryCategories}
                    onSave={saveFounder}
                    onDelete={removeFounder}
                  />
                </div>
              </section>

              <section className="mb-6 grid gap-5 lg:grid-cols-2">
                <div className="rounded-[26px] border border-white/10 bg-slate-950/30 p-5">
                  <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">Current team</div>
                  <h3 className="mt-2 text-xl font-bold text-white">AURA Team {content.teamYear || "2025-26"}</h3>
                  <form onSubmit={updateCurrentTeamYear} className="mt-4 flex flex-wrap gap-2">
                    <input
                      key={content.teamYear}
                      name="teamYear"
                      defaultValue={content.teamYear || "2025-26"}
                      aria-label="Current team year"
                      maxLength={50}
                      required
                      disabled={teamYearSaving}
                      className="min-w-52 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                    />
                    <button
                      type="submit"
                      disabled={teamYearSaving}
                      className="rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {teamYearSaving ? "Saving…" : "Update current year"}
                    </button>
                  </form>

                  <h4 className="mt-6 font-semibold text-white">Archive current team and start a new one</h4>
                  <p className="mt-2 text-sm leading-6 text-slate-300">
                    The current members and their photos will be preserved in the previous teams list.
                  </p>
                  <form onSubmit={createNewTeam} className="mt-3 flex flex-wrap gap-2">
                    <input
                      value={teamYearInput}
                      onChange={(event) => setTeamYearInput(event.target.value)}
                      aria-label="New team year"
                      placeholder="For example, 2026-27"
                      maxLength={50}
                      required
                      disabled={teamTransitionBusy}
                      className="min-w-52 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                    />
                    <button
                      type="submit"
                      disabled={teamTransitionBusy}
                      className="rounded-xl bg-gradient-to-r from-[#ffb347] to-[#f16b54] px-4 py-3 text-sm font-bold text-slate-950 disabled:opacity-50"
                    >
                      {teamTransitionBusy ? "Archiving…" : "Archive & start"}
                    </button>
                  </form>
                </div>

                <div className="rounded-[26px] border border-white/10 bg-slate-950/30 p-5">
                  <h3 className="text-xl font-bold text-white">Previous teams</h3>
                  <p className="mt-2 text-sm text-slate-300">Add past rosters manually or select a year to edit its members.</p>
                  <form onSubmit={createPreviousTeam} className="mt-4 flex flex-wrap gap-2">
                    <input
                      key={`new-archive-${(content.teamArchives ?? []).length}`}
                      name="archiveYear"
                      aria-label="Previous team year"
                      placeholder="Previous team year, e.g. 2023-24"
                      maxLength={50}
                      required
                      disabled={archiveSaving}
                      className="min-w-52 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                    />
                    <button
                      type="submit"
                      disabled={archiveSaving}
                      className="rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {archiveSaving ? "Adding…" : "Add previous team"}
                    </button>
                  </form>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(content.teamArchives ?? []).slice().reverse().map((archive) => {
                      const memberCount = (content.teamArchiveMembers ?? []).filter(
                        (member) => member.archiveId === archive.id,
                      ).length;
                      return (
                        <button
                          key={archive.id}
                          type="button"
                          aria-pressed={selectedArchiveId === archive.id}
                          onClick={() => setSelectedArchiveId(archive.id)}
                          className={`rounded-full border px-4 py-2 text-sm font-semibold ${
                            selectedArchiveId === archive.id
                              ? "border-[#ffb347] bg-[#ffb347] text-slate-950"
                              : "border-white/10 bg-white/5 text-slate-200"
                          }`}
                        >
                          AURA Team {archive.year} · {memberCount} members
                        </button>
                      );
                    })}
                    {(content.teamArchives ?? []).length === 0 ? (
                      <p className="w-full rounded-xl border border-dashed border-white/10 p-4 text-sm text-slate-400">No previous teams yet.</p>
                    ) : null}
                  </div>
                </div>
              </section>

              {teamArchiveError ? <p role="alert" className="mb-4 text-sm text-red-200">{teamArchiveError}</p> : null}
              {teamArchiveMessage ? <p role="status" className="mb-4 text-sm text-emerald-200">{teamArchiveMessage}</p> : null}

              {selectedArchive ? (
                <section className="mb-6 rounded-[26px] border border-white/10 bg-slate-950/30 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffb347]">Edit previous roster</div>
                      <h3 className="mt-2 text-xl font-bold text-white">AURA Team {selectedArchive.year}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedArchiveId("")}
                      className="rounded-full border border-white/10 px-4 py-2 text-sm text-slate-200"
                    >
                      Close editor
                    </button>
                  </div>
                  <form onSubmit={updatePreviousTeamYear} className="mt-4 flex flex-wrap gap-2">
                    <input
                      key={`${selectedArchive.id}-${selectedArchive.year}`}
                      name="archiveYear"
                      defaultValue={selectedArchive.year}
                      aria-label="Edit previous team year"
                      maxLength={50}
                      required
                      disabled={archiveYearSaving}
                      className="min-w-52 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-3 text-sm text-white"
                    />
                    <button
                      type="submit"
                      disabled={archiveYearSaving}
                      className="rounded-xl border border-white/15 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {archiveYearSaving ? "Saving…" : "Save team year"}
                    </button>
                  </form>
                  <div className="mt-6">
                    <CollectionEditor
                      key={`archive-members-${selectedArchive.id}`}
                      collection="team"
                      items={selectedArchivedMembers}
                      categories={content.galleryCategories}
                      onSave={(record) => saveArchivedMember(selectedArchive.id, record)}
                      onDelete={(memberId) => removeArchivedMember(selectedArchive.id, memberId)}
                    />
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
          {activeCollection === "team" ? (
            <section className="mt-8">
              <h3 className="mb-4 text-xl font-bold text-white">Current team members</h3>
              <CollectionEditor
                key={`team-${content.teamYear || "2025-26"}`}
                collection="team"
                items={content.team}
                categories={content.galleryCategories}
                onSave={(record) => updateRecords("team", record)}
                onDelete={(id) => removeRecord("team", id)}
              />
            </section>
          ) : (
            <CollectionEditor
              key={activeCollection}
              collection={activeCollection}
              items={content[activeCollection]}
              categories={content.galleryCategories}
              onSave={(record) => updateRecords(activeCollection, record)}
              onDelete={(id) => removeRecord(activeCollection, id)}
              hasAlbum={(event) => Boolean(
                event.galleryFolder?.trim() ||
                getEventGalleryItems(event, content.events, content.galleryItems).length,
              )}
              onCreateAlbum={createEventAlbum}
              onDeleteAlbum={deleteEventAlbum}
              onSelectItem={(id) => setSelectedEventId(id)}
            />
          )}
        </>
      ) : (
        <AboutEditor
          key={`${panel}-${loaded}`}
          values={content.about}
          onSave={async (about) => {
            try {
              await saveContent({ ...content, about });
              setSaveError("");
              return true;
            } catch (error) {
              console.error("Unable to save AURA copy.", error);
              setSaveError(error instanceof Error ? error.message : "Could not save AURA copy.");
              return false;
            }
          }}
        />
      )}
    </section>
  );
}
