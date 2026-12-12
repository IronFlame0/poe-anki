import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const db = createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  {auth:{persistSession:false,autoRefreshToken:false}});

Deno.serve(async req => {
  const job = req.headers.get('x-memoria-job');
  if (req.method !== 'POST' || !job) return new Response(null,{status:403});
  const {data,error}=await db.rpc('memoria_dispatch',{job,initial_keys:webpush.generateVAPIDKeys()});
  if (error || !data) return new Response(null,{status:403});
  webpush.setVapidDetails('https://ironflame0.github.io/poe-anki/',data.keys.publicKey,data.keys.privateKey);
  let delivered=0;
  for (const {id,subscription} of data.tasks) {
    try {
      const url=new URL(subscription.endpoint);
      if (url.protocol!=='https:' || url.port || url.username || url.password ||
        !/^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(url.hostname)) continue;
      await webpush.sendNotification(subscription, null, {TTL:1800,timeout:8000});
      delivered++;
    } catch (err) {
      if ([404,410].includes(err.statusCode)) await db.from('reminders').delete().eq('id',id);
      else console.error('Reminder delivery failed',err.statusCode || 'network');
    }
  }
  return Response.json({delivered});
});
