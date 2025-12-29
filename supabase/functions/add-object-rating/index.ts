// supabase/functions/add-object-rating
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

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ error: "Metodo non supportato. Usa POST" }),
      { 
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: req.headers.get("Authorization")! } },
    });

    // Verifica autenticazione utente
    const { data: { user }, error: userError } = await supabase.auth.getUser();

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: "Non autorizzato" }),
        { 
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Parse del body della richiesta
    const requestBody = await req.json();
    const { object_id, overall_rating, water_quality_rating, cleanliness_rating } = requestBody;

    // Validazioni dei parametri obbligatori
    if (!object_id || !overall_rating) {
      return new Response(
        JSON.stringify({ error: "object_id e overall_rating sono obbligatori" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Verifica che object_id sia un UUID valido
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(object_id)) {
      return new Response(
        JSON.stringify({ error: "object_id non è un UUID valido" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Validazione range rating (1-5)
    if (overall_rating < 1 || overall_rating > 5 || !Number.isInteger(overall_rating)) {
      return new Response(
        JSON.stringify({ error: "overall_rating deve essere un intero tra 1 e 5" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Validazioni rating opzionali
    if (water_quality_rating !== undefined && (water_quality_rating < 1 || water_quality_rating > 5 || !Number.isInteger(water_quality_rating))) {
      return new Response(
        JSON.stringify({ error: "water_quality_rating deve essere un intero tra 1 e 5" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    if (cleanliness_rating !== undefined && (cleanliness_rating < 1 || cleanliness_rating > 5 || !Number.isInteger(cleanliness_rating))) {
      return new Response(
        JSON.stringify({ error: "cleanliness_rating deve essere un intero tra 1 e 5" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Verifica che la object esista
    const { data: object, error: objectError } = await supabase
      .from("objects")
      .select("id")
      .eq("id", object_id)
      .single();

    if (objectError) {
      if (objectError.code === 'PGRST116') {
        return new Response(
          JSON.stringify({ error: "object non trovata" }),
          { 
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          }
        );
      }
      throw objectError;
    }

    // Prepara i dati per l'inserimento
    const ratingData = {
      object_id,
      user_id: user.id,
      overall_rating,
      ...(water_quality_rating !== undefined && { water_quality_rating }),
      ...(cleanliness_rating !== undefined && { cleanliness_rating })
    };

    // Verifica se l'utente ha già aggiunto un rating per questa object
    const { data: existingRating } = await supabase
      .from("object_ratings")
      .select("id")
      .eq("object_id", object_id)
      .eq("user_id", user.id)
      .single();

    if (existingRating) {
      return new Response(
        JSON.stringify({ error: "Hai già aggiunto un rating per questa object" }),
        {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Inserisce il rating
    const { data: ratingResult, error: ratingError } = await supabase
      .from("object_ratings")
      .insert(ratingData)
      .select()
      .single();

    if (ratingError) {
      // Gestisce errori specifici
      if (ratingError.code === '23503') {
        return new Response(
          JSON.stringify({ error: "object non valida" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          }
        );
      }
      if (ratingError.code === '23505') {
        return new Response(
          JSON.stringify({ error: "Hai già aggiunto un rating per questa object" }),
          {
            status: 409,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          }
        );
      }
      throw ratingError;
    }

    // Il trigger update_object_stats si occuperà automaticamente 
    // di aggiornare le statistiche cached nella tabella objects

    return new Response(
      JSON.stringify({
        success: true,
        message: "Rating aggiunto con successo",
        data: {
          rating_id: ratingResult.id,
          object_id: ratingResult.object_id,
          overall_rating: ratingResult.overall_rating,
          water_quality_rating: ratingResult.water_quality_rating,
          cleanliness_rating: ratingResult.cleanliness_rating,
          created_at: ratingResult.created_at,
          updated_at: ratingResult.updated_at
        }
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );

  } catch (error) {
    console.error("Errore add-object-rating:", error);
    return new Response(
      JSON.stringify({ error: "Errore interno del server" }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});