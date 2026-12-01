import { errorResponse, lookupEntities } from '../../../lib/gtr';

export async function GET(request: Request) {
  try { return Response.json(await lookupEntities(new URL(request.url).searchParams)); }
  catch (error) { return errorResponse(error); }
}
