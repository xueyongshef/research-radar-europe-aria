import { errorResponse } from '../../../../lib/gtr';
import { detail } from '../../../../lib/catalogue';
export async function GET(_request: Request, { params }: {params: Promise<{id: string}>}) {
  try { return Response.json(await detail((await params).id)); }
  catch(e) { return errorResponse(e); }
}
