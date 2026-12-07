import { useCallback, useEffect, useState } from 'react';
import { documentSummary, type DocumentFile, type RecentDocument } from '../domain/document';
import { readJson, STORAGE_KEYS, writeStorage } from '../infrastructure/storage';

const HISTORY_LIMIT = 20;

function readHistory(): RecentDocument[] {
  const entries = readJson<RecentDocument[]>(STORAGE_KEYS.recentDocuments);
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry): entry is RecentDocument => Boolean(entry)
      && [entry.name, entry.path, entry.summary].every((value) => typeof value === 'string'))
    .slice(0, HISTORY_LIMIT);
}

export function useRecentDocuments() {
  const [recents, setRecents] = useState<RecentDocument[]>(readHistory);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.recentDocuments, JSON.stringify(recents));
  }, [recents]);

  const remember = useCallback((document: DocumentFile) => {
    const entry: RecentDocument = {
      name: document.name,
      path: document.path,
      summary: documentSummary(document.content),
    };
    setRecents((current) => [
      entry,
      ...current.filter((item) => (item.path || item.name) !== (entry.path || entry.name)),
    ].slice(0, HISTORY_LIMIT));
  }, []);

  return { recents, remember };
}
