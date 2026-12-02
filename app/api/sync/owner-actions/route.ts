import { denyPrivateRead } from '../_owner-read';
import { appsScriptRequest } from '../_lib';
import { allowedReviewMutation } from '../../sms/staging/_review-auth';
import { jsonNoStore } from '../../sms/staging/_lib';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request:Request){const denied=denyPrivateRead(request);if(denied)return denied;
  try{const d=await appsScriptRequest<{available?:boolean,version?:number}>('ownerActionCapabilities',{},10000);return jsonNoStore({ok:true,available:d.available===true&&d.version===1},200)}
  catch{return jsonNoStore({ok:true,available:false},200)}}
export async function POST(request:Request){const denied=denyPrivateRead(request);if(denied)return denied;
  if(!allowedReviewMutation(request))return jsonNoStore({ok:false,message:'Same-origin request required.'},403);
  try{const raw=await request.text();if(raw.length>5000)return jsonNoStore({ok:false,message:'Request too large.'},400);
    const b=JSON.parse(raw);const fields:Record<string,string[]>={completeTask:['taskId','eventId'],createLead:['name','contact','email','company'],logPayment:['paymentId','eventId','amount','reference']};
    if(!b||typeof b!=='object'||!Object.prototype.hasOwnProperty.call(fields,b.kind)||!(/^[a-f0-9-]{36}$/i.test(b.requestId||''))||Object.keys(b).some(k=>!['kind','requestId',...fields[b.kind]].includes(k)))return jsonNoStore({ok:false,message:'Invalid action.'},400);
    if(fields[b.kind].some(k=>typeof b[k]!=='string'||b[k].length>240))return jsonNoStore({ok:false,message:'Invalid field.'},400);
    const d=await appsScriptRequest<{ok?:boolean,writesPerformed?:boolean}>('applyOwnerAction',{operation:b},25000);
    if(d.ok!==true||d.writesPerformed!==true)return jsonNoStore({ok:false,message:'Write not confirmed. Refresh before retrying.'},409);
    return jsonNoStore({ok:true,writesPerformed:true},200);
  }catch{return jsonNoStore({ok:false,message:'Write not confirmed. Refresh the record before retrying.'},503)}
}