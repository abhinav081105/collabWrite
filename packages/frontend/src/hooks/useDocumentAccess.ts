import { useEffect, useState } from 'react';
import type { DocumentAccessResponse } from '@collabwrite/shared';
import { ApiError, getDocumentAccess } from '../lib/api';

export interface DocumentAccessState {
  access: DocumentAccessResponse | null;
  loading: boolean;
  error: string | null;
  forbidden: boolean;
}

const INITIAL: DocumentAccessState = { access: null, loading: true, error: null, forbidden: false };

export function useDocumentAccess(
  apiUrl: string,
  documentId: string,
  token: string,
  share?: string,
): DocumentAccessState {
  const [state, setState] = useState<DocumentAccessState>(INITIAL);

  useEffect(() => {
    let active = true;
    setState(INITIAL);

    getDocumentAccess(apiUrl, token, documentId, share)
      .then((access) => {
        if (active) setState({ access, loading: false, error: null, forbidden: false });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const apiError = error instanceof ApiError ? error : null;
        setState({
          access: null,
          loading: false,
          error: error instanceof Error ? error.message : 'Failed to load document access',
          forbidden: apiError?.status === 403,
        });
      });

    return () => {
      active = false;
    };
  }, [apiUrl, token, documentId, share]);

  return state;
}
