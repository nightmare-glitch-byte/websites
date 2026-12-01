"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { defaultCmsContent, isCmsContent, type CmsContent } from "@/lib/cms-content";

type CmsSnapshot = {
  content: CmsContent;
  loaded: boolean;
  storageError: string;
};

type CmsContextValue = CmsSnapshot & {
  saveContent: (content: CmsContent) => Promise<void>;
  refreshContent: (options?: { force?: boolean }) => Promise<boolean>;
};

const CmsContentContext = createContext<CmsContextValue | null>(null);

export function CmsContentProvider({
  initialContent,
  initialError = "",
  children,
}: {
  initialContent: CmsContent | null;
  initialError?: string;
  children: ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<CmsSnapshot>({
    content: initialContent ?? defaultCmsContent,
    loaded: initialContent !== null,
    storageError: initialError,
  });
  const consecutiveFailures = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshInProgress = useRef<{ promise: Promise<boolean> } | null>(null);

  const refreshContent = useCallback(async (options?: { force?: boolean }) => {
    if (refreshInProgress.current) {
      if (!options?.force) return refreshInProgress.current.promise;
      await refreshInProgress.current.promise;
    }
    if (refreshInProgress.current) return refreshInProgress.current.promise;

    const request = { promise: Promise.resolve(false) };
    refreshInProgress.current = request;
    request.promise = (async () => {
      try {
        const response = await fetch("/api/content", { cache: "no-store" });
        if (!response.ok) throw new Error(`Content request failed (${response.status}).`);
        const body: unknown = await response.json();
        if (!body || typeof body !== "object" || !isCmsContent((body as Record<string, unknown>).content)) {
          throw new Error("The content service returned invalid content.");
        }

        setSnapshot({ content: (body as { content: CmsContent }).content, loaded: true, storageError: "" });
        consecutiveFailures.current = 0;
        return true;
      } catch (error) {
        console.error("Unable to refresh AURA content from the database.", error);
        consecutiveFailures.current += 1;
        setSnapshot((current) => ({
          ...current,
          storageError: "Could not refresh published site content. Showing the last successfully loaded version.",
        }));
        return false;
      } finally {
        if (refreshInProgress.current === request) refreshInProgress.current = null;
      }
    })();
    return request.promise;
  }, []);

  useEffect(() => {
    let active = true;
    const refreshAndRetry = async () => {
      const refreshed = await refreshContent();
      if (!active || refreshed) return;
      const delay = Math.min(15_000 * 2 ** Math.min(consecutiveFailures.current - 1, 5), 5 * 60_000);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        void refreshAndRetry();
      }, delay);
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        refreshTimer.current = null;
        void refreshAndRetry();
      }, 200);
    };

    void refreshAndRetry();
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshContent]);

  const saveContent = useCallback(async (content: CmsContent) => {
    const response = await fetch("/api/admin/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
    const body: unknown = await response.json();
    if (!response.ok) {
      const message = body && typeof body === "object" && "error" in body
        ? String(body.error)
        : "Could not save site content.";
      throw new Error(message);
    }
    if (!body || typeof body !== "object" || !isCmsContent((body as Record<string, unknown>).content)) {
      throw new Error("The content service returned an invalid content update.");
    }
    consecutiveFailures.current = 0;
    setSnapshot({ content: (body as { content: CmsContent }).content, loaded: true, storageError: "" });
  }, []);

  return (
    <CmsContentContext.Provider value={{ ...snapshot, saveContent, refreshContent }}>
      {snapshot.storageError && snapshot.loaded ? (
        <p role="status" className="border-b border-amber-300/20 bg-amber-200/10 px-4 py-2 text-center text-xs text-amber-100">
          {snapshot.storageError}
        </p>
      ) : null}
      {children}
    </CmsContentContext.Provider>
  );
}

export function useCmsContent() {
  const content = useContext(CmsContentContext);
  if (!content) throw new Error("useCmsContent must be used within CmsContentProvider.");
  return content;
}

export function CmsContentMessage({ loading }: { loading: boolean }) {
  return (
    <div
      role={loading ? "status" : "alert"}
      aria-live="polite"
      aria-busy={loading}
      className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center text-slate-300"
    >
      {loading
        ? "Loading published AURA content..."
        : "Website content is temporarily unavailable. Please try again shortly."}
    </div>
  );
}
