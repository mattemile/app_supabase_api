// supabase/functions/get-user-consents
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS'
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: req.headers.get("Authorization")! } },
    });

    // Verifica autenticazione utente
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: "Non autorizzato" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    console.log(`[Privacy Consents] Recupero consensi per utente: ${user.id}`);

    // Ottieni stato privacy dalla tabella users
    const { data: userData, error: userError } = await supabase
      .from('users')
      .select('privacy_accepted, privacy_version, privacy_accepted_at')
      .eq('id', user.id)
      .single();

    if (userError) {
      console.error('[Privacy Consents] Errore recupero dati utente:', userError);
      throw userError;
    }

    // Ottieni ultimi consensi dalla tabella privacy_consents
    const { data: consentsData, error: consentsError } = await supabase
      .from('privacy_consents')
      .select('consent_type, accepted, privacy_version, accepted_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (consentsError) {
      console.error('[Privacy Consents] Errore recupero consensi:', consentsError);
    }

    // Mappa i consensi per tipo
    const consentsMap: Record<string, boolean> = {};
    if (consentsData) {
      for (const consent of consentsData) {
        if (!consentsMap[consent.consent_type]) {
          consentsMap[consent.consent_type] = consent.accepted;
        }
      }
    }

    const response = {
      privacy_accepted: userData?.privacy_accepted ?? false,
      privacy_version: userData?.privacy_version ?? '1.0',
      privacy_accepted_at: userData?.privacy_accepted_at ?? null,
      consents: consentsMap
    };

    console.log(`[Privacy Consents] Consensi recuperati - Privacy accepted: ${response.privacy_accepted}, Version: ${response.privacy_version}, Consents: ${JSON.stringify(consentsMap)}`);

    return new Response(
      JSON.stringify(response),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      }
    );

  } catch (error) {
    console.error('[Privacy Consents] Errore durante recupero consensi:', error);

    return new Response(
      JSON.stringify({
        error: "Errore durante il recupero dei consensi privacy",
        details: error.message
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});
