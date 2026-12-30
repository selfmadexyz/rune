import { AppLayout } from '@frontend/layouts/app-layout';
import { getSession } from '@frontend/lib/auth-server';
import { redirectSearchSchema } from '@frontend/lib/validations';
import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/_authenticated')({
  validateSearch: redirectSearchSchema,
  beforeLoad: async ({ location }) => {
    const session = await getSession();

    if (!session) {
      const pages = new URLSearchParams(location.searchStr).getAll('page');
      const [page] = pages;
      const destination =
        location.pathname === '/posts' && pages.length === 1 && page && /^[1-9]\d*$/.test(page)
          ? `/posts?page=${page}`
          : location.pathname;
      throw redirect({
        to: '/sign-in',
        search: { redirect: destination },
      });
    }

    return { session };
  },
  component: AppLayout,
});
