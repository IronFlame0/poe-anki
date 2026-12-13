import { createClient } from '@supabase/supabase-js';
import { url, key } from './endpoint';
export const cloud = createClient(url,key,{
  auth:{flowType:'pkce',storageKey:'memoria.auth',detectSessionInUrl:false},
});
export const redirect = new URL(import.meta.env.BASE_URL,location.origin).href;

export async function googleEnabled() {
  const response=await fetch(url+'/auth/v1/settings',{headers:{apikey:key},cache:'no-store'});
  return response.ok && (await response.json()).external?.google===true;
}
