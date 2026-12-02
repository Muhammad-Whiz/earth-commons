// Earth Library, shared types for the open-access article reading room.
// Used by src/app/api/library/articles/route.ts (server) and
// src/components/earth/earth-library-view.tsx (client).

export type LibrarySource = "openalex" | "doaj" | "crossref";

export interface LibraryItem {
 /** stable per-source id (OpenAlex short id, DOAJ hex id, or DOI-based) */
 id: string;
 source: LibrarySource;
 title: string;
 authors: string[];
 year?: number;
 venue?: string;
 doi?: string;
 /** landing page (publisher or repository), may be absent even for OA */
 url?: string;
 /** direct open-access PDF link, when the source reports one */
 pdfUrl?: string;
 /** citation count where the source provides it (OpenAlex, Crossref) */
 citations?: number;
 abstract?: string;
 topics: string[];
}

export interface LibrarySearchResponse {
 items: LibraryItem[];
 page: number;
 pageSize: number;
 totals: {
 openalex?: number;
 doaj?: number;
 crossref?: number;
 };
 /** human-readable names of sources that failed and were skipped honestly */
 sourceErrors: string[];
 fetchedAt: string;
 attribution: {
 openalex: "OpenAlex (openalex.org)";
 doaj: "DOAJ (doaj.org)";
 crossref: "Crossref (crossref.org)";
 };
}
