import { denyPrivateRead } from '../_owner-read';
import { appsScriptRequest } from '../_lib';
import { allowedReviewMutation } from '../../sms/staging/_review-auth';
import { jsonNoStore } from '../../sms/staging/_lib';
import { issueTeamToken, verifyTeamToken, assignedNames, teamView } from '../../../../lib/team-access.mjs';
export const runtime='nodejs'; export const dynamic='force-dynamic';
const secret=()=>process.env.LVPT_SMS_STAGING_DATA_KEY_BASE64||'';
const host=(r:Request)=>new URL(r.url).host;
export async function POST(request:Request){
  const denied=denyPrivateRead(request);if(denied)return denied;
  if(!allowedReviewMutation(request))return jsonNoStore({ok:false,message:'Same-origin request required.'},403);
  try{const raw=await request.text();if(raw.length>1000)return jsonNoStore({ok:false,message:'Invalid request.'},400);
    const body=JSON.parse(raw);const name=typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>100||Object.keys(body).some(k=>k!=='name'))return jsonNoStore({ok:false,message:'Choose an exact assigned staff name.'},400);
    const data=await appsScriptRequest<{events?:unknown[]}>('listEvents',{},25000);
    if(!Array.isArray(data.events))throw Error('source');
    const matches=assignedNames(data.events).filter((n:string)=>n.trim().toLowerCase()===name.toLowerCase());
    if(matches.length!==1)return jsonNoStore({ok:false,message:'Assigned name missing or ambiguous.'},400);
    return jsonNoStore({ok:true,...issueTeamToken(matches[0],host(request),secret())},200);
  }catch{return jsonNoStore({ok:false,message:'Team access unavailable.'},503)}
}
export async function GET(request:Request){
  const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]||'';
  const access=verifyTeamToken(token,host(request),secret());if(!access)return jsonNoStore({ok:false,message:'Staff link invalid or expired.'},401);
  try{const data=await appsScriptRequest<{events?:unknown[]}>('listEvents',{},25000);if(!Array.isArray(data.events))throw Error('source');
    return jsonNoStore({ok:true,name:access.name,expiresAt:access.exp,...teamView(data.events,access.name)},200);
  }catch{return jsonNoStore({ok:false,message:'Assigned schedule unavailable.'},503)}
}