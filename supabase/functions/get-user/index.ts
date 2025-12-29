// supabase/functions/get-user
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  
  const supabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: req.headers.get("Authorization")! } },
  });

  // Recupera l'utente autenticato dal token
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return new Response(JSON.stringify({ error: "Non autorizzato" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  // Recupera i dati del profilo dalla tabella users con JOIN sui badges
  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("*, badges(id, name, description, icon_url, name_file_json, threshold)")
    .eq("id", user.id)
    .single();

  if (profileError) {
    return new Response(JSON.stringify({ error: "Errore nel recupero del profilo" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  // Recupera le object preferite dell'utente
  const { data: favoriteobjects, error: favoritesError } = await supabase
    .from('object_favorites')
    .select(`
      object_id,
      objects (
        id,
        name,
        lat,
        lng,
        description,
        approved,
        created_at
      )
    `)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (favoritesError) {
    return new Response(JSON.stringify({ error: "Errore nel recupero delle object preferite" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }

  const favoriteobjectsList = favoriteobjects?.map(favorite => favorite.objects).filter(Boolean) || [];

  const responseData = {
    ...profile,
    favorite_objects: favoriteobjectsList
  };

  return new Response(JSON.stringify(responseData), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
    status: 200,
  });
});
