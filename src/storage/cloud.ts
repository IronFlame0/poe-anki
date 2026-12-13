import { createClient } from '@supabase/supabase-js';
import { url, key } from './endpoint';
export const cloud = createClient(url,key,{
  auth:{flowType:'pkce',storageKey:'memoria.auth',detectSessionInUrl:false},
});
export const redirect = new URL(import.meta.env.BASE_URL,location.origin).href;
