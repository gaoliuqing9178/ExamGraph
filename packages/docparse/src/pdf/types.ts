export interface PdfTextFragment {
  text: string;
  /** PDF page points with a top-left origin. */
  bbox: { x0: number; y0: number; x1: number; y1: number };
  fontSizePt: number;
}

export interface PdfPageMetadata {
  /** Original, 1-based page number. */
  page: number;
  width: number;
  height: number;
  /** False when the host could not read this page's actual dimensions. */
  dimensionsTrusted?: boolean;
}

export type PdfPageTextResult =
  | { status: 'ok'; fragments: readonly PdfTextFragment[] }
  | { status: 'failed'; message: string };

export interface PdfDocument {
  pages: readonly PdfPageMetadata[];
  getTextFragments(page: number): Promise<readonly PdfTextFragment[] | PdfPageTextResult>;
  close?(): Promise<void> | void;
}

export interface PdfAdapter {
  open(bytes: Uint8Array): Promise<PdfDocument>;
}

export interface PdfOcrRequest {
  bytes: Uint8Array;
  page: number;
  width: number;
  height: number;
}

export interface PdfOcrResult {
  coordinateSpace: {
    unit: 'pt';
    origin: 'top-left';
    width: number;
    height: number;
  };
  coordinatesTrusted: boolean;
  fragments: readonly PdfTextFragment[];
}

export interface PdfOcrAdapter {
  recognize(request: PdfOcrRequest): Promise<PdfOcrResult>;
}

export interface ParsePdfOptions {
  bytes: Uint8Array;
  docId?: string;
  adapter: PdfAdapter;
  ocr?: PdfOcrAdapter;
  /** Pages known to be scans. OCR is attempted even when a partial text layer exists. */
  scanPages?: readonly number[];
}
