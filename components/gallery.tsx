"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import Image from "next/image";
import { useMemo, useState, useSyncExternalStore } from "react";
import { CmsContentMessage, useCmsContent } from "@/components/use-cms-content";
import { getEventGalleryItems } from "@/lib/cms-content";

function subscribeToLocation(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}

function getRequestedEventId() {
  return new URLSearchParams(window.location.search).get("event");
}

function getServerRequestedEventId() {
  return null;
}

export function GalleryGrid() {
  const { content, loaded, storageError } = useCmsContent();
  const [expandedAlbumId, setExpandedAlbumId] = useState("");
  const [manualAlbumSelection, setManualAlbumSelection] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<{ albumId: string; index: number } | null>(null);
  const requestedEventId = useSyncExternalStore(
    subscribeToLocation,
    getRequestedEventId,
    getServerRequestedEventId,
  );
  const openAlbumId = manualAlbumSelection ? expandedAlbumId : requestedEventId ?? "";
  const albums = useMemo(
    () => content.events.flatMap((event) => {
      const photos = getEventGalleryItems(event, content.events, content.galleryItems)
        .filter((item) => Boolean(item.image));
      if (!event.galleryFolder?.trim() && photos.length === 0) return [];
      const cover = photos.find((photo) => photo.image === event.galleryCoverImage) ?? photos[0] ?? null;
      return [{ event, photos, cover }];
    }),
    [content.events, content.galleryItems],
  );
  const activeAlbum = selectedPhoto
    ? albums.find((album) => album.event.id === selectedPhoto.albumId)
    : undefined;
  const currentItem = activeAlbum?.photos[selectedPhoto?.index ?? -1] ?? null;

  if (!loaded) return <CmsContentMessage loading={!storageError} />;

  const move = (direction: 1 | -1) => {
    if (!selectedPhoto || !activeAlbum?.photos.length) return;
    setSelectedPhoto({
      albumId: selectedPhoto.albumId,
      index: (selectedPhoto.index + direction + activeAlbum.photos.length) % activeAlbum.photos.length,
    });
  };

  return (
    <div className="space-y-6">
      {albums.map(({ event, photos, cover }) => {
        const isExpanded = openAlbumId === event.id;
        return (
          <section
            key={event.id}
            id={event.id}
            className="scroll-mt-24 overflow-hidden rounded-[30px] border border-white/10 bg-white/5"
          >
            <button
              type="button"
              aria-expanded={isExpanded}
              onClick={() => {
                setManualAlbumSelection(true);
                setExpandedAlbumId(isExpanded ? "" : event.id);
              }}
              className="relative block min-h-64 w-full cursor-pointer overflow-hidden text-left sm:min-h-80"
            >
              {cover?.image ? (
                <Image
                  unoptimized
                  fill
                  sizes="(max-width: 768px) 100vw, 75vw"
                  src={cover.image}
                  alt={`${event.title} album cover`}
                  className="object-cover transition duration-500 hover:scale-[1.02]"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#ffb347]/70 via-[#ff7d52]/50 to-[#2ec5c4]/60">
                  <Images size={48} className="text-white/80" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/35 to-slate-950/10" />
              <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-8">
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ffcf82]">Event album</div>
                  <h2 className="mt-2 text-2xl font-black text-white sm:text-3xl">{event.title}</h2>
                  <p className="mt-2 text-sm text-slate-200">
                    {[event.date, `${photos.length} ${photos.length === 1 ? "photo" : "photos"}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className="flex shrink-0 items-center gap-2 rounded-full border border-white/25 bg-slate-950/45 px-4 py-2 text-sm font-semibold text-white">
                  {isExpanded ? "Close album" : "Open album"}
                  <ChevronDown size={17} className={`transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                </span>
              </div>
            </button>

            {isExpanded ? (
              <div className="border-t border-white/10 p-4 sm:p-6">
                {photos.length ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {photos.map((photo, index) => (
                      <motion.button
                        key={photo.id}
                        type="button"
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.3) }}
                        onClick={() => setSelectedPhoto({ albumId: event.id, index })}
                        className="group overflow-hidden rounded-2xl border border-white/10 bg-slate-950/40 text-left"
                      >
                        <div className="relative h-56 overflow-hidden bg-gradient-to-br from-[#ffb347] via-[#ff7d52] to-[#2ec5c4]">
                          <Image
                            unoptimized
                            fill
                            sizes="(max-width: 768px) 100vw, 33vw"
                            src={photo.image}
                            alt={photo.title}
                            className="object-cover transition duration-500 group-hover:scale-105"
                          />
                        </div>
                        <div className="p-4">
                          <h3 className="font-bold text-white">{photo.title}</h3>
                          {photo.meta ? <p className="mt-1 text-sm text-slate-400">{photo.meta}</p> : null}
                        </div>
                      </motion.button>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-slate-300">
                    Photos for this event will appear here.
                  </p>
                )}
              </div>
            ) : null}
          </section>
        );
      })}

      {albums.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-slate-300">
          Event albums will appear here.
        </p>
      ) : null}

      <AnimatePresence>
        {currentItem && activeAlbum ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
            onClick={() => setSelectedPhoto(null)}
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="relative w-full max-w-6xl"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                aria-label="Close image"
                onClick={() => setSelectedPhoto(null)}
                className="absolute -top-12 right-0 grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-slate-950/70 text-white"
              >
                  <X size={16} />
              </button>
              <div className="relative h-[min(60dvh,900px)] max-h-[900px] overflow-hidden rounded-[28px] bg-slate-950 sm:h-[72vh]">
                <Image
                  unoptimized
                  fill
                  sizes="100vw"
                  src={currentItem.image}
                  alt={currentItem.title}
                  className="rounded-[28px] object-contain"
                />
              </div>

              <div className="mt-4 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => move(-1)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-100"
                >
                  <ChevronLeft size={16} /> Prev
                </button>
                <button
                  type="button"
                  onClick={() => move(1)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-100"
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
