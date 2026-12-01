import { router } from 'expo-router';

/** Folder paths travel as a catch-all route: `Work/Projects` → `/folder/Work/Projects`. */
export function folderHref(path: string) {
  return {
    pathname: '/folder/[...path]' as const,
    params: { path: path === '' ? ['~'] : path.split('/') },
  };
}

export function folderFromParam(param: string | string[] | undefined): string {
  const segs = Array.isArray(param) ? param : param ? [param] : [];
  if (segs.length === 1 && segs[0] === '~') return '';
  return segs.join('/');
}

export function openNote(id: number, opts: { isNew?: boolean; find?: string } = {}) {
  router.push({
    pathname: '/note/[id]',
    params: {
      id: String(id),
      ...(opts.isNew ? { new: '1' } : {}),
      ...(opts.find ? { find: opts.find } : {}),
    },
  });
}
