// supabase/functions/update-user-consents
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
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

    // Parse request body
    const body = await req.json();
    const { consents, privacy_version } = body;

    // Validazione input
    if (!consents || typeof consents !== 'object') {
      return new Response(
        JSON.stringify({
          error: "Parametri non validi",
          details: "consents deve essere un oggetto con i consensi da aggiornare (es: {analytics: true, marketing: false})"
        }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    const currentPrivacyVersion = privacy_version || '1.0';

    console.log(`[Privacy Consents] Aggiornamento consensi per utente: ${user.id}`);
    console.log(`[Privacy Consents] Consensi: ${JSON.stringify(consents)}, Version: ${currentPrivacyVersion}`);

    // Ottieni IP e User Agent dalla richiesta (opzionale per audit)
    const ipAddress = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || null;
    const userAgent = req.headers.get('user-agent') || null;

    // Aggiorna stato privacy nella tabella users
    const { error: updateError } = await supabase
      .from('users')
      .update({
        privacy_accepted: true,
        privacy_accepted_at: new Date().toISOString(),
        privacy_version: currentPrivacyVersion,
      })
      .eq('id', user.id);

    if (updateError) {
      console.error('[Privacy Consents] Errore aggiornamento users:', updateError);
      throw updateError;
    }

    // Inserisci ogni consenso nella tabella privacy_consents per audit trail
    const consentInserts = [];
    for (const [consentType, accepted] of Object.entries(consents)) {
      if (typeof accepted === 'boolean') {
        consentInserts.push({
          user_id: user.id,
          consent_type: consentType,
          privacy_version: currentPrivacyVersion,
          accepted: accepted,
          accepted_at: new Date().toISOString(),
          ip_address: ipAddress,
          user_agent: userAgent,
        });
      }
    }

    if (consentInserts.length > 0) {
      const { error: consentsError } = await supabase
        .from('privacy_consents')
        .insert(consentInserts);

      if (consentsError) {
        console.error('[Privacy Consents] Errore inserimento privacy_consents:', consentsError);
        // Non blocchiamo l'operazione, solo log dell'errore
      } else {
        console.log(`[Privacy Consents] ${consentInserts.length} consensi salvati in privacy_consents`);
      }
    }

    console.log(`[Privacy Consents] Consensi aggiornati con successo per utente: ${user.id}`);

    return new Response(
      JSON.stringify({
        success: true,
        message: 'Consensi aggiornati con successo',
        data: {
          privacy_accepted: true,
          privacy_version: currentPrivacyVersion,
          consents: consents,
          updated_at: new Date().toISOString()
        }
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      }
    );

  } catch (error) {
    console.error('[Privacy Consents] Errore durante aggiornamento consensi:', error);

    return new Response(
      JSON.stringify({
        error: "Errore durante l'aggiornamento dei consensi privacy",
        details: error.message
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});
