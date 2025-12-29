// supabase/functions/add-object-review
import { serve } from "https://deno.land/std@0.192.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
}

// Lista parole inappropriate per filtro contenuto (riutilizzata da add-comment)
const inappropriateWords = [
  'cazzo', 'merda', 'stronzo', 'bastardo', 'puttana', 'troia', 'porco', 'dio',
  'madonna', 'cristo', 'gesù', 'porcodio', 'porcamadonna', 'fuck', 'shit', 
  'bitch', 'asshole', 'damn', 'hell', 'negro', 'frocio', 'ricchione', 'gay',
  'lesbica', 'trans', 'handicappato', 'ritardato', 'mongoloide'
];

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
    const { object_id, rating_id, title, content } = requestBody;

    // Validazioni dei parametri obbligatori
    if (!object_id || !rating_id || !content) {
      return new Response(
        JSON.stringify({ error: "object_id, rating_id e content sono obbligatori" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Verifica che object_id e rating_id siano UUID validi
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(object_id) || !uuidRegex.test(rating_id)) {
      return new Response(
        JSON.stringify({ error: "object_id e rating_id devono essere UUID validi" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Validazione lunghezza contenuto (10-1000 caratteri)
    if (typeof content !== 'string' || content.trim().length < 10 || content.trim().length > 1000) {
      return new Response(
        JSON.stringify({ error: "Il contenuto deve essere tra 10 e 1000 caratteri" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Validazione lunghezza titolo opzionale (max 100 caratteri)
    if (title && (typeof title !== 'string' || title.trim().length > 100)) {
      return new Response(
        JSON.stringify({ error: "Il titolo deve essere massimo 100 caratteri" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Filtro contenuto inappropriato
    const contentLower = content.toLowerCase();
    const titleLower = title ? title.toLowerCase() : '';
    
    const hasInappropriateContent = inappropriateWords.some(word => 
      contentLower.includes(word) || titleLower.includes(word)
    );

    if (hasInappropriateContent) {
      return new Response(
        JSON.stringify({ error: "Il contenuto contiene linguaggio inappropriato" }),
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

    // Verifica che il rating esista e appartenga all'utente corrente
    const { data: rating, error: ratingError } = await supabase
      .from("object_ratings")
      .select("id, object_id, user_id")
      .eq("id", rating_id)
      .eq("user_id", user.id)
      .single();

    if (ratingError) {
      if (ratingError.code === 'PGRST116') {
        return new Response(
          JSON.stringify({ error: "Rating non trovato o non autorizzato" }),
          { 
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          }
        );
      }
      throw ratingError;
    }

    // Verifica che il rating sia associato alla stessa object
    if (rating.object_id !== object_id) {
      return new Response(
        JSON.stringify({ error: "Il rating non è associato a questa object" }),
        { 
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Verifica se l'utente ha già scritto una recensione per questa object
    const { data: existingReview } = await supabase
      .from("object_reviews")
      .select("id")
      .eq("object_id", object_id)
      .eq("user_id", user.id)
      .single();

    if (existingReview) {
      return new Response(
        JSON.stringify({ error: "Hai già scritto una recensione per questa object" }),
        { 
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    // Prepara i dati per l'inserimento
    const reviewData = {
      object_id,
      user_id: user.id,
      rating_id,
      content: content.trim(),
      ...(title && { title: title.trim() })
    };

    // Inserisce la recensione
    const { data: reviewResult, error: reviewInsertError } = await supabase
      .from("object_reviews")
      .insert(reviewData)
      .select()
      .single();

    if (reviewInsertError) {
      // Gestisce errori specifici
      if (reviewInsertError.code === '23503') {
        return new Response(
          JSON.stringify({ error: "Dati non validi (object_id, user_id o rating_id non esistenti)" }),
          { 
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          }
        );
      }
      throw reviewInsertError;
    }

    // Il trigger update_object_stats si occuperà automaticamente 
    // di aggiornare le statistiche cached nella tabella objects

    return new Response(
      JSON.stringify({ 
        success: true,
        message: "Recensione aggiunta con successo",
        data: {
          review_id: reviewResult.id,
          object_id: reviewResult.object_id,
          rating_id: reviewResult.rating_id,
          title: reviewResult.title,
          content: reviewResult.content,
          created_at: reviewResult.created_at
        }
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 201,
      }
    );

  } catch (error) {
    console.error("Errore add-object-review:", error);
    return new Response(
      JSON.stringify({ error: "Errore interno del server" }),
      { 
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  }
});