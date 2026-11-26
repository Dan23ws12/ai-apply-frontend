import type { ReactNode } from 'react';
import type { GeneratedDocument } from '../types';

/**
 * Downloads a document. Uses its URL when it has one (backend file or uploaded file);
 * in mock mode the AI document only has preview text, so that is saved as a .txt file.
 */
export function downloadDocument(doc: GeneratedDocument) {
  const a = document.createElement('a');
  let revoke: string | null = null;
  if (doc.url) {
    a.download = doc.fileName;
    if (doc.url.startsWith('blob:')) {
      a.href = doc.url;
    } else {
      // Backend signed links are on another origin, where browsers ignore `download`.
      // ?download=1 makes the backend send the file as an attachment; the new tab keeps the app open.
      const url = new URL(doc.url);
      url.searchParams.set('download', '1');
      a.href = url.toString();
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  } else {
    revoke = URL.createObjectURL(new Blob([doc.previewText], { type: 'text/plain' }));
    a.href = revoke;
    a.download = doc.fileName.replace(/\.docx?$/i, '') + '.txt';
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revoke) setTimeout(() => URL.revokeObjectURL(revoke!), 1000);
}

export function DocumentLink({ doc, children }: { doc: GeneratedDocument; children: ReactNode }) {
  return (
    <button type="button" className="link-btn" title={doc.fileName} onClick={() => downloadDocument(doc)}>
      {children}
    </button>
  );
}
