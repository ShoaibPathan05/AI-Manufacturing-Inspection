import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './useAuth';

/**
 * Prefixes internal application routes with `/demo` when operating inside
 * the isolated demo sandbox, preserving clean separation from user workspaces.
 */
export function useAppPath() {
  const { isDemoSession } = useAuth();
  const location = useLocation();
  const inDemoContext = isDemoSession || location.pathname.startsWith('/demo');

  return useCallback(
    (path: string) => {
      if (!inDemoContext) return path;
      if (path === '/' || path.startsWith('/login') || path.startsWith('/demo')) {
        return path;
      }
      return `/demo${path.startsWith('/') ? path : `/${path}`}`;
    },
    [inDemoContext],
  );
}
