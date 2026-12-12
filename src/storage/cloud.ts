import { createClient } from '@supabase/supabase-js';
const url='https://axvuvajxyvitsojcttpn.supabase.co';
const key='sb_publishable_AzuijT89kpdI06OYz8w89Q_fnCjxCNb';
export const cloud = createClient(url,key,{
  auth:{flowType:'pkce',storageKey:'memoria.auth',detectSessionInUrl:false},
});
export const redirect = new URL(import.meta.env.BASE_URL,location.origin).href;

export async function googleEnabled() {
  const response=await fetch(url+'/auth/v1/settings',{headers:{apikey:key},cache:'no-store'});
  return response.ok && (await response.json()).external?.google===true;
}
