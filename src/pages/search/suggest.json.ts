import type { APIRoute } from 'astro';
import { suggest } from '../../server/search.ts';

export const GET: APIRoute = async ({ url }) => {
  const query = url.searchParams.get('q') ?? '';

  return new Response(JSON.stringify({ items: suggest(query) }), {
    status: 200,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
};
