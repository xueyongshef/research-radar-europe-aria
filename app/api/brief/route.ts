import { buildBrief } from '../../../lib/brief';
import { errorResponse, RequestError } from '../../../lib/gtr';
export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 12000) throw new RequestError('分析请求过大。');
    return Response.json(await buildBrief(JSON.parse(raw)));
  } catch(e) { return errorResponse(e); }
}
