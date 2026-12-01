import { errorResponse } from '../../../lib/gtr';
import { parseFilters, search } from '../../../lib/catalogue';
export async function GET(request: Request) {
  try { return Response.json(await search(parseFilters(new URL(request.url).searchParams))); }
  catch(e) { return errorResponse(e); }
}
